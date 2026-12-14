// Projects made before stems: each old version plays its full mix as one
// stem, so the project takes new versions; a version's author edits its stems
// (relabel, replace with separate files, add) without changing what versions
// built on it play; and a replaced file goes once no version plays it.
import { S3Client } from '@aws-sdk/client-s3'
import type { Skill, StemDto } from '@exquisite-chorus/shared'
import { STEMS_OUT_OF_DATE } from '@exquisite-chorus/shared/messages'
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

/** Whether a file was let go for deletion: removed, or marked for the sweep and held by no project. */
async function released(id: string): Promise<boolean> {
  const rec = await Recording.findById(id).lean()
  return !rec || (rec.status === 'deleting' && !rec.project)
}

interface OldVersion {
  contributor: string
  /** The mix's recording id; omitted for a version that carries only MIDI or text files. */
  mix?: string
  skillsAdded?: Skill[]
  parent?: number
}

/**
 * A project inserted as one saved before stems: no stems flag, and each
 * version a single claimed mix (versions numbered from 1 in order).
 */
async function oldProject(owner: string, versions: OldVersion[], needs: Skill[] = ['Bass']) {
  const project = await Project.create({ owner: new Types.ObjectId(owner), title: 'Old Song', needs, status: 'open', currentVersion: versions.length })
  for (const [i, v] of versions.entries()) {
    await Contribution.create({
      project: project._id,
      contributor: new Types.ObjectId(v.contributor),
      version: i + 1,
      parentVersion: i === 0 ? null : (v.parent ?? i),
      skillsAdded: v.skillsAdded ?? [],
      ...(v.mix ? { recording: new Types.ObjectId(v.mix) } : {}),
    })
    if (v.mix) await Recording.updateOne({ _id: v.mix }, { $set: { project: project._id } })
  }
  const id = String(project._id)
  return { id, path: `/api/projects/${id}/contributions` }
}

async function versionsOf(agent: request.Agent, path: string): Promise<Map<number, { stems: StemDto[]; skillsAdded: string[]; needs: string[] }>> {
  const list = await agent.get(path).expect(200)
  return new Map(list.body.data.map((v: { version: number }) => [v.version, v]))
}

const stored = async (id: string, version: number) => Contribution.findOne({ project: id, version }).lean()

describe('an old version reads as one stem', () => {
  it('opens the project: v1 plays its mix as a stem, and a new version can keep it', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const mix = await readyFile(ana.agent)
    const { id, path } = await oldProject(ana.id, [{ contributor: ana.id, mix, skillsAdded: ['Guitar'] }])

    const v1 = (await versionsOf(kai.agent, path)).get(1)!
    expect(v1.stems).toMatchObject([{ recordingId: mix, labels: ['Guitar'], name: 'Full mix', fromMix: true, playerId: ana.id, playerDisplayName: 'Ana', addedIn: 1, edits: [], volume: 1, muted: false }])

    const bass = await readyFile(kai.agent)
    await kai.agent.post(path).send({ baseStems: [keep(mix)], newStems: [{ recordingId: bass, labels: ['Bass'] }] }).expect(201)
    const v2 = (await versionsOf(kai.agent, path)).get(2)!
    expect(v2.stems.map((s) => [s.recordingId, s.addedIn, s.fromMix])).toEqual([[mix, 1, true], [bass, 2, undefined]])
    expect(v2.skillsAdded).toEqual(['Bass'])
    expect(v2.needs).toEqual([])

    // Reading and building on v1 stored nothing on it.
    const v1Doc = await stored(id, 1)
    expect(v1Doc?.stems).toBeUndefined()
    expect(String(v1Doc?.recording)).toBe(mix)
  })

  it('labels a version that lists no parts as Other instrument, and leaves out studio work', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const mix1 = await readyFile(ana.agent)
    const mix2 = await readyFile(kai.agent)
    const { path } = await oldProject(ana.id, [{ contributor: ana.id, mix: mix1 }, { contributor: kai.id, mix: mix2, skillsAdded: ['Bass', 'Mixing'] }])
    const versions = await versionsOf(ana.agent, path)
    expect(versions.get(1)!.stems[0].labels).toEqual(['Other instrument'])
    expect(versions.get(2)!.stems[0].labels).toEqual(['Bass'])
  })

  it('plays no stems for an old version with no mix', async () => {
    const ana = await signedIn('Ana')
    const mix = await readyFile(ana.agent)
    const { path } = await oldProject(ana.id, [{ contributor: ana.id, mix }, { contributor: ana.id, skillsAdded: ['MIDI'] }])
    expect((await versionsOf(ana.agent, path)).get(2)!.stems).toEqual([])
  })
})

