// The facts the Exquisite badge needs from the API: a lossless flag on each
// version and, on project lists, the published versions that qualify now.
import { randomUUID } from 'node:crypto'
import session from 'express-session'
import request from 'supertest'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { Recording } from '../src/recordings/recording.model.js'
import { signUpConfirmed } from './accounts.js'
import { keepAll, readyFile, withStems } from './fixtures.js'

let app: ReturnType<typeof createApp>
beforeEach(() => {
  app = createApp(loadConfig({ NODE_ENV: 'test', APP_ORIGIN: 'http://localhost:5173' }), {
    clientDist: null,
    bcryptRounds: 4,
    sessionStore: new session.MemoryStore(),
  })
})

beforeAll(async () => {
  await User.init()
  await Project.init()
  await Contribution.init()
  await Recording.init()
})

const alice = { email: 'alice@example.com', password: 'correct horse', displayName: 'Alice', skills: ['Bass'] }
const bob = { email: 'bob@example.com', password: 'correct horse', displayName: 'Bob', skills: ['Drums'] }

async function signedIn(profile = alice) {
  const agent = request.agent(app)
  expect((await signUpConfirmed(agent, profile)).status).toBe(200)
  return agent
}

async function recording(email: string, contentType: string) {
  const user = await User.findOne({ email }).orFail()
  const uuid = randomUUID()
  return Recording.create({
    owner: user._id,
    status: 'ready',
    pendingKey: `pending/${user._id}/${uuid}`,
    key: `audio/${user._id}/${uuid}`,
    contentType,
  })
}

const tagged = { title: 'Field Song', needs: ['Drums'], musicalKey: 'G major', bpm: 92, genres: ['Folk'], moods: ['Hopeful'] }
const levels = { postProcessing: 'Raw', effects: 'Light', ai: 'None' } as const

/** A fully tagged project whose original is a FLAC with Raw / Light / None. */
async function qualifyingProject(agent: request.Agent, extra: Record<string, unknown> = {}) {
  const rec = await recording(alice.email, 'audio/flac')
  const res = await agent.post('/api/projects').send(await withStems(agent, { ...tagged, ...levels, recordingId: rec.id, ...extra })).expect(201)
  return res.body.data.id as string
}

const feedCard = async (agent: request.Agent, id: string, query = '') => {
  const res = await agent.get(`/api/projects${query}`).expect(200)
  return res.body.data.find((p: { id: string }) => p.id === id)
}

describe('lossless flag on the version list', () => {
  it('marks a FLAC version lossless and lists it as Exquisite on the feed', async () => {
    const agent = await signedIn()
    const id = await qualifyingProject(agent)
    const history = await agent.get(`/api/projects/${id}/contributions`).expect(200)
    expect(history.body.data[0]).toMatchObject({ version: 1, losslessAudio: true })
    expect((await feedCard(agent, id)).exquisiteVersions).toEqual([1])
  })

  // A version that sends only a text file still plays the stems it kept.
  it('marks a version that keeps lossless stems lossless, whatever it uploads, and one with an Opus stem not', async () => {
    const agent = await signedIn()
    const id = await qualifyingProject(agent)
    const lyrics = await readyFile(agent, 'text')
    await agent.post(`/api/projects/${id}/contributions`).send({ baseStems: await keepAll(`/api/projects/${id}/contributions`), attachmentIds: [lyrics], ...levels }).expect(201)
    const opus = await recording(alice.email, 'audio/webm;codecs=opus')
    await agent.post(`/api/projects/${id}/contributions`).send(await withStems(agent, { recordingId: opus.id, ...levels }, `/api/projects/${id}/contributions`)).expect(201)
    const history = await agent.get(`/api/projects/${id}/contributions`).expect(200)
    expect(history.body.data.map((v: { version: number; losslessAudio: boolean }) => [v.version, v.losslessAudio]))
      .toEqual([[3, false], [2, true], [1, true]])
    expect((await feedCard(agent, id)).exquisiteVersions).toEqual([1, 2])
  })
})

