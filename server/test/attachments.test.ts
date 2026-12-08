// MIDI and text files on versions: which versions may go without an audio
// mix, how attachments are claimed and released, and how the version list
// shows them.
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { MIX_REQUIRED } from '@exquisite-chorus/shared/recordings'
import { mockClient } from 'aws-sdk-client-mock'
import session from 'express-session'
import mongoose from 'mongoose'
import request from 'supertest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { Recording } from '../src/recordings/recording.model.js'
import { sweepRecordings } from '../src/recordings/sweep.js'
import { s3Storage } from '../src/storage/s3.js'
import { readyFile, withMix } from './fixtures.js'

const BUCKET = 'chorus-audio'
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
  await Promise.all([User.init(), Project.init(), Contribution.init(), Recording.init()])
})

const alice = { email: 'alice@example.com', password: 'correct horse', displayName: 'Alice' }
const bob = { email: 'bob@example.com', password: 'battery staple', displayName: 'Bob' }

async function signedIn(profile = alice) {
  const agent = request.agent(app)
  await agent.post('/api/auth/signup').send(profile).expect(201)
  return agent
}

/** A project owned by Alice, and Bob signed in to contribute to it. */
async function projectWithContributor() {
  const owner = await signedIn(alice)
  const contributor = await signedIn(bob)
  const created = await owner.post('/api/projects').send(await withMix(owner, { title: 'Porch Song', needs: ['Bass'] })).expect(201)
  const id = created.body.data.id as string
  return { owner, contributor, id, path: `/api/projects/${id}/contributions` }
}

const projectOf = async (recordingId: string) => (await Recording.findById(recordingId).lean())?.project