describe('Edit stems', () => {
  /** Ana's old v1 mix, with Kai's v2 (a stems version) keeping it and adding a bass. */
  async function builtOn() {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const mix = await readyFile(ana.agent)
    const project = await oldProject(ana.id, [{ contributor: ana.id, mix }], ['Drums', 'Bass'])
    const bass = await readyFile(kai.agent)
    await kai.agent.post(project.path).send({ baseStems: [keep(mix)], newStems: [{ recordingId: bass, labels: ['Bass'] }] }).expect(201)
    return { ana, kai, mix, bass, ...project, edit: `${project.path}/1/stems` }
  }

  it('relabels an old version’s stem, storing its stems and keeping its file', async () => {
    const ana = await signedIn('Ana')
    const mix = await readyFile(ana.agent)
    const { id, path } = await oldProject(ana.id, [{ contributor: ana.id, mix }])
    const res = await ana.agent.put(`${path}/1/stems`).send({ stems: [{ recordingId: mix, action: 'keep', labels: ['Guitar'] }] }).expect(200)
    expect(res.body.data.stems).toMatchObject([{ recordingId: mix, labels: ['Guitar'], name: null, playerDisplayName: 'Ana', fromMix: true }])
    expect(res.body.data.skillsAdded).toEqual(['Guitar'])
    expect(res.body.data.recordingId).toBeNull()
    const doc = await stored(id, 1)
    expect(doc?.recording).toBeUndefined()
    expect(doc?.stems?.map((s) => [String(s.recording), s.fromMix])).toEqual([[mix, true]])
    expect(String(await projectOf(mix))).toBe(id)
  })

  it('marks only the old mix as a full mix, not a stem someone names Full mix', async () => {
    const ana = await signedIn('Ana')
    const mix = await readyFile(ana.agent)
    const { path } = await oldProject(ana.id, [{ contributor: ana.id, mix }])
    const named = await readyFile(ana.agent)
    const res = await ana.agent.put(`${path}/1/stems`).send({
      stems: [{ recordingId: mix, action: 'keep', labels: ['Guitar'] }],
      newStems: [{ recordingId: named, labels: ['Bass'], name: 'Full mix' }],
    }).expect(200)
    expect(res.body.data.stems.map((s: StemDto) => [s.name, s.fromMix])).toEqual([[null, true], ['Full mix', undefined]])
  })

  it('replaces a mix with separate stems in that version only; later versions start from them', async () => {
    const { ana, kai, mix, bass, path, edit } = await builtOn()
    const guitar = await readyFile(ana.agent)
    const drums = await readyFile(ana.agent)
    const res = await ana.agent.put(edit).send({
      stems: [{ recordingId: mix, action: 'replace', with: [{ recordingId: guitar, labels: ['Guitar'] }, { recordingId: drums, labels: ['Drums'] }] }],
    }).expect(200)
    expect(res.body.data.stems.map((s: StemDto) => s.recordingId)).toEqual([guitar, drums])
    expect(res.body.data.skillsAdded).toEqual(['Guitar', 'Drums'])
    // The edit filled v1's Drums need; v2 kept the needs it had.
    expect(res.body.data.needs).toEqual(['Bass'])

    const versions = await versionsOf(kai.agent, path)
    expect(versions.get(2)!.stems.map((s) => s.recordingId)).toEqual([mix, bass])
    expect(versions.get(2)!.needs).toEqual(['Drums'])
    expect(await released(mix)).toBe(false)

    const maya = await signedIn('Maya')
    const shaker = await readyFile(maya.agent)
    await maya.agent.post(path).send({ baseVersion: 1, baseStems: [keep(mix)], newStems: [{ recordingId: shaker, labels: ['Percussion'] }] }).expect(400)
    await maya.agent.post(path).send({ baseVersion: 1, baseStems: [keep(guitar), keep(drums)], newStems: [{ recordingId: shaker, labels: ['Percussion'] }] }).expect(201)
    expect((await versionsOf(maya.agent, path)).get(3)!.stems.map((s) => s.recordingId)).toEqual([guitar, drums, shaker])
  })

  it('removes the replaced mix once the last version playing it is deleted', async () => {
    const { ana, kai, mix, bass, path, edit } = await builtOn()
    const guitar = await readyFile(ana.agent)
    await ana.agent.put(edit).send({ stems: [{ recordingId: mix, action: 'replace', with: [{ recordingId: guitar, labels: ['Guitar'] }] }] }).expect(200)
    await kai.agent.delete(`${path}/2`).expect(204)
    expect(await released(mix)).toBe(true)
    expect(await released(bass)).toBe(true)
    expect(await released(guitar)).toBe(false)
  })

  it('removes a replaced file at once when no other version plays it, and returns a saved one to its owner', async () => {
    const ana = await signedIn('Ana')
    const mix = await readyFile(ana.agent)
    const kept = await readyFile(ana.agent)
    await Recording.updateOne({ _id: kept }, { $set: { saved: true } })
    const { path } = await oldProject(ana.id, [{ contributor: ana.id, mix }])
    const first = await readyFile(ana.agent)
    await ana.agent.put(`${path}/1/stems`).send({ stems: [{ recordingId: mix, action: 'replace', with: [{ recordingId: kept, labels: ['Bass'] }] }] }).expect(200)
    expect(await released(mix)).toBe(true)
    await ana.agent.put(`${path}/1/stems`).send({ stems: [{ recordingId: kept, action: 'replace', with: [{ recordingId: first, labels: ['Bass'] }] }] }).expect(200)
    expect(await Recording.findById(kept).lean()).toMatchObject({ status: 'ready', saved: true })
    expect(await projectOf(kept)).toBeUndefined()
  })

  it('deletes a replaced file a descendant still plays when the whole project goes', async () => {
    const { ana, mix, id, edit } = await builtOn()
    const guitar = await readyFile(ana.agent)
    await ana.agent.put(edit).send({ stems: [{ recordingId: mix, action: 'replace', with: [{ recordingId: guitar, labels: ['Guitar'] }] }] }).expect(200)
    await ana.agent.delete(`/api/projects/${id}`).expect(204)
    expect(await released(mix)).toBe(true)
    expect(await released(guitar)).toBe(true)
  })

  it('adds stems, keeping an old version’s parts its stems never explained', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const mix1 = await readyFile(ana.agent)
    const mix2 = await readyFile(kai.agent)
    const { path } = await oldProject(ana.id, [{ contributor: ana.id, mix: mix1 }, { contributor: kai.id, mix: mix2, skillsAdded: ['Bass', 'Mixing'] }])
    const shaker = await readyFile(kai.agent)
    const res = await kai.agent.put(`${path}/2/stems`).send({
      stems: [{ recordingId: mix2, action: 'keep', labels: ['Bass'], name: 'Full mix' }],
      newStems: [{ recordingId: shaker, labels: ['Percussion'], name: 'Shaker' }],
    }).expect(200)
    expect(res.body.data.skillsAdded).toEqual(['Bass', 'Percussion', 'Mixing'])
    expect(res.body.data.stems.map((s: StemDto) => [s.name, s.volume])).toEqual([['Full mix', 1], ['Shaker', 1]])
  })

  it('refuses to replace a stem with its own file, and keeps the file', async () => {
    const ana = await signedIn('Ana')
    const mix = await readyFile(ana.agent)
    const { id, path } = await oldProject(ana.id, [{ contributor: ana.id, mix }])
    const res = await ana.agent.put(`${path}/1/stems`).send({ stems: [{ recordingId: mix, action: 'replace', with: [{ recordingId: mix, labels: ['Bass'] }] }] }).expect(400)
    expect(res.body.message).toBe(STEMS_OUT_OF_DATE)
    expect(String(await projectOf(mix))).toBe(id)
    expect(await released(mix)).toBe(false)
  })

  it('works on a closed project', async () => {
    const ana = await signedIn('Ana')
    const mix = await readyFile(ana.agent)
    const { id, path } = await oldProject(ana.id, [{ contributor: ana.id, mix }])
    await Project.updateOne({ _id: id }, { $set: { status: 'closed' } })
    await ana.agent.put(`${path}/1/stems`).send({ stems: [{ recordingId: mix, action: 'keep', labels: ['Guitar'] }] }).expect(200)
  })

  it('belongs to the version’s author, and leaves stems it kept alone', async () => {
    const { ana, kai, mix, bass, path, edit } = await builtOn()
    expect((await kai.agent.put(edit).send({ stems: [{ recordingId: mix, action: 'keep', labels: ['Guitar'] }] })).status).toBe(403)
    const res = await kai.agent.put(`${path}/2/stems`).send({
      stems: [{ recordingId: bass, action: 'keep', labels: ['Bass'] }, { recordingId: mix, action: 'keep', labels: ['Guitar'] }],
    }).expect(400)
    expect(res.body.message).toBe(STEMS_OUT_OF_DATE)
    expect((await ana.agent.put(`${path}/9/stems`).send({ stems: [] })).status).toBe(404)
  })

  it('refuses after a delete of the version began, giving back its new files', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const mix = await readyFile(ana.agent)
    const { id, path } = await oldProject(ana.id, [{ contributor: ana.id, mix }, { contributor: kai.id, mix: await readyFile(kai.agent) }])
    await Contribution.updateOne({ project: id, version: 2 }, { $set: { removing: true } })
    const bass = await readyFile(kai.agent)
    const res = await kai.agent.put(`${path}/2/stems`).send({ stems: [{ recordingId: (await stored(id, 2))!.recording!.toString(), action: 'keep', labels: ['Bass'] }], newStems: [{ recordingId: bass, labels: ['Bass'] }] })
    expect(res.status).toBe(404)
    expect(await projectOf(bass)).toBeUndefined()
  })
})

