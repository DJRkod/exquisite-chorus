// Saved recordings: saving audio outside any project within the 1 GB limit,
// keeping a leftover, the list and space a musician sees, and what happens to
// a saved recording when the sweep runs or the version using it goes.
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { SAVED_RECORDINGS_LIMIT_BYTES } from '@exquisite-chorus/shared/recordings'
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
import { sweepRecordings } from '../src/recordings/sweep.js'
import { s3Storage } from '../src/storage/s3.js'
import { signUpConfirmed } from './accounts.js'
import { readyFile } from './fixtures.js'

const MB = 1024 * 1024
const HOUR = 60 * 60 * 1000
const BUCKET = 'chorus-audio'

const s3 = new S3Client({
  region: 'us-east-2',
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  requestChecksumCalculation: 'WHEN_REQUIRED',
})
const s3Mock = mockClient(s3)
const storage = s3Storage(s3, BUCKET)

let app: ReturnType<typeof createApp>
beforeEach(() => {
  s3Mock.reset()
  s3Mock.on(DeleteObjectCommand).resolves({})
  app = createApp(loadConfig({ NODE_ENV: 'test', S3_BUCKET: BUCKET, AWS_REGION: 'us-east-2' }), {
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

/** A ready recording of the agent's user, saved, of `size` bytes. */
async function savedFile(agent: request.Agent, size = 1000, name?: string): Promise<string> {
  const id = await readyFile(agent, 'audio', name)
  await Recording.updateOne({ _id: id }, { $set: { saved: true, size } })
  return id
}

/** A ready leftover of the agent's user, confirmed `hoursAgo`, due for the sweep 48 hours after that. */
async function leftover(agent: request.Agent, size = 1000, hoursAgo = 10): Promise<string> {
  const id = await readyFile(agent)
  await Recording.updateOne({ _id: id }, { $set: { size, sweepAt: new Date(Date.now() + (48 - hoursAgo) * HOUR) } })
  return id
}

const space = async (agent: request.Agent) => (await agent.get('/api/recordings/space').expect(200)).body.data.usedBytes as number
const stored = (id: string) => Recording.findById(id).lean()
const deletedKeys = () => s3Mock.commandCalls(DeleteObjectCommand).map((call) => call.args[0].input.Key)

/** A stems project of the agent's user whose one stem is `stem`; returns its contributions path and id. */
async function project(agent: request.Agent, stem: string, title = 'Dm87') {
  const created = await agent.post('/api/projects').send({ title, needs: ['Bass'], stems: [{ recordingId: stem, labels: ['Drums'] }] }).expect(201)
  const id = created.body.data.id as string
  return { id, path: `/api/projects/${id}/contributions` }
}

/** Sends a version on the project's latest that keeps `base` and adds `stems`. */
function sendVersion(agent: request.Agent, path: string, base: string[], stems: string[]) {
  return agent.post(path).send({
    baseStems: base.map((recordingId) => ({ recordingId, action: 'keep' })),
    newStems: stems.map((recordingId) => ({ recordingId, labels: ['Bass'] })),
  })
}

describe('saving a recording', () => {
  it('refuses a save past the limit before anything is uploaded or counted', async () => {
    const ana = await signedIn('Ana')
    await savedFile(ana.agent, 980 * MB)
    const res = await ana.agent.post('/api/recordings').send({ contentType: 'audio/flac', size: 40 * MB, save: true })
    expect(res.status).toBe(409)
    expect(res.body.message).toContain('980 MB of 1 GB used')
    expect(await Recording.countDocuments({ status: 'pending' })).toBe(0)
    expect(await Usage.countDocuments()).toBe(0)
    expect(s3Mock.calls()).toHaveLength(0)
  })

  it('marks a save as saved, and confirms it like any upload', async () => {
    const ana = await signedIn('Ana')
    const res = await ana.agent.post('/api/recordings').send({ contentType: 'audio/flac', size: 5 * MB, save: true, name: 'riff.flac' }).expect(201)
    expect(await stored(res.body.data.recordingId)).toMatchObject({ status: 'pending', saved: true })
  })

  it('refuses at confirm a save that other saves crowded out since presign, copying nothing', async () => {
    const ana = await signedIn('Ana')
    const res = await ana.agent.post('/api/recordings').send({ contentType: 'audio/mp4', size: 40 * MB, save: true }).expect(201)
    const id = res.body.data.recordingId as string
    const { pendingKey } = (await stored(id))!
    await savedFile(ana.agent, 980 * MB)
    s3Mock.on(HeadObjectCommand).resolves({ ContentLength: 40 * MB, ContentType: 'audio/mp4', ETag: '"x"' })
    s3Mock.on(GetObjectCommand).resolves({ Body: { transformToByteArray: async () => new Uint8Array(12) } } as never)

    const confirm = await ana.agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(confirm.status).toBe(422)
    expect(confirm.body.message).toContain('980 MB of 1 GB used')
    expect((await stored(id))?.status).toBe('rejected')
    expect(deletedKeys()).toContain(pendingKey)
    expect(s3Mock.commandCalls(CopyObjectCommand)).toHaveLength(0)
    expect(s3Mock.commandCalls(GetObjectCommand)).toHaveLength(0)
  })

  it('stops counting a saved recording sent as a stem, making room for a save of its size', async () => {
    const ana = await signedIn('Ana')
    const stem = await savedFile(ana.agent, 100 * MB)
    await savedFile(ana.agent, 900 * MB)
    expect(await space(ana.agent)).toBe(SAVED_RECORDINGS_LIMIT_BYTES)
    await ana.agent.post('/api/recordings').send({ contentType: 'audio/flac', size: 1, save: true }).expect(409)

    await project(ana.agent, stem)
    expect(await space(ana.agent)).toBe(900 * MB)
    await ana.agent.post('/api/recordings').send({ contentType: 'audio/flac', size: 100 * MB, save: true }).expect(201)
  })

  it('saves audio only', async () => {
    const ana = await signedIn('Ana')
    const res = await ana.agent.post('/api/recordings').send({ kind: 'midi', contentType: 'audio/midi', size: 100, save: true })
    expect(res.status).toBe(400)
    expect(await Recording.countDocuments()).toBe(0)
  })

  it('counts saves toward the 50 uploads a day', async () => {
    const ana = await signedIn('Ana')
    for (let i = 0; i < 50; i++) await ana.agent.post('/api/recordings').send({ contentType: 'audio/flac', size: 1, save: true }).expect(201)
    expect((await ana.agent.post('/api/recordings').send({ contentType: 'audio/flac', size: 1, save: true })).status).toBe(429)
  })
})

describe('keeping a leftover', () => {
  it('saves a 10-hour-old leftover, which then counts toward the limit and has no removal time', async () => {
    const ana = await signedIn('Ana')
    const id = await leftover(ana.agent, 30 * MB)
    const res = await ana.agent.post(`/api/recordings/${id}/keep`).expect(200)
    expect(res.body.data.saved).toBe(true)
    expect(res.body.data).not.toHaveProperty('deleteAfter')
    expect(await space(ana.agent)).toBe(30 * MB)
    // Kept again, it is returned unchanged.
    expect((await ana.agent.post(`/api/recordings/${id}/keep`).expect(200)).body.data.saved).toBe(true)
  })

  it('still sweeps a leftover nobody kept once its time passes', async () => {
    const ana = await signedIn('Ana')
    const id = await leftover(ana.agent, 30 * MB, 49)
    await sweepRecordings(storage)
    expect(await stored(id)).toBeNull()
  })

  it("refuses someone else's recording, a MIDI file, one in a version and one past the limit", async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const theirs = await leftover(kai.agent)
    expect((await ana.agent.post(`/api/recordings/${theirs}/keep`)).status).toBe(404)
    const midi = await readyFile(ana.agent, 'midi')
    expect((await ana.agent.post(`/api/recordings/${midi}/keep`)).status).toBe(404)
    const stem = await readyFile(ana.agent)
    await project(ana.agent, stem)
    expect((await ana.agent.post(`/api/recordings/${stem}/keep`)).status).toBe(409)

    await savedFile(ana.agent, 990 * MB)
    const big = await leftover(ana.agent, 20 * MB)
    const res = await ana.agent.post(`/api/recordings/${big}/keep`)
    expect(res.status).toBe(409)
    expect(res.body.message).toContain('990 MB of 1 GB used')
    expect((await stored(big))?.saved).toBeUndefined()
  })

  it('loses to a send that claims the leftover between its check and its update', async () => {
    const ana = await signedIn('Ana')
    const id = await leftover(ana.agent)
    const claimedBy = new Types.ObjectId()
    const original = Recording.findOneAndUpdate.bind(Recording)
    vi.spyOn(Recording, 'findOneAndUpdate').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Recording.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { project: claimedBy } })
        .then(() => original(...args))) as unknown as typeof Recording.findOneAndUpdate)

    const res = await ana.agent.post(`/api/recordings/${id}/keep`)
    expect(res.status).toBe(409)
    expect(await stored(id)).toMatchObject({ project: claimedBy, status: 'ready' })
    expect((await stored(id))?.saved).toBeUndefined()
  })
})