describe('versions with MIDI and text files', () => {
  it('sends a mix with a MIDI file: the version has both, and the MIDI file keeps its name', async () => {
    const { contributor, path } = await projectWithContributor()
    const midi = await readyFile(contributor, 'midi', 'bass-line.mid')
    const res = await contributor.post(path).send(await withMix(contributor, { skillsAdded: ['Bass'], attachmentIds: [midi] })).expect(201)
    expect(res.body.data.recordingId).toEqual(expect.any(String))
    expect(res.body.data.attachments).toEqual([{ id: midi, kind: 'midi', name: 'bass-line.mid', size: 1000 }])
  })

  it('sends a MIDI part as only a MIDI file, with no mix', async () => {
    const { contributor, path } = await projectWithContributor()
    const midi = await readyFile(contributor, 'midi')
    const res = await contributor.post(path).send({ skillsAdded: ['MIDI'], attachmentIds: [midi] }).expect(201)
    expect(res.body.data.recordingId).toBeNull()
    expect(res.body.data.attachments.map((a: { kind: string }) => a.kind)).toEqual(['midi'])
  })

  it('sends Lyrics as only a text file', async () => {
    const { contributor, path } = await projectWithContributor()
    const text = await readyFile(contributor, 'text', 'lyrics.txt')
    const res = await contributor.post(path).send({ skillsAdded: ['Lyrics'], attachmentIds: [text] }).expect(201)
    expect(res.body.data).toMatchObject({ recordingId: null, attachments: [{ id: text, kind: 'text', name: 'lyrics.txt' }] })
  })

  it('refuses a Bass part sent as only a MIDI file, leaving the file unclaimed', async () => {
    const { contributor, path, id } = await projectWithContributor()
    const midi = await readyFile(contributor, 'midi')
    const res = await contributor.post(path).send({ skillsAdded: ['Bass'], attachmentIds: [midi] }).expect(400)
    expect(res.body.message).toBe(MIX_REQUIRED)
    expect(await projectOf(midi)).toBeUndefined()
    expect(await Contribution.countDocuments({ project: id })).toBe(1)
  })

  it('refuses a version with only a note', async () => {
    const { contributor, path } = await projectWithContributor()
    expect((await contributor.post(path).send({ note: 'A lyric idea', skillsAdded: ['Lyrics'] }).expect(400)).body.message).toBe(MIX_REQUIRED)
  })

  it('refuses a new project without its original track, and attaches a text file to version 1', async () => {
    const owner = await signedIn()
    await owner.post('/api/projects').send({ title: 'Porch Song', needs: ['Bass'] }).expect(400)
    const text = await readyFile(owner, 'text', 'words.txt')
    const created = await owner.post('/api/projects').send(await withMix(owner, { title: 'Porch Song', needs: ['Bass'], attachmentIds: [text] })).expect(201)
    const history = await owner.get(`/api/projects/${created.body.data.id}/contributions`).expect(200)
    expect(history.body.data[0]).toMatchObject({ version: 1, attachments: [{ id: text, kind: 'text', name: 'words.txt', size: 1000 }] })
  })

  it('refuses audio as an attachment and a MIDI file as the mix, claiming nothing', async () => {
    const { contributor, path, id } = await projectWithContributor()
    const audio = await readyFile(contributor)
    const midi = await readyFile(contributor, 'midi')
    await contributor.post(path).send({ skillsAdded: ['MIDI'], recordingId: audio, attachmentIds: [audio] }).expect(409)
    await contributor.post(path).send({ skillsAdded: ['MIDI'], recordingId: midi }).expect(409)
    expect(await Recording.countDocuments({ project: id })).toBe(1)
  })

  it("answers 404 for someone else's attachment and 409 for one another version already uses", async () => {
    const { owner, contributor, path } = await projectWithContributor()
    const theirs = await readyFile(owner, 'midi')
    await contributor.post(path).send({ skillsAdded: ['MIDI'], attachmentIds: [theirs] }).expect(404)

    const used = await readyFile(contributor, 'midi')
    await contributor.post(path).send({ skillsAdded: ['MIDI'], attachmentIds: [used] }).expect(201)
    await contributor.post(path).send({ skillsAdded: ['MIDI'], attachmentIds: [used] }).expect(409)
  })

  it('releases only the files this request claimed when a later one fails', async () => {
    const { contributor, path, id } = await projectWithContributor()
    const earlier = await readyFile(contributor, 'midi')
    await contributor.post(path).send({ skillsAdded: ['MIDI'], attachmentIds: [earlier] }).expect(201)

    const first = await readyFile(contributor, 'midi')
    const second = await readyFile(contributor, 'text')
    const res = await contributor.post(path).send({ skillsAdded: ['MIDI', 'Lyrics'], attachmentIds: [first, second, earlier] })
    expect(res.status).toBe(409)
    expect(await projectOf(first)).toBeUndefined()
    expect(await projectOf(second)).toBeUndefined()
    // The earlier version's file stays linked, though it is under the same project.
    expect(String(await projectOf(earlier))).toBe(id)
    expect((await Project.findById(id).lean())?.currentVersion).toBe(2)
  })

  it('lets a delete win when it marks an attachment between the claim reading and taking it', async () => {
    const { contributor, path, id } = await projectWithContributor()
    const midi = await readyFile(contributor, 'midi')
    const original = Recording.findOneAndUpdate.bind(Recording)
    vi.spyOn(Recording, 'findOneAndUpdate').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Recording.collection
        .updateOne({ _id: new mongoose.Types.ObjectId(midi) }, { $set: { status: 'deleting' } })
        .then(() => original(...args))) as unknown as typeof Recording.findOneAndUpdate)

    expect((await contributor.post(path).send({ skillsAdded: ['MIDI'], attachmentIds: [midi] })).status).toBe(409)
    expect(await Contribution.countDocuments({ project: id })).toBe(1)
    expect(await Recording.findById(midi).lean()).toMatchObject({ status: 'deleting' })
    expect(await projectOf(midi)).toBeUndefined()
  })

  it('lets go of the original track when a new project’s attachment cannot be claimed', async () => {
    const owner = await signedIn()
    const mix = await readyFile(owner)
    const audio = await readyFile(owner)
    const midi = await readyFile(owner, 'midi')
    const res = await owner.post('/api/projects').send({ title: 'Porch Song', needs: ['Bass'], recordingId: mix, attachmentIds: [midi, audio] })
    expect(res.status).toBe(409)
    expect(await Project.countDocuments()).toBe(0)
    expect(await Contribution.countDocuments()).toBe(0)
    expect(await projectOf(mix)).toBeUndefined()
    expect(await projectOf(midi)).toBeUndefined()
  })

  it('still lets go of the other files and answers with the original error when one release fails', async () => {
    const owner = await signedIn()
    const mix = await readyFile(owner)
    const audio = await readyFile(owner)
    const midi = await readyFile(owner, 'midi')
    // The first release (the mix) fails; the MIDI file's release must still run.
    vi.spyOn(Recording, 'updateOne').mockImplementationOnce((() => Promise.reject(new Error('database hiccup'))) as unknown as typeof Recording.updateOne)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await owner.post('/api/projects').send({ title: 'Porch Song', needs: ['Bass'], recordingId: mix, attachmentIds: [midi, audio] })
    expect(res.status).toBe(409)
    expect(await projectOf(midi)).toBeUndefined()
  })

  it('treats a recording saved before kinds existed as audio: a mix, never an attachment', async () => {
    const { contributor, path } = await projectWithContributor()
    const legacy = await readyFile(contributor)
    await Recording.collection.updateOne({ _id: new mongoose.Types.ObjectId(legacy) }, { $unset: { kind: '' } })
    await contributor.post(path).send({ skillsAdded: ['MIDI'], recordingId: await readyFile(contributor), attachmentIds: [legacy] }).expect(409)
    await contributor.post(path).send({ recordingId: legacy }).expect(201)
  })

  it('keeps an attachment of a published version through the leftover sweep', async () => {
    const { contributor, path } = await projectWithContributor()
    const midi = await readyFile(contributor, 'midi')
    await contributor.post(path).send({ skillsAdded: ['MIDI'], attachmentIds: [midi] }).expect(201)
    await Recording.updateOne({ _id: midi }, { $set: { sweepAt: new Date(Date.now() - 1000) } })

    await sweepRecordings(s3Storage(s3, BUCKET))
    const kept = await Recording.findById(midi).lean()
    expect(kept).toMatchObject({ status: 'ready' })
    const deleted = s3Mock.commandCalls(DeleteObjectCommand).map((call) => call.args[0].input.Key)
    expect(deleted).not.toContain(kept!.key)
  })

  it('lists attachments in the order sent, and an empty list on versions without any', async () => {
    const { contributor, path, id } = await projectWithContributor()
    const text = await readyFile(contributor, 'text', 'b.txt')
    const midi = await readyFile(contributor, 'midi', 'a.mid')
    await contributor.post(path).send({ skillsAdded: ['MIDI', 'Lyrics'], attachmentIds: [text, midi] }).expect(201)
    // A version saved before attachments existed has no list at all.
    await Contribution.collection.updateOne({ project: new mongoose.Types.ObjectId(id), version: 1 }, { $unset: { attachments: '' } })

    const history = await contributor.get(path).expect(200)
    expect(history.body.data.map((v: { version: number; attachments: { name: string }[] }) => [v.version, v.attachments.map((a) => a.name)]))
      .toEqual([[2, ['b.txt', 'a.mid']], [1, []]])
  })
})