describe('other author changes on an old version', () => {
  it('a saved balance stores its stems', async () => {
    const ana = await signedIn('Ana')
    const mix = await readyFile(ana.agent)
    const { id, path } = await oldProject(ana.id, [{ contributor: ana.id, mix }])
    const res = await ana.agent.put(`${path}/1/balance`).send({ balance: [{ recordingId: mix, volume: 0.5, muted: false }] }).expect(200)
    expect(res.body.data.stems).toMatchObject([{ recordingId: mix, volume: 0.5, name: 'Full mix' }])
    const doc = await stored(id, 1)
    expect(doc?.recording).toBeUndefined()
    expect(doc?.stems?.[0].volume).toBe(0.5)
  })

  it('a finished mix stores its stems and keeps the old parts', async () => {
    const ana = await signedIn('Ana')
    const mix = await readyFile(ana.agent)
    const master = await readyFile(ana.agent)
    const { id, path } = await oldProject(ana.id, [{ contributor: ana.id, mix, skillsAdded: ['Guitar'] }])
    const res = await ana.agent.put(`${path}/1/finished-mix`).send({ recordingId: master, tags: ['Mastering'] }).expect(200)
    expect(res.body.data.skillsAdded).toEqual(['Guitar', 'Mastering'])
    expect(res.body.data.stems.map((s: StemDto) => s.recordingId)).toEqual([mix])
    expect((await stored(id, 1))?.stems?.map((s) => String(s.recording))).toEqual([mix])
  })
})