describe('Exquisite versions on project lists', () => {
  it('drops the badge as soon as the project loses its only mood', async () => {
    const agent = await signedIn()
    const id = await qualifyingProject(agent)
    expect((await feedCard(agent, id, '?mine=true')).exquisiteVersions).toEqual([1])
    await agent.patch(`/api/projects/${id}`).send({ moods: null }).expect(200)
    expect((await feedCard(agent, id, '?mine=true')).exquisiteVersions).toEqual([])
  })

  it('counts a mood saved before the mood lists', async () => {
    const agent = await signedIn()
    const id = await qualifyingProject(agent, { moods: undefined })
    expect((await feedCard(agent, id)).exquisiteVersions).toEqual([])
    await Project.collection.updateOne({ _id: (await Project.findById(id).orFail())._id }, { $set: { mood: 'Hopeful' } })
    expect((await feedCard(agent, id)).exquisiteVersions).toEqual([1])
  })

  it('lists only published versions, in ascending order', async () => {
    const agent = await signedIn()
    const id = await qualifyingProject(agent)
    const second = await recording(alice.email, 'audio/x-m4a; codecs="alac"')
    await agent.post(`/api/projects/${id}/contributions`).send(await withStems(agent, { recordingId: second.id, ...levels }, `/api/projects/${id}/contributions`)).expect(201)
    // A version numbered past the published one, as a submission caught mid-publish would be.
    const project = await Project.findById(id).orFail()
    const third = await recording(alice.email, 'audio/wav')
    await Contribution.create({ project: project._id, contributor: project.owner, version: 3, parentVersion: 2, recording: third._id, ...levels })
    expect((await feedCard(agent, id)).exquisiteVersions).toEqual([1, 2])
  })

  it('carries the list on the matched feed, and an empty list for incomplete tags', async () => {
    const owner = await signedIn()
    const viewer = await signedIn(bob)
    const id = await qualifyingProject(owner)
    const untagged = await owner.post('/api/projects').send(await withStems(owner, { title: 'Sketch', needs: ['Drums'], ...levels })).expect(201)
    expect((await feedCard(viewer, id, '?matched=true')).exquisiteVersions).toEqual([1])
    expect((await feedCard(viewer, untagged.body.data.id, '?matched=true')).exquisiteVersions).toEqual([])
    expect((await feedCard(viewer, untagged.body.data.id)).exquisiteVersions).toEqual([])
  })
})

describe('stems versions', () => {
  it('counts every stem and the finished mix: FLAC stems with an MP3 finished mix are not Exquisite, with a FLAC one they are', async () => {
    const agent = await signedIn()
    const id = await qualifyingProject(agent)
    const path = `/api/projects/${id}/contributions`
    const mp3 = await recording(alice.email, 'audio/mpeg')
    await agent.put(`${path}/1/finished-mix`).send({ recordingId: mp3.id, tags: ['Mastering'] }).expect(200)
    expect((await agent.get(path).expect(200)).body.data[0]).toMatchObject({ version: 1, losslessAudio: false })
    expect((await feedCard(agent, id)).exquisiteVersions).toEqual([])

    const flac = await recording(alice.email, 'audio/flac')
    await agent.put(`${path}/1/finished-mix`).send({ recordingId: flac.id, tags: ['Mastering'] }).expect(200)
    expect((await agent.get(path).expect(200)).body.data[0]).toMatchObject({ version: 1, losslessAudio: true })
    expect((await feedCard(agent, id)).exquisiteVersions).toEqual([1])
  })

  it('is not Exquisite when one stem it plays is lossy, even one kept from an earlier version', async () => {
    const agent = await signedIn()
    const id = await qualifyingProject(agent)
    const path = `/api/projects/${id}/contributions`
    const opus = await recording(alice.email, 'audio/webm;codecs=opus')
    await agent.post(path).send(await withStems(agent, { recordingId: opus.id, ...levels }, path)).expect(201)
    const flac = await recording(alice.email, 'audio/flac')
    await agent.post(path).send(await withStems(agent, { recordingId: flac.id, ...levels }, path)).expect(201)
    const history = await agent.get(path).expect(200)
    expect(history.body.data.map((v: { version: number; losslessAudio: boolean }) => [v.version, v.losslessAudio]))
      .toEqual([[3, false], [2, false], [1, true]])
    expect((await feedCard(agent, id)).exquisiteVersions).toEqual([1])
  })
})