describe('deleting a version with its files', () => {
  /** Bob's v2 with a mix and a MIDI file; returns their ids and storage keys. */
  async function versionWithFiles() {
    const setup = await projectWithContributor()
    const midi = await readyFile(setup.contributor, 'midi', 'bass.mid')
    const sent = await setup.contributor.post(setup.path).send(await withMix(setup.contributor, { skillsAdded: ['Bass'], attachmentIds: [midi] })).expect(201)
    const ids = [sent.body.data.recordingId as string, midi]
    const keys = (await Recording.find({ _id: { $in: ids } }).lean()).map((rec) => rec.key)
    return { ...setup, ids, keys }
  }

  const deletedKeys = () => s3Mock.commandCalls(DeleteObjectCommand).map((call) => call.args[0].input.Key)

  it('removes the mix and every attachment from storage, and their recordings', async () => {
    const { contributor, path, ids, keys } = await versionWithFiles()
    await contributor.delete(`${path}/2`).expect(204)
    expect(deletedKeys().sort()).toEqual([...keys].sort())
    expect(await Recording.countDocuments({ _id: { $in: ids } })).toBe(0)
  })

  it('still deletes the version when storage fails, and the leftover sweep finishes the files', async () => {
    const { contributor, id, path, ids } = await versionWithFiles()
    s3Mock.on(DeleteObjectCommand).rejects(new Error('S3 unavailable'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await contributor.delete(`${path}/2`).expect(204)
    expect(await Contribution.exists({ project: id, version: 2 })).toBeNull()
    const left = await Recording.find({ _id: { $in: ids } }).lean()
    expect(left.map((rec) => rec.status)).toEqual(['deleting', 'deleting'])
    expect(left.every((rec) => rec.project === undefined && rec.sweepAt!.getTime() <= Date.now())).toBe(true)

    s3Mock.on(DeleteObjectCommand).resolves({})
    await sweepRecordings(s3Storage(s3, BUCKET))
    expect(await Recording.countDocuments({ _id: { $in: ids } })).toBe(0)
  })

  it('finishes a delete that stopped after letting go of the files', async () => {
    const { contributor, id, path, ids } = await versionWithFiles()
    await Contribution.updateOne({ project: id, version: 2 }, { $set: { removing: true } })
    await Recording.updateMany({ _id: { $in: ids } }, { $set: { status: 'deleting', sweepAt: new Date() }, $unset: { project: 1 } })
    await contributor.delete(`${path}/2`).expect(204)
    expect(await Contribution.exists({ project: id, version: 2 })).toBeNull()
    expect(await Recording.countDocuments({ _id: { $in: ids } })).toBe(0)
  })
})

describe('deleting a project with its files', () => {
  it('removes every version’s mix and attachments from storage, and their recordings', async () => {
    const { owner, contributor, id, path } = await projectWithContributor()
    const midi = await readyFile(contributor, 'midi', 'bass.mid')
    await contributor.post(path).send(await withMix(contributor, { skillsAdded: ['Bass'], attachmentIds: [midi] })).expect(201)
    const files = await Recording.find({ project: id }).lean()
    expect(files).toHaveLength(3)

    await owner.delete(`/api/projects/${id}`).expect(204)
    const deleted = s3Mock.commandCalls(DeleteObjectCommand).map((call) => call.args[0].input.Key)
    expect(deleted.sort()).toEqual(files.map((rec) => rec.key).sort())
    expect(await Recording.countDocuments({ _id: { $in: files.map((rec) => rec._id) } })).toBe(0)
  })
})