describe('listing recordings', () => {
  it('lists every saved recording however old, marks saved and leftover rows, and names the version using one', async () => {
    const ana = await signedIn('Ana')
    const old = await savedFile(ana.agent, 1000, 'old take.flac')
    await Recording.collection.updateOne({ _id: new Types.ObjectId(old) }, { $set: { createdAt: new Date(Date.now() - 365 * 24 * HOUR) } })
    const stem = await readyFile(ana.agent, 'audio', 'drums.wav')
    const { id, path } = await project(ana.agent, stem, 'Copper Wire')
    const bass = await readyFile(ana.agent, 'audio', 'bass.wav')
    await sendVersion(ana.agent, path, [stem], [bass]).expect(201)
    const rest = await Promise.all(Array.from({ length: 100 }, () => leftover(ana.agent)))

    const list = (await ana.agent.get('/api/recordings').expect(200)).body.data as { id: string; saved?: true; deleteAfter?: string }[]
    const byId = new Map(list.map((rec) => [rec.id, rec]))
    expect(list).toHaveLength(101)
    expect(list.at(-1)?.id).toBe(old)
    expect(byId.get(old)).toMatchObject({ saved: true })
    expect(byId.get(old)).not.toHaveProperty('deleteAfter')
    expect(byId.get(rest[0])).toMatchObject({ deleteAfter: expect.any(String) })
    expect(byId.get(rest[0])).not.toHaveProperty('saved')
    // The two in-project recordings are among the oldest, past the newest 100 others.
    expect(byId.has(stem)).toBe(false)

    await Recording.deleteMany({ _id: { $in: rest } })
    const short = (await ana.agent.get('/api/recordings').expect(200)).body.data as { id: string; usedIn?: unknown }[]
    const uses = new Map(short.map((rec) => [rec.id, rec.usedIn]))
    expect(uses.get(stem)).toEqual({ projectId: id, projectTitle: 'Copper Wire', version: 1 })
    expect(uses.get(bass)).toEqual({ projectId: id, projectTitle: 'Copper Wire', version: 2 })
    expect(uses.get(old)).toBeUndefined()
  })
})

