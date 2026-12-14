// A stems version after it is sent: its author's saved balance and finished
// mix, and which files deleting a version or a whole project lets go of.
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { EDIT_NEEDS_TAG } from '@exquisite-chorus/shared/messages'
import { encodeOutline } from '@exquisite-chorus/shared/outline'
import { mockClient } from 'aws-sdk-client-mock'
import session from 'express-session'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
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
  s3Mock.on(DeleteObjectCommand).resolves({})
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
  await Promise.all([User.init(), Project.init(), Contribution.init(), Recording.init()])
})

async function signedIn(displayName: string) {
  const agent = request.agent(app)
  const res = await signUpConfirmed(agent, { email: `${displayName.toLowerCase()}@example.com`, password: 'correct horse', displayName })
  expect(res.status).toBe(200)
  return { agent, id: res.body.data.id as string }
}

const keep = (recordingId: string) => ({ recordingId, action: 'keep' })
const projectOf = async (id: string) => (await Recording.findById(id).lean())?.project
const keyOf = async (id: string) => (await Recording.findById(id).lean())!.key
const deletedKeys = () => s3Mock.commandCalls(DeleteObjectCommand).map((call) => call.args[0].input.Key)

/** Jo's project: v1 plays Jo's Bass and Drums; Lee sends v2 on it, keeping both and adding a Guitar stem. */
async function jamWithLee() {
  const jo = await signedIn('Jo')
  const lee = await signedIn('Lee')
  const bass = await readyFile(jo.agent)
  const drums = await readyFile(jo.agent)
  const created = await jo.agent.post('/api/projects').send({
    title: 'Copper Wire',
    needs: ['Vocals'],
    stems: [{ recordingId: bass, labels: ['Bass'] }, { recordingId: drums, labels: ['Drums'] }],
  }).expect(201)
  const id = created.body.data.id as string
  const path = `/api/projects/${id}/contributions`
  const guitar = await readyFile(lee.agent)
  await lee.agent.post(path).send({
    baseStems: [keep(bass), keep(drums)],
    newStems: [{ recordingId: guitar, labels: ['Guitar'] }],
  }).expect(201)
  return { jo, lee, id, path, bass, drums, guitar }
}

describe('saving a version’s balance', () => {
  it('saves the author’s levels and returns them on the version', async () => {
    const { lee, path, bass, drums, guitar } = await jamWithLee()
    const res = await lee.agent.put(`${path}/2/balance`).send({
      balance: [{ recordingId: drums, volume: 0.4, muted: false }, { recordingId: bass, volume: 1, muted: true }],
    }).expect(200)
    expect(res.body.data.stems.map((s: { recordingId: string; volume: number; muted: boolean }) => [s.recordingId, s.volume, s.muted]))
      .toEqual([[bass, 1, true], [drums, 0.4, false], [guitar, 1, false]])

    const list = (await lee.agent.get(path).expect(200)).body.data
    const v2 = list.find((v: { version: number }) => v.version === 2)
    expect(v2.stems.find((s: { recordingId: string }) => s.recordingId === drums)).toMatchObject({ volume: 0.4, muted: false })
    // The version it built on keeps its own levels.
    const v1 = list.find((v: { version: number }) => v.version === 1)
    expect(v1.stems.find((s: { recordingId: string }) => s.recordingId === drums)).toMatchObject({ volume: 1, muted: false })
  })

  it('refuses anyone but the version’s author, the project owner included', async () => {
    const { jo, path, drums } = await jamWithLee()
    await jo.agent.put(`${path}/2/balance`).send({ balance: [{ recordingId: drums, volume: 0.2, muted: false }] }).expect(403)
    const v2 = await Contribution.findOne({ version: 2 }).lean()
    expect(v2!.stems!.find((s) => String(s.recording) === drums)!.volume).toBe(1)
  })

  it('refuses a level for a stem the version does not play', async () => {
    const { jo, path, guitar } = await jamWithLee()
    await jo.agent.put(`${path}/1/balance`).send({ balance: [{ recordingId: guitar, volume: 0.5, muted: false }] }).expect(400)
  })

  it('refuses a version made before stems', async () => {
    const { jo } = await jamWithLee()
    const old = await Project.create({ owner: new Types.ObjectId(jo.id), title: 'Old Song', needs: ['Bass'] })
    await Contribution.create({ project: old._id, contributor: new Types.ObjectId(jo.id), version: 1, parentVersion: null, recording: new Types.ObjectId() })
    await jo.agent.put(`/api/projects/${String(old._id)}/contributions/1/balance`).send({ balance: [] }).expect(409)
  })
})