describe('races with Edit stems', () => {
  /** Runs `between` just before the next conditional write to a version. */
  function beforeNextWrite(between: () => Promise<unknown>) {
    const original = Contribution.findOneAndUpdate.bind(Contribution)
    vi.spyOn(Contribution, 'findOneAndUpdate').mockImplementationOnce(((...args: Parameters<typeof original>) => {
      const query = original(...args)
      const then = query.then.bind(query)
      return Object.assign(query, { then: (ok: never, fail: never) => between().then(() => then(ok, fail)) })
    }) as unknown as typeof Contribution.findOneAndUpdate)
  }

  it('a balance read before an edit cannot write the old stems back', async () => {
    const ana = await signedIn('Ana')
    const mix = await readyFile(ana.agent)
    const guitar = await readyFile(ana.agent)
    const { id, path } = await oldProject(ana.id, [{ contributor: ana.id, mix }])
    beforeNextWrite(() => Contribution.collection.updateOne(
      { project: new Types.ObjectId(id), version: 1 },
      { $set: { stems: [{ recording: new Types.ObjectId(guitar), labels: ['Guitar'], player: new Types.ObjectId(ana.id), addedIn: 1, edits: [], volume: 1, muted: false }] }, $unset: { recording: 1 } },
    ))
    const res = await ana.agent.put(`${path}/1/balance`).send({ balance: [{ recordingId: mix, volume: 0.5, muted: false }] })
    expect(res.status).toBe(409)
    expect((await stored(id, 1))?.stems?.map((s) => String(s.recording))).toEqual([guitar])
  })

  it('a send whose base is edited after its read is refused, and lets go of the mix nobody plays', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const mix = await readyFile(ana.agent)
    const guitar = await readyFile(ana.agent)
    const { id, path } = await oldProject(ana.id, [{ contributor: ana.id, mix }])
    // Ana's edit lands after Kai's version is saved, before its base is checked again.
    const save = Contribution.prototype.save
    vi.spyOn(Contribution.prototype, 'save').mockImplementationOnce(async function (this: InstanceType<typeof Contribution>) {
      const result = await save.call(this)
      await ana.agent.put(`${path}/1/stems`).send({ stems: [{ recordingId: mix, action: 'replace', with: [{ recordingId: guitar, labels: ['Guitar'] }] }] }).expect(200)
      return result
    })
    const bass = await readyFile(kai.agent)
    const res = await kai.agent.post(path).send({ baseStems: [keep(mix)], newStems: [{ recordingId: bass, labels: ['Bass'] }] })
    expect(res.status).toBe(409)
    expect(res.body.message).toBe(STEMS_OUT_OF_DATE)
    expect(await Contribution.countDocuments({ project: id })).toBe(1)
    expect(await projectOf(bass)).toBeUndefined()
    expect(await released(mix)).toBe(true)
  })

  it('an edit and a delete of the last other version playing the mix still remove it', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const mix = await readyFile(ana.agent)
    const { path } = await oldProject(ana.id, [{ contributor: ana.id, mix }])
    const bass = await readyFile(kai.agent)
    await kai.agent.post(path).send({ baseStems: [keep(mix)], newStems: [{ recordingId: bass, labels: ['Bass'] }] }).expect(201)
    const guitar = await readyFile(ana.agent)
    // Ana's edit runs to the end while Kai's delete has checked its own files but not yet removed v2.
    const deleteOne = Contribution.deleteOne.bind(Contribution)
    vi.spyOn(Contribution, 'deleteOne').mockImplementationOnce(((...args: Parameters<typeof deleteOne>) => {
      const query = deleteOne(...args)
      const then = query.then.bind(query)
      const edit = () => ana.agent.put(`${path}/1/stems`).send({ stems: [{ recordingId: mix, action: 'replace', with: [{ recordingId: guitar, labels: ['Guitar'] }] }] }).expect(200)
      return Object.assign(query, { then: (ok: never, fail: never) => edit().then(() => then(ok, fail)) })
    }) as unknown as typeof Contribution.deleteOne)
    await kai.agent.delete(`${path}/2`).expect(204)
    expect(await released(mix)).toBe(true)
  })
})