describe('the sweep and saved recordings', () => {
  it('never removes a saved recording past its time: only its pending object goes, and its time is cleared', async () => {
    const ana = await signedIn('Ana')
    const id = await savedFile(ana.agent)
    await Recording.updateOne({ _id: id }, { $set: { sweepAt: new Date(Date.now() - 1000) } })
    const { pendingKey, key } = (await stored(id))!
    await sweepRecordings(storage)
    expect(deletedKeys()).toEqual([pendingKey])
    expect(deletedKeys()).not.toContain(key)
    const after = await stored(id)
    expect(after).toMatchObject({ status: 'ready', saved: true })
    expect(after?.sweepAt).toBeUndefined()
  })

  it('lets a Keep that lands between the sweep reading and marking a leftover win', async () => {
    const ana = await signedIn('Ana')
    const id = await leftover(ana.agent, 1000, 49)
    const { key } = (await stored(id))!
    const original = Recording.updateOne.bind(Recording)
    vi.spyOn(Recording, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Recording.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { saved: true } })
        .then(() => original(...args))) as unknown as typeof Recording.updateOne)

    await sweepRecordings(storage)
    expect(await stored(id)).toMatchObject({ status: 'ready', saved: true })
    expect(deletedKeys()).not.toContain(key)
  })

  it('finishes an owner delete of a saved recording whose storage delete failed', async () => {
    const ana = await signedIn('Ana')
    const id = await savedFile(ana.agent)
    const { key } = (await stored(id))!
    vi.spyOn(console, 'error').mockImplementation(() => {})
    s3Mock.on(DeleteObjectCommand).rejectsOnce(new Error('S3 down')).resolves({})
    expect((await ana.agent.delete(`/api/recordings/${id}`)).status).toBe(500)
    expect((await stored(id))?.status).toBe('deleting')

    await sweepRecordings(storage)
    expect(await stored(id)).toBeNull()
    expect(deletedKeys()).toContain(key)
  })
})