describe('loudness outlines in version lists', () => {
  it('lists each stem’s and the finished mix’s outline, and null for a stem without one', async () => {
    const { lee, path, bass, drums, guitar } = await jamWithLee()
    const master = await readyFile(lee.agent)
    await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: master, tags: ['Mastering'] }).expect(200)
    const outlines = {
      [bass]: encodeOutline(new Uint8Array(256).fill(10)),
      [guitar]: encodeOutline(new Uint8Array(256).fill(20)),
      [master]: encodeOutline(new Uint8Array(256).fill(30)),
    }
    for (const [id, outline] of Object.entries(outlines)) await Recording.updateOne({ _id: id }, { outline })

    const v2 = (await lee.agent.get(path).expect(200)).body.data.find((v: { version: number }) => v.version === 2)
    const byId = new Map(v2.stems.map((stem: { recordingId: string; outline: unknown }) => [stem.recordingId, stem.outline]))
    expect(byId.get(bass)).toBe(outlines[bass])
    expect(byId.get(guitar)).toBe(outlines[guitar])
    expect(byId.get(drums)).toBeNull()
    expect(v2.finishedMix.outline).toBe(outlines[master])
  })
})

describe('a version’s finished mix', () => {
  it('lets the author attach one tagged with the work it shows; nobody else can', async () => {
    const { jo, lee, path } = await jamWithLee()
    const master = await readyFile(lee.agent)
    const res = await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: master, tags: ['Mastering'] }).expect(200)
    expect(res.body.data).toMatchObject({ version: 2, skillsAdded: ['Guitar', 'Mastering'], finishedMix: { recordingId: master, tags: ['Mastering'], contentType: 'audio/mp4' } })
    expect((await lee.agent.get(path).expect(200)).body.data[0].finishedMix).toMatchObject({ recordingId: master })

    // Lee cannot master Jo's version in place, and his file stays his to use.
    const other = await readyFile(lee.agent)
    await lee.agent.put(`${path}/1/finished-mix`).send({ recordingId: other, tags: ['Mastering'] }).expect(403)
    expect(await projectOf(other)).toBeUndefined()
    await jo.agent.delete(`${path}/2/finished-mix`).expect(403)
    expect((await Contribution.findOne({ version: 2 }).lean())!.finishedMix).toBeDefined()
  })

  it('refuses a finished mix that does not say what was done', async () => {
    const { lee, path } = await jamWithLee()
    const master = await readyFile(lee.agent)
    const res = await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: master, tags: [] }).expect(400)
    expect(res.body.message).toBe(EDIT_NEEDS_TAG)
    expect(await projectOf(master)).toBeUndefined()
  })

  it('releases the old finished mix when replaced, and removing it leaves the version playing its stems', async () => {
    const { lee, id, path, bass, drums, guitar } = await jamWithLee()
    const first = await readyFile(lee.agent)
    const second = await readyFile(lee.agent)
    const firstKey = await keyOf(first)
    const secondKey = await keyOf(second)
    await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: first, tags: ['Mixing'] }).expect(200)

    const replaced = await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: second, tags: ['Mastering'] }).expect(200)
    expect(replaced.body.data.finishedMix).toMatchObject({ recordingId: second, tags: ['Mastering'] })
    expect(deletedKeys()).toEqual([firstKey])
    expect(await Recording.exists({ _id: first })).toBeNull()
    expect(String(await projectOf(second))).toBe(id)

    const removed = await lee.agent.delete(`${path}/2/finished-mix`).expect(200)
    expect(removed.body.data).toMatchObject({ finishedMix: null, skillsAdded: ['Guitar'] })
    expect(removed.body.data.stems.map((s: { recordingId: string }) => s.recordingId)).toEqual([bass, drums, guitar])
    expect(deletedKeys()).toEqual([firstKey, secondKey])
    expect((await Contribution.findOne({ version: 2 }).lean())!.finishedMix).toBeUndefined()
  })

  it('releases the new recording when the version is deleted between the claim and attaching it', async () => {
    const { lee, path } = await jamWithLee()
    const master = await readyFile(lee.agent)
    const original = Contribution.findOneAndUpdate.bind(Contribution)
    vi.spyOn(Contribution, 'findOneAndUpdate').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Contribution.collection.deleteOne({ version: 2 }).then(() => original(...args))) as unknown as typeof Contribution.findOneAndUpdate)

    await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: master, tags: ['Mastering'] }).expect(404)
    expect(await projectOf(master)).toBeUndefined()
  })

  it('releases the new recording when a delete of the version has already begun', async () => {
    const { lee, path } = await jamWithLee()
    const master = await readyFile(lee.agent)
    const original = Contribution.findOneAndUpdate.bind(Contribution)
    vi.spyOn(Contribution, 'findOneAndUpdate').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Contribution.collection.updateOne({ version: 2 }, { $set: { removing: true } }).then(() => original(...args))) as unknown as typeof Contribution.findOneAndUpdate)

    await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: master, tags: ['Mastering'] }).expect(404)
    expect(await projectOf(master)).toBeUndefined()
  })

  it('says whether the version is still lossless after the finished mix changes', async () => {
    const { lee, path, bass, drums, guitar } = await jamWithLee()
    const flac = (id: string) => Recording.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { contentType: 'audio/flac' } })
    for (const stem of [bass, drums, guitar]) await flac(stem)
    const lossy = await readyFile(lee.agent)
    const lossless = await readyFile(lee.agent)
    await flac(lossless)

    const withLossy = await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: lossy, tags: ['Mastering'] }).expect(200)
    expect(withLossy.body.data.losslessAudio).toBe(false)
    const withLossless = await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: lossless, tags: ['Mastering'] }).expect(200)
    expect(withLossless.body.data.losslessAudio).toBe(true)
    const removed = await lee.agent.delete(`${path}/2/finished-mix`).expect(200)
    expect(removed.body.data.losslessAudio).toBe(true)
    const balanced = await lee.agent.put(`${path}/2/balance`).send({ balance: [{ recordingId: bass, volume: 0.5, muted: false }] }).expect(200)
    expect(balanced.body.data.losslessAudio).toBe(true)
  })

  it('keeps the needs a version derived before its finished mix changed what it added', async () => {
    const { lee, id, path } = await jamWithLee()
    // Versions saved before they stored needs derive them: v1 from the project, v2 from v1.
    await Project.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { needs: ['Vocals', 'Mastering'] } })
    await Contribution.collection.updateMany({ project: new Types.ObjectId(id) }, { $unset: { needs: 1, needNotes: 1 } })
    const needsOfV2 = async () => (await lee.agent.get(path).expect(200)).body.data.find((v: { version: number }) => v.version === 2).needs
    expect(await needsOfV2()).toEqual(['Vocals', 'Mastering'])

    const master = await readyFile(lee.agent)
    await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: master, tags: ['Mastering'] }).expect(200)
    expect(await needsOfV2()).toEqual(['Vocals', 'Mastering'])
    await lee.agent.delete(`${path}/2/finished-mix`).expect(200)
    expect(await needsOfV2()).toEqual(['Vocals', 'Mastering'])
  })

  it('deletes a finished mix attached after the delete read the version', async () => {
    const { lee, id, path } = await jamWithLee()
    const master = await readyFile(lee.agent)
    const masterKey = await keyOf(master)
    // The attach lands between the delete reading the version and marking it.
    const original = Contribution.findOneAndUpdate.bind(Contribution)
    vi.spyOn(Contribution, 'findOneAndUpdate').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Recording.collection.updateOne({ _id: new Types.ObjectId(master) }, { $set: { project: new Types.ObjectId(id) } })
        .then(() => Contribution.collection.updateOne({ version: 2 }, { $set: { finishedMix: { recording: new Types.ObjectId(master), tags: ['Mastering'] } } }))
        .then(() => original(...args))) as unknown as typeof Contribution.findOneAndUpdate)

    await lee.agent.delete(`${path}/2`).expect(204)
    expect(deletedKeys()).toContain(masterKey)
    expect(await Recording.exists({ _id: master })).toBeNull()
  })
})

