// Sending versions with stems: a new project's first stems, a version built
// on another that keeps, leaves out, replaces or adds stems, the checks that
// refuse a stale or empty send, and which files a failed send gives back.
import { S3Client } from '@aws-sdk/client-s3'
import type { StemDto } from '@exquisite-chorus/shared'
import { MIX_ONLY_PROJECT, NEEDS_A_FILE, SENT_AT_SAME_MOMENT, STEM_STUDIO_LABEL, STEMS_OUT_OF_DATE } from '@exquisite-chorus/shared/messages'
import { mockClient } from 'aws-sdk-client-mock'
import session from 'express-session'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { Usage } from '../src/limits/usage.model.js'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { Recording } from '../src/recordings/recording.model.js'
import { signUpConfirmed } from './accounts.js'
import { readyFile } from './fixtures.js'

const s3 = new S3Client({
  region: 'us-east-2',
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  requestChecksumCalculation: 'WHEN_REQUIRED',
})
const s3Mock = mockClient(s3)

let app: ReturnType<typeof createApp>
beforeEach(() => {
  s3Mock.reset()
  app = createApp(loadConfig({ NODE_ENV: 'test', S3_BUCKET: 'chorus-audio', AWS_REGION: 'us-east-2' }), {
    clientDist: null,
    bcryptRounds: 4,
    sessionStore: new session.MemoryStore(),
    s3,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

beforeAll(async () => {
  await Promise.all([User.init(), Project.init(), Contribution.init(), Recording.init(), Usage.init()])
})

async function signedIn(displayName: string) {
  const agent = request.agent(app)
  const res = await signUpConfirmed(agent, { email: `${displayName.toLowerCase()}@example.com`, password: 'correct horse', displayName })
  expect(res.status).toBe(200)
  return { agent, id: res.body.data.id as string }
}

const keep = (recordingId: string) => ({ recordingId, action: 'keep' })
const projectOf = async (id: string) => (await Recording.findById(id).lean())?.project

/** Every published version's stems, by version number. */
async function stemsByVersion(agent: request.Agent, path: string): Promise<Map<number, StemDto[]>> {
  const list = await agent.get(path).expect(200)
  return new Map(list.body.data.map((v: { version: number; stems: StemDto[] }) => [v.version, v.stems]))
}

/**
 * Copper Wire up to v3: Ana's guitar and vocals (v1), Kai's bass (v2 on v1),
 * Maya's drums (v3 on v2).
 */
async function copperWire() {
  const ana = await signedIn('Ana')
  const kai = await signedIn('Kai')
  const maya = await signedIn('Maya')
  const guitar = await readyFile(ana.agent)
  const vocals = await readyFile(ana.agent)
  const created = await ana.agent.post('/api/projects').send({
    title: 'Copper Wire',
    needs: ['Bass', 'Drums'],
    stems: [{ recordingId: guitar, labels: ['Electric guitar'] }, { recordingId: vocals, labels: ['Vocals'] }],
    balance: [{ recordingId: vocals, volume: 0.8, muted: false }],
  }).expect(201)
  const id = created.body.data.id as string
  const path = `/api/projects/${id}/contributions`
  const bass = await readyFile(kai.agent)
  await kai.agent.post(path).send({
    baseStems: [keep(guitar), keep(vocals)],
    newStems: [{ recordingId: bass, labels: ['Bass'] }],
  }).expect(201)
  const drums = await readyFile(maya.agent)
  await maya.agent.post(path).send({
    baseStems: [keep(guitar), keep(vocals), keep(bass)],
    newStems: [{ recordingId: drums, labels: ['Drums'] }],
  }).expect(201)
  return { ana, kai, maya, id, path, guitar, vocals, bass, drums }
}

describe('a new project with stems', () => {
  it('lists its Drums and 303 stems as version 1’s parts and marks the project as a stems project', async () => {
    const owner = await signedIn('Ana')
    const drums = await readyFile(owner.agent)
    const synth = await readyFile(owner.agent)
    const created = await owner.agent.post('/api/projects').send({
      title: 'Dm87',
      needs: ['Bass'],
      stems: [{ recordingId: drums, labels: ['Drums'] }, { recordingId: synth, labels: ['Synth'], name: '303' }],
    }).expect(201)
    expect(created.body.data.stems).toBe(true)
    const path = `/api/projects/${created.body.data.id}/contributions`
    const [v1] = (await owner.agent.get(path).expect(200)).body.data
    expect(v1.skillsAdded).toEqual(['Drums', 'Synth'])
    expect(v1.stems).toEqual([
      expect.objectContaining({ recordingId: drums, labels: ['Drums'], name: null, playerId: owner.id, playerDisplayName: 'Ana', addedIn: 1, edits: [], replaces: null, volume: 1, muted: false, contentType: 'audio/mp4', durationMs: null }),
      expect.objectContaining({ recordingId: synth, labels: ['Synth'], name: '303' }),
    ])
    expect(await projectOf(drums)).toEqual(new Types.ObjectId(created.body.data.id as string))
  })

  it('refuses a stem labelled with a studio part, claiming nothing', async () => {
    const owner = await signedIn('Ana')
    const mix = await readyFile(owner.agent)
    const res = await owner.agent.post('/api/projects').send({
      title: 'Dm87',
      needs: ['Bass'],
      stems: [{ recordingId: mix, labels: ['Mixing'] }],
    }).expect(400)
    expect(res.body.message).toBe(STEM_STUDIO_LABEL)
    expect(await projectOf(mix)).toBeUndefined()
    expect(await Project.countDocuments()).toBe(0)
  })

  it('refuses an old page’s single recording with the reload message', async () => {
    const owner = await signedIn('Ana')
    const mix = await readyFile(owner.agent)
    const res = await owner.agent.post('/api/projects').send({ title: 'Dm87', needs: ['Bass'], recordingId: mix }).expect(400)
    expect(res.body.message).toBe(STEMS_OUT_OF_DATE)
  })
})

describe('building a version on another', () => {
  it('keeps, edits and adds stems, crediting each edit to the original player, and leaves the base unchanged', async () => {
    const { kai, maya, path, guitar, vocals, bass, drums } = await copperWire()
    const jo = await signedIn('Jo')
    const bassMix = await readyFile(jo.agent)
    const drumsMix = await readyFile(jo.agent)
    const shaker = await readyFile(jo.agent)
    const res = await jo.agent.post(path).send({
      baseStems: [
        keep(guitar),
        keep(vocals),
        { recordingId: bass, action: 'replace', with: bassMix, tags: ['Mixing'] },
        { recordingId: drums, action: 'replace', with: drumsMix, tags: ['Mixing'] },
      ],
      newStems: [{ recordingId: shaker, labels: ['Percussion'], name: 'Shaker' }],
      balance: [{ recordingId: shaker, volume: 0.5, muted: false }],
    }).expect(201)
    expect(res.body.data).toMatchObject({ version: 4, parentVersion: 3, skillsAdded: ['Mixing', 'Percussion'] })

    const stems = await stemsByVersion(jo.agent, path)
    expect(stems.get(4)).toEqual([
      expect.objectContaining({ recordingId: guitar, addedIn: 1, edits: [] }),
      expect.objectContaining({ recordingId: vocals, addedIn: 1, volume: 0.8 }),
      expect.objectContaining({
        recordingId: bassMix, labels: ['Bass'], playerId: kai.id, playerDisplayName: 'Kai', addedIn: 4, replaces: bass,
        edits: [{ editorId: jo.id, editorDisplayName: 'Jo', tags: ['Mixing'] }],
      }),
      expect.objectContaining({
        recordingId: drumsMix, labels: ['Drums'], playerId: maya.id, playerDisplayName: 'Maya', addedIn: 4, replaces: drums,
        edits: [{ editorId: jo.id, editorDisplayName: 'Jo', tags: ['Mixing'] }],
      }),
      expect.objectContaining({ recordingId: shaker, labels: ['Percussion'], name: 'Shaker', playerId: jo.id, addedIn: 4, volume: 0.5 }),
    ])
    expect(stems.get(3)!.map((s) => s.recordingId)).toEqual([guitar, vocals, bass, drums])
  })

  it('leaves a stem out of the new version only; the base and its other children still play it', async () => {
    const { ana, kai, maya, path, guitar, vocals, bass } = await copperWire()
    const keys = await readyFile(ana.agent)
    await ana.agent.post(path).send({
      baseVersion: 2,
      baseStems: [keep(guitar), keep(vocals), { recordingId: bass, action: 'leaveOut' }],
      newStems: [{ recordingId: keys, labels: ['Keys'] }],
    }).expect(201)

    const stems = await stemsByVersion(kai.agent, path)
    expect(stems.get(4)!.map((s) => s.recordingId)).toEqual([guitar, vocals, keys])
    expect(stems.get(2)!.map((s) => s.recordingId)).toEqual([guitar, vocals, bass])
    expect(stems.get(3)!.map((s) => s.recordingId)).toContain(bass)
    expect((await maya.agent.get(`/api/recordings/${bass}/playback-url`)).status).toBe(200)
  })

  it('adds a finished mix tagged with the work it shows; the base keeps none', async () => {
    const { path, guitar, vocals, bass, drums } = await copperWire()
    const lee = await signedIn('Lee')
    const master = await readyFile(lee.agent)
    const res = await lee.agent.post(path).send({
      baseStems: [keep(guitar), keep(vocals), keep(bass), keep(drums)],
      finishedMix: { recordingId: master, tags: ['Mastering'] },
    }).expect(201)
    expect(res.body.data).toMatchObject({ skillsAdded: ['Mastering'], finishedMix: { recordingId: master, tags: ['Mastering'] } })
    const list = (await lee.agent.get(path).expect(200)).body.data
    expect(list.find((v: { version: number }) => v.version === 4).finishedMix).toMatchObject({ recordingId: master, contentType: 'audio/mp4' })
    expect(list.find((v: { version: number }) => v.version === 3).finishedMix).toBeNull()
  })

  it('refuses a send that leaves a base stem unnamed, with the reload message', async () => {
    const { path, guitar, vocals, bass } = await copperWire()
    const jo = await signedIn('Jo')
    const shaker = await readyFile(jo.agent)
    const res = await jo.agent.post(path).send({
      baseStems: [keep(guitar), keep(vocals), keep(bass)],
      newStems: [{ recordingId: shaker, labels: ['Percussion'] }],
    }).expect(400)
    expect(res.body.message).toBe(STEMS_OUT_OF_DATE)
    expect(await projectOf(shaker)).toBeUndefined()
  })

  it('refuses a send that names a stem the base does not play', async () => {
    const { path, guitar, vocals, bass, drums } = await copperWire()
    const jo = await signedIn('Jo')
    const shaker = await readyFile(jo.agent)
    const res = await jo.agent.post(path).send({
      baseVersion: 2,
      baseStems: [keep(guitar), keep(vocals), keep(bass), keep(drums)],
      newStems: [{ recordingId: shaker, labels: ['Percussion'] }],
    }).expect(400)
    expect(res.body.message).toBe(STEMS_OUT_OF_DATE)
  })

  it('refuses an old page’s single mix with the reload message', async () => {
    const { path } = await copperWire()
    const jo = await signedIn('Jo')
    const res = await jo.agent.post(path).send({ recordingId: await readyFile(jo.agent), skillsAdded: ['Bass'] }).expect(400)
    expect(res.body.message).toBe(STEMS_OUT_OF_DATE)
  })

  it('refuses a send that uploads no file, even one that leaves a stem out and changes levels', async () => {
    const { path, guitar, vocals, bass, drums } = await copperWire()
    const jo = await signedIn('Jo')
    const res = await jo.agent.post(path).send({
      baseStems: [keep(guitar), { recordingId: vocals, action: 'leaveOut' }, keep(bass), keep(drums)],
      balance: [{ recordingId: bass, volume: 0.3, muted: false }],
    }).expect(400)
    expect(res.body.message).toBe(NEEDS_A_FILE)
    expect(await Contribution.countDocuments({ version: 4 })).toBe(0)
  })
})

describe('a project made before stems', () => {
  /** A mix-only project, inserted as one saved before stems: no stems flag, v1 a single claimed mix. */
  async function mixOnlyProject(ownerId: string, mix: string) {
    const owner = new Types.ObjectId(ownerId)
    const project = await Project.create({ owner, title: 'Old Song', needs: ['Bass'], status: 'open', currentVersion: 1 })
    await Contribution.create({ project: project._id, contributor: owner, version: 1, parentVersion: null, recording: new Types.ObjectId(mix) })
    await Recording.updateOne({ _id: mix }, { $set: { project: project._id } })
    return String(project._id)
  }

  it('takes no new version, and its versions still play', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const mix = await readyFile(ana.agent)
    const id = await mixOnlyProject(ana.id, mix)
    const bass = await readyFile(kai.agent)
    const res = await kai.agent.post(`/api/projects/${id}/contributions`).send({
      baseStems: [],
      newStems: [{ recordingId: bass, labels: ['Bass'] }],
    }).expect(409)
    expect(res.body.message).toBe(MIX_ONLY_PROJECT)
    expect(await projectOf(bass)).toBeUndefined()
    expect((await kai.agent.get(`/api/recordings/${mix}/playback-url`)).status).toBe(200)
    expect((await kai.agent.get(`/api/projects/${id}`).expect(200)).body.data.stems).toBeUndefined()
  })
})

describe('limits', () => {
  it('counts each new stem as an upload and the version once as a publish', async () => {
    const { path, guitar, vocals, bass, drums } = await copperWire()
    const jo = await signedIn('Jo')
    const ids: string[] = []
    for (let i = 0; i < 2; i += 1) {
      const presigned = await jo.agent.post('/api/recordings').send({ contentType: 'audio/wav', size: 1000 }).expect(201)
      const id = presigned.body.data.recordingId as string
      await Recording.updateOne({ _id: id }, { $set: { status: 'ready', key: `audio/${jo.id}/${i}` } })
      ids.push(id)
    }
    await jo.agent.post(path).send({
      baseStems: [keep(guitar), keep(vocals), keep(bass), keep(drums)],
      newStems: [{ recordingId: ids[0], labels: ['Percussion'] }, { recordingId: ids[1], labels: ['Piano'] }],
    }).expect(201)
    const owner = new Types.ObjectId(jo.id)
    expect(await Usage.countDocuments({ owner, kind: 'upload' })).toBe(2)
    expect(await Usage.countDocuments({ owner, kind: 'publish' })).toBe(1)
  })
})

describe('a send that fails part way', () => {
  it('gives a second send that claims the same new stem a conflict, releasing only its own claims', async () => {
    const { path, guitar, vocals, bass, drums } = await copperWire()
    const jo = await signedIn('Jo')
    const shared = await readyFile(jo.agent)
    const other = await readyFile(jo.agent)
    const baseStems = [keep(guitar), keep(vocals), keep(bass), keep(drums)]

    // The second send runs after the first has claimed its stem and before it saves.
    let second: request.Response | undefined
    const original = Contribution.prototype.save
    vi.spyOn(Contribution.prototype, 'save').mockImplementationOnce(async function (this: InstanceType<typeof Contribution>, ...args: Parameters<typeof original>) {
      second = await jo.agent.post(path).send({
        baseStems,
        newStems: [{ recordingId: other, labels: ['Piano'] }, { recordingId: shared, labels: ['Percussion'] }],
      })
      return original.apply(this, args)
    } as typeof original)

    const first = await jo.agent.post(path).send({ baseStems, newStems: [{ recordingId: shared, labels: ['Percussion'] }] })
    expect(first.status).toBe(201)
    expect(second!.status).toBe(409)
    expect(await projectOf(other)).toBeUndefined()
    expect(String(await projectOf(shared))).toBe(first.body.data.projectId)
    expect(await Contribution.countDocuments({ version: 5 })).toBe(0)
  })

  it('releases its new stems when the project moves on first, and leaves kept stems attached', async () => {
    const { id, path, guitar, vocals, bass, drums } = await copperWire()
    const jo = await signedIn('Jo')
    const shaker = await readyFile(jo.agent)
    const bassMix = await readyFile(jo.agent)

    // Another version is published just before this send's compare-and-set.
    const original = Project.updateOne.bind(Project)
    vi.spyOn(Project, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Project.collection.updateOne({ _id: new Types.ObjectId(id) }, { $inc: { currentVersion: 1 } })
        .then(() => original(...args))) as unknown as typeof Project.updateOne)

    const res = await jo.agent.post(path).send({
      baseStems: [keep(guitar), keep(vocals), { recordingId: bass, action: 'replace', with: bassMix, tags: ['Mixing'] }, keep(drums)],
      newStems: [{ recordingId: shaker, labels: ['Percussion'] }],
    }).expect(409)
    expect(res.body.message).toBe(SENT_AT_SAME_MOMENT)
    expect(await projectOf(shaker)).toBeUndefined()
    expect(await projectOf(bassMix)).toBeUndefined()
    for (const kept of [guitar, vocals, bass, drums]) expect(String(await projectOf(kept))).toBe(id)
  })
})

describe('playing stems', () => {
  it('plays a kept stem to a listener; a stranger still can’t play a stem of a version not published yet', async () => {
    const { id, guitar, vocals, bass, drums } = await copperWire()
    const listener = await signedIn('Lee')
    expect((await listener.agent.get(`/api/recordings/${guitar}/playback-url`)).status).toBe(200)

    // Mid-send: v4 is saved with its new stem claimed, but the project is still at v3.
    const jo = await signedIn('Jo')
    const shaker = await readyFile(jo.agent)
    const stored = await Contribution.findOne({ project: id, version: 3 }).lean()
    await Contribution.create({
      project: id, contributor: new Types.ObjectId(jo.id), version: 4, parentVersion: 3,
      stems: [...stored!.stems!, { recording: new Types.ObjectId(shaker), labels: ['Percussion'], player: new Types.ObjectId(jo.id), addedIn: 4, edits: [], volume: 1, muted: false }],
    })
    await Recording.updateOne({ _id: shaker }, { $set: { project: new Types.ObjectId(id) } })
    expect((await listener.agent.get(`/api/recordings/${shaker}/playback-url`)).status).toBe(404)
    // The stems it keeps still play through the published versions.
    for (const kept of [vocals, bass, drums]) expect((await listener.agent.get(`/api/recordings/${kept}/playback-url`)).status).toBe(200)
  })

  it('judges a kept stem by its earliest version, even when an unpublished later one is stored first', async () => {
    const { id, guitar, vocals, bass, drums } = await copperWire()
    const listener = await signedIn('Lee')
    const jo = await signedIn('Jo')
    // v4 is mid-send (saved, project still at v3) and keeps every stem. v3 is
    // stored again after it, so v4 comes first in storage order.
    const v3 = await Contribution.collection.findOne({ project: new Types.ObjectId(id), version: 3 })
    await Contribution.collection.deleteOne({ _id: v3!._id })
    await Contribution.create({
      project: id, contributor: new Types.ObjectId(jo.id), version: 4, parentVersion: 3,
      stems: v3!.stems,
    })
    await Contribution.collection.insertOne(v3!)
    // Without the (project, version) index the lookup walks the stem index,
    // which lists v4 first; the version order must come from the query itself.
    await Contribution.collection.dropIndex('project_1_version_1')
    try {
      const unsorted = await Contribution.collection.findOne({ project: new Types.ObjectId(id), 'stems.recording': new Types.ObjectId(drums) })
      expect(unsorted!.version).toBe(4)
      expect((await listener.agent.get(`/api/recordings/${drums}/playback-url`)).status).toBe(200)
      for (const kept of [guitar, vocals, bass]) expect((await listener.agent.get(`/api/recordings/${kept}/playback-url`)).status).toBe(200)
    } finally {
      await Contribution.syncIndexes()
    }
  })
})

describe('sending someone else’s recording', () => {
  it('refuses another user’s upload as a new project’s stem, claiming nothing', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const own = await readyFile(ana.agent)
    const kais = await readyFile(kai.agent)
    const res = await ana.agent.post('/api/projects').send({
      title: 'Dm87',
      needs: ['Bass'],
      stems: [{ recordingId: own, labels: ['Drums'] }, { recordingId: kais, labels: ['Synth'] }],
    })
    expect(res.status).toBe(404)
    expect(res.body.message).toBe('Recording not found')
    expect(await projectOf(kais)).toBeUndefined()
    expect(await projectOf(own)).toBeUndefined()
    expect(await Project.countDocuments()).toBe(0)
  })

  it('refuses another user’s upload as a new stem, an edit or a finished mix, releasing the send’s own claims', async () => {
    const { ana, path, guitar, vocals, bass, drums } = await copperWire()
    const jo = await signedIn('Jo')
    const anas = await readyFile(ana.agent)
    const baseStems = [keep(guitar), keep(vocals), keep(bass), keep(drums)]
    const sends = [
      { baseStems, newStems: [{ recordingId: anas, labels: ['Piano'] }] },
      { baseStems: [keep(guitar), keep(vocals), { recordingId: bass, action: 'replace', with: anas, tags: ['Mixing'] }, keep(drums)] },
      { baseStems, finishedMix: { recordingId: anas, tags: ['Mastering'] } },
    ]
    for (const send of sends) {
      // Jo's own new stem goes first, so the refusal comes after one claim.
      const own = await readyFile(jo.agent)
      const res = await jo.agent.post(path).send({ ...send, newStems: [{ recordingId: own, labels: ['Percussion'] }, ...(send.newStems ?? [])] })
      expect(res.status).toBe(404)
      expect(res.body.message).toBe('Recording not found')
      expect(await projectOf(anas)).toBeUndefined()
      expect(await projectOf(own)).toBeUndefined()
    }
    expect(await Contribution.countDocuments({ version: 4 })).toBe(0)
  })
})