describe('letting go of a saved recording', () => {
  it('returns a saved stem to its owner when its version is deleted, even past the limit', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const drums = await readyFile(ana.agent)
    const { path } = await project(ana.agent, drums)
    const bass = await savedFile(kai.agent, 30 * MB)
    await savedFile(kai.agent, 1000 * MB)
    await sendVersion(kai.agent, path, [drums], [bass]).expect(201)
    expect(await space(kai.agent)).toBe(1000 * MB)
    const { key } = (await stored(bass))!

    await kai.agent.delete(`${path}/2`).expect(204)
    const back = await stored(bass)
    expect(back).toMatchObject({ status: 'ready', saved: true })
    expect(back?.project).toBeUndefined()
    expect(deletedKeys()).not.toContain(key)
    expect((await kai.agent.get(`/api/recordings/${bass}/playback-url`)).status).toBe(200)
    expect((await ana.agent.get(`/api/recordings/${bass}/playback-url`)).status).toBe(404)
    expect(await space(kai.agent)).toBe(1030 * MB)
    const next = await kai.agent.post('/api/recordings').send({ contentType: 'audio/flac', size: 1, save: true })
    expect(next.status).toBe(409)
    expect(next.body.message).toContain('1.03 GB of 1 GB used')
  })

  it('still removes a file uploaded while sending, and a MIDI attachment, when the version is deleted', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const drums = await readyFile(ana.agent)
    const { path } = await project(ana.agent, drums)
    const bass = await readyFile(kai.agent)
    const midi = await readyFile(kai.agent, 'midi')
    await kai.agent.post(path).send({
      baseStems: [{ recordingId: drums, action: 'keep' }],
      newStems: [{ recordingId: bass, labels: ['Bass'] }],
      attachmentIds: [midi],
    }).expect(201)
    const keys = [(await stored(bass))!.key, (await stored(midi))!.key]

    await kai.agent.delete(`${path}/2`).expect(204)
    expect(await stored(bass)).toBeNull()
    expect(await stored(midi)).toBeNull()
    expect(deletedKeys()).toEqual(expect.arrayContaining(keys))
  })

  it("returns every contributor's saved files when the whole project is deleted, and removes the rest", async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const anaSaved = await savedFile(ana.agent)
    const { path, id } = await project(ana.agent, anaSaved)
    const kaiSaved = await savedFile(kai.agent)
    const kaiDirect = await readyFile(kai.agent)
    await sendVersion(kai.agent, path, [anaSaved], [kaiSaved, kaiDirect]).expect(201)

    await ana.agent.delete(`/api/projects/${id}`).expect(204)
    for (const saved of [anaSaved, kaiSaved]) {
      const back = await stored(saved)
      expect(back).toMatchObject({ status: 'ready', saved: true })
      expect(back?.project).toBeUndefined()
    }
    expect(await stored(kaiDirect)).toBeNull()
  })

  it('returns a saved finished mix to its owner when its author replaces it', async () => {
    const ana = await signedIn('Ana')
    const drums = await readyFile(ana.agent)
    const { path } = await project(ana.agent, drums)
    const first = await savedFile(ana.agent)
    const second = await readyFile(ana.agent)
    await ana.agent.put(`${path}/1/finished-mix`).send({ recordingId: first, tags: ['Mastering'] }).expect(200)
    await ana.agent.put(`${path}/1/finished-mix`).send({ recordingId: second, tags: ['Mastering'] }).expect(200)
    const back = await stored(first)
    expect(back).toMatchObject({ status: 'ready', saved: true })
    expect(back?.project).toBeUndefined()
  })

  it('leaves a saved recording saved and ready when a send that claimed it fails, and the sweep keeps it', async () => {
    const ana = await signedIn('Ana')
    const drums = await readyFile(ana.agent)
    const { path } = await project(ana.agent, drums)
    const bass = await savedFile(ana.agent)
    const missing = String(new Types.ObjectId())
    await sendVersion(ana.agent, path, [drums], [bass, missing]).expect(404)
    const after = await stored(bass)
    expect(after).toMatchObject({ status: 'ready', saved: true })
    expect(after?.project).toBeUndefined()

    await Recording.updateOne({ _id: bass }, { $set: { sweepAt: new Date(Date.now() - 1000) } })
    await sweepRecordings(storage)
    expect(await stored(bass)).toMatchObject({ status: 'ready', saved: true })
  })

  it('never pulls a returned file out of the project that claimed it before a failed delete was retried', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const drums = await readyFile(ana.agent)
    const { path } = await project(ana.agent, drums)
    const bass = await savedFile(kai.agent)
    await sendVersion(kai.agent, path, [drums], [bass]).expect(201)

    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Contribution, 'deleteOne').mockRejectedValueOnce(new Error('database down'))
    expect((await kai.agent.delete(`${path}/2`)).status).toBe(500)
    expect((await stored(bass))?.project).toBeUndefined()

    const other = await project(kai.agent, bass, 'Other song')
    await kai.agent.delete(`${path}/2`).expect(204)
    expect(await stored(bass)).toMatchObject({ status: 'ready', saved: true, project: new Types.ObjectId(other.id) })
  })

  it('never pulls a returned file out of another version of the same project before a failed delete was retried', async () => {
    const ana = await signedIn('Ana')
    const kai = await signedIn('Kai')
    const drums = await readyFile(ana.agent)
    const { path, id } = await project(ana.agent, drums)
    const bass = await savedFile(kai.agent)
    await sendVersion(kai.agent, path, [drums], [bass]).expect(201)

    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Contribution, 'deleteOne').mockRejectedValueOnce(new Error('database down'))
    expect((await kai.agent.delete(`${path}/2`)).status).toBe(500)

    // Sent again as a new version on v1 of the same project, then the failed delete is retried.
    await kai.agent.post(path).send({
      baseStems: [{ recordingId: drums, action: 'keep' }],
      newStems: [{ recordingId: bass, labels: ['Bass'] }],
      baseVersion: 1,
    }).expect(201)
    await kai.agent.delete(`${path}/2`).expect(204)
    expect(await stored(bass)).toMatchObject({ status: 'ready', saved: true, project: new Types.ObjectId(id) })
    expect(deletedKeys()).not.toContain((await stored(bass))!.key)
  })

  it('never marks a saved file deleting when a send of the same project claims it between returning and marking', async () => {
    const ana = await signedIn('Ana')
    const drums = await readyFile(ana.agent)
    const { path, id } = await project(ana.agent, drums)
    const bass = await savedFile(ana.agent)
    await sendVersion(ana.agent, path, [drums], [bass]).expect(201)
    const projectId = new Types.ObjectId(id)
    // The second updateMany (the deleting mark) runs only after the file is claimed again.
    const original = Recording.updateMany.bind(Recording)
    vi.spyOn(Recording, 'updateMany')
      .mockImplementationOnce(((...args: Parameters<typeof original>) => original(...args)) as unknown as typeof Recording.updateMany)
      .mockImplementationOnce(((...args: Parameters<typeof original>) =>
        Recording.collection.updateOne({ _id: new Types.ObjectId(bass) }, { $set: { project: projectId } })
          .then(() => original(...args))) as unknown as typeof Recording.updateMany)

    await ana.agent.delete(`${path}/2`).expect(204)
    expect(await stored(bass)).toMatchObject({ status: 'ready', saved: true, project: projectId })
    expect(deletedKeys()).not.toContain((await stored(bass))!.key)
  })
})