describe('deleting stems versions', () => {
  it('deletes a leaf version’s own new stems and edits, never the stems it kept', async () => {
    const { jo, lee, id, path, bass, drums, guitar } = await jamWithLee()
    const kai = await signedIn('Kai')
    const drumsEdit = await readyFile(kai.agent)
    const keys = await readyFile(kai.agent)
    await kai.agent.post(path).send({
      baseStems: [keep(bass), { recordingId: drums, action: 'replace', with: drumsEdit, tags: ['Mixing'] }, keep(guitar)],
      newStems: [{ recordingId: keys, labels: ['Keys'] }],
    }).expect(201)
    const ownKeys = [await keyOf(drumsEdit), await keyOf(keys)]

    await kai.agent.delete(`${path}/3`).expect(204)
    expect(deletedKeys().sort()).toEqual(ownKeys.sort())
    for (const kept of [bass, drums, guitar]) {
      expect(await Recording.findById(kept).lean()).toMatchObject({ status: 'ready', project: new Types.ObjectId(id) })
    }
    // The versions that play them still let listeners play them.
    expect((await jo.agent.get(`/api/recordings/${guitar}/playback-url`)).status).toBe(200)
    expect((await lee.agent.get(`/api/recordings/${drums}/playback-url`)).status).toBe(200)
  })

  it('deletes the old mix a converted version kept, with the version or with the project', async () => {
    const { jo, lee, id, path } = await jamWithLee()
    // A version converted to stems by a one-off script keeps its old mix, claimed for the project.
    const keep = async (version: number, owner: typeof jo) => {
      const premix = await readyFile(owner.agent)
      await Recording.collection.updateOne({ _id: new Types.ObjectId(premix) }, { $set: { project: new Types.ObjectId(id) } })
      await Contribution.collection.updateOne({ version }, { $set: { premix: new Types.ObjectId(premix) } })
      return keyOf(premix)
    }
    const leeKey = await keep(2, lee)
    const joKey = await keep(1, jo)

    await lee.agent.delete(`${path}/2`).expect(204)
    expect(deletedKeys()).toContain(leeKey)
    await jo.agent.delete(`/api/projects/${id}`).expect(204)
    expect(deletedKeys()).toContain(joKey)
    expect(await Recording.countDocuments()).toBe(0)
  })

  it('releases a finished mix attached while the project is being deleted', async () => {
    const { jo, lee, id, path } = await jamWithLee()
    const master = await readyFile(lee.agent)
    // The attach lands after the project delete has read its versions' files, just before it deletes them.
    let attach: number | undefined
    const original = Contribution.deleteMany.bind(Contribution)
    vi.spyOn(Contribution, 'deleteMany').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: master, tags: ['Mastering'] })
        .then((res) => { attach = res.status })
        .then(() => original(...args))) as unknown as typeof Contribution.deleteMany)

    await jo.agent.delete(`/api/projects/${id}`).expect(204)
    expect(attach).toBe(404)
    expect(await projectOf(master)).toBeUndefined()
  })

  it('deletes each stem’s file once when the project goes, however many versions play it', async () => {
    const { jo, lee, id, path, bass, drums, guitar } = await jamWithLee()
    const master = await readyFile(lee.agent)
    await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: master, tags: ['Mastering'] }).expect(200)
    const vocals = await readyFile(jo.agent)
    await jo.agent.post(path).send({
      baseStems: [keep(bass), keep(drums), keep(guitar)],
      newStems: [{ recordingId: vocals, labels: ['Vocals'] }],
    }).expect(201)
    const files = await Recording.find({ project: id }).lean()
    expect(files).toHaveLength(5)

    await jo.agent.delete(`/api/projects/${id}`).expect(204)
    expect(deletedKeys().sort()).toEqual(files.map((rec) => rec.key).sort())
    expect(await Recording.countDocuments()).toBe(0)
  })
})

describe('a finished mix from someone else’s upload', () => {
  it('is refused and stays unclaimed, and the version keeps no finished mix', async () => {
    const { jo, lee, path } = await jamWithLee()
    const jos = await readyFile(jo.agent)
    const res = await lee.agent.put(`${path}/2/finished-mix`).send({ recordingId: jos, tags: ['Mastering'] })
    expect(res.status).toBe(404)
    expect(res.body.message).toBe('Recording not found')
    expect(await projectOf(jos)).toBeUndefined()
    expect((await Contribution.findOne({ version: 2 }).lean())!.finishedMix).toBeUndefined()
  })
})
