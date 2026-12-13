// Text limits count characters as a person sees them (an emoji is one), text
// with nothing visible is empty, and a version that loses a same-moment race
// gets a reply that says to send again.
import { randomUUID } from 'node:crypto'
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
import { withStems } from './fixtures.js'

const ZWSP = '​'
const INVISIBLE = ` ${ZWSP}⁠﻿‍ `
const EMOJI = '🎸' // two UTF-16 units
const FAMILY = '👨‍👩‍👧‍👦' // eleven UTF-16 units, one character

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

let signups = 0
async function signedIn(body: Record<string, unknown> = {}) {
  signups += 1
  const agent = request.agent(app)
  const res = await signUpConfirmed(agent, { email: `user${signups}@example.com`, password: 'correct horse', displayName: `User ${signups}`, skills: ['Bass'], ...body })
  return { agent, res }
}

const project = { title: 'Night Drive', needs: ['Drums'] }

describe('display name at sign-up', () => {
  it('refuses a name with nothing visible', async () => {
    const { res } = await signedIn({ displayName: INVISIBLE })
    expect(res.status).toBe(400)
    expect(res.body.message).toBe('Display name must be 1 to 50 characters')
  })

  it('counts an emoji as one character', async () => {
    expect((await signedIn({ displayName: FAMILY.repeat(50) })).res.status).toBe(200)
    expect((await signedIn({ displayName: FAMILY.repeat(51) })).res.status).toBe(400)
  })
})

describe('musician search', () => {
  it('counts an emoji as one character and refuses a search with nothing visible', async () => {
    const { agent } = await signedIn()
    await agent.get('/api/users').query({ search: FAMILY.repeat(50) }).expect(200)
    await agent.get('/api/users').query({ search: FAMILY.repeat(51) }).expect(400)
    await agent.get('/api/users').query({ search: ZWSP }).expect(400)
  })
})

describe('project title and description', () => {
  it('refuses a title of only a zero-width space, on create and on edit', async () => {
    const { agent } = await signedIn()
    const created = await agent.post('/api/projects').send(await withStems(agent, { ...project, title: ZWSP }))
    expect(created.status).toBe(400)
    expect(created.body.message).toBe('Title must be 1 to 140 characters')
    const id = (await agent.post('/api/projects').send(await withStems(agent, project)).expect(201)).body.data.id as string
    await agent.patch(`/api/projects/${id}`).send({ title: INVISIBLE }).expect(400)
    expect((await Project.findById(id).orFail()).title).toBe('Night Drive')
  })

  it('refuses a title of one letter padded out with combining marks', async () => {
    const { agent } = await signedIn()
    await agent.post('/api/projects').send(await withStems(agent, { ...project, title: `a${'́'.repeat(3000)}` })).expect(400)
    await agent.post('/api/projects').send(await withStems(agent, { ...project, description: `a${'́'.repeat(40000)}` })).expect(400)
    await expect(Project.create({ owner: (await User.findOne().orFail())._id, title: `a${'́'.repeat(3000)}`, needs: ['Bass'] })).rejects.toThrow()
  })

  it('takes 140 emoji as a title, and refuses 141', async () => {
    const { agent } = await signedIn()
    const saved = await agent.post('/api/projects').send(await withStems(agent, { ...project, title: EMOJI.repeat(140) })).expect(201)
    expect(saved.body.data.title).toBe(EMOJI.repeat(140))
    await agent.patch(`/api/projects/${saved.body.data.id}`).send({ title: FAMILY.repeat(140) }).expect(200)
    await agent.post('/api/projects').send(await withStems(agent, { ...project, title: EMOJI.repeat(141) })).expect(400)
  })

  it('stores no description when it has nothing visible, and counts emoji as one', async () => {
    const { agent } = await signedIn()
    const blank = await agent.post('/api/projects').send(await withStems(agent, { ...project, description: INVISIBLE })).expect(201)
    expect(blank.body.data.description).toBeNull()
    const id = blank.body.data.id as string
    await agent.patch(`/api/projects/${id}`).send({ description: EMOJI.repeat(2000) }).expect(200)
    await agent.patch(`/api/projects/${id}`).send({ description: EMOJI.repeat(2001) }).expect(400)
    const cleared = await agent.patch(`/api/projects/${id}`).send({ description: ZWSP }).expect(200)
    expect(cleared.body.data.description).toBeNull()
  })
})

describe('Other descriptions', () => {
  it('take 40 emoji and refuse 41, on skills, needs, genres and moods', async () => {
    const forty = FAMILY.repeat(40)
    const { res } = await signedIn({ skills: ['Other Strings'], skillNotes: { 'Other Strings': forty } })
    // Signed in after sign-up and confirmation, so the account was created.
    expect(res.status).toBe(200)
    expect(res.body.data.skillNotes).toEqual({ 'Other Strings': forty })
    const { agent } = await signedIn()
    const described = {
      ...project,
      needs: ['Other Strings'],
      needNotes: { 'Other Strings': forty },
      genres: ['Other'],
      genreNote: forty,
      moods: ['Other'],
      moodNote: forty,
    }
    const saved = await agent.post('/api/projects').send(await withStems(agent, described)).expect(201)
    expect(saved.body.data).toMatchObject({ needNotes: { 'Other Strings': forty }, genreNote: forty, moodNote: forty })
    await agent.post('/api/projects').send(await withStems(agent, { ...described, genreNote: `${forty}x` })).expect(400)
    await agent.post('/api/projects').send(await withStems(agent, { ...described, needNotes: { 'Other Strings': `${forty}x` } })).expect(400)
  })

  it('store nothing for a description with nothing visible', async () => {
    const { res } = await signedIn({ skills: ['Other Strings'], skillNotes: { 'Other Strings': INVISIBLE } })
    expect(res.body.data.skillNotes).toEqual({})
    const { agent } = await signedIn()
    const saved = await agent.post('/api/projects').send(await withStems(agent, { ...project, genres: ['Other'], genreNote: ZWSP })).expect(201)
    expect(saved.body.data.genreNote).toBeNull()
  })
})

describe('contribution note', () => {
  it('counts a note with nothing visible as no note, and an emoji as one character', async () => {
    const { agent } = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, project)).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    const blank = await agent.post(path).send(await withStems(agent, { note: INVISIBLE }, path)).expect(201)
    expect(blank.body.data.note).toBeNull()
    await agent.post(path).send(await withStems(agent, { note: EMOJI.repeat(501) }, path)).expect(400)
    const sent = await agent.post(path).send(await withStems(agent, { note: EMOJI.repeat(500) }, path)).expect(201)
    expect(sent.body.data.note).toBe(EMOJI.repeat(500))
  })
})

describe('the schemas count characters too', () => {
  it('accept what the routes accept and refuse what has nothing visible', async () => {
    const owner = await User.create({ email: 'owner@example.com', displayName: FAMILY.repeat(50), passwordHash: 'x' })
    await expect(User.create({ email: 'ghost@example.com', displayName: ZWSP, passwordHash: 'x' })).rejects.toThrow()
    const saved = await Project.create({
      owner: owner._id,
      title: FAMILY.repeat(140),
      description: FAMILY.repeat(2000),
      needs: ['Other Strings'],
      needNotes: { 'Other Strings': FAMILY.repeat(40) },
      genres: ['Other'],
      genreNote: FAMILY.repeat(40),
    })
    await Contribution.create({ project: saved._id, contributor: owner._id, version: 1, note: FAMILY.repeat(500), needNotes: { 'Other Strings': FAMILY.repeat(40) } })
    await expect(Project.create({ owner: owner._id, title: INVISIBLE, needs: ['Bass'] })).rejects.toThrow()
    await expect(Project.create({ owner: owner._id, title: 'x', needs: ['Bass'], genres: ['Other'], genreNote: 'x'.repeat(41) })).rejects.toThrow()
    await expect(Project.create({ owner: owner._id, title: 'x', needs: ['Other Strings'], needNotes: { 'Other Strings': 'x'.repeat(41) } })).rejects.toThrow()
  })
})

describe('two versions sent at the same moment', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function readyRecording() {
    const user = await User.findOne({ email: `user${signups}@example.com` }).orFail()
    const uuid = randomUUID()
    return Recording.create({
      owner: user._id,
      status: 'ready',
      pendingKey: `pending/${user._id}/${uuid}`,
      key: `audio/${user._id}/${uuid}`,
      contentType: 'audio/wav',
    })
  }

  /**
   * Runs `between` after the route has saved its version and just before it
   * counts it on the project, the window another request can hit. Writes go
   * through the raw collection, as a separate request's would.
   */
  function interleaveBeforeCount(between: () => Promise<unknown>) {
    const original = Project.updateOne.bind(Project)
    vi.spyOn(Project, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      between().then(() => original(...args))) as unknown as typeof Project.updateOne)
  }

  it('tells the later sender to send again, and the resend works with the same recording', async () => {
    const { agent } = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, project)).expect(201)).body.data.id as string
    const recording = await readyRecording()
    // The other sender's v2 is saved but the project has not counted it yet.
    const rival = await Contribution.create({ project: id, contributor: recording.owner, version: 2, parentVersion: 1, note: 'Rival' })

    const lost = await agent.post(`/api/projects/${id}/contributions`).send(await withStems(agent, { recordingId: String(recording._id), baseVersion: 1 }, `/api/projects/${id}/contributions`))
    expect(lost.status).toBe(409)
    expect(lost.body.message).toBe('Someone sent a version at the same moment. Send again to add yours.')
    expect((await Recording.findById(recording._id).orFail()).project).toBeUndefined()

    // The rival finishes: the project now counts v2, and the resend becomes v3.
    await Project.updateOne({ _id: id }, { $inc: { currentVersion: 1 } })
    const resent = await agent.post(`/api/projects/${id}/contributions`).send(await withStems(agent, { recordingId: String(recording._id), baseVersion: 1 }, `/api/projects/${id}/contributions`)).expect(201)
    expect(resent.body.data).toMatchObject({ version: 3, parentVersion: 1 })
    expect(await Contribution.exists({ _id: rival._id })).toBeTruthy()
  })

  it.each([
    ['another version is counted first', { $inc: { currentVersion: 1 } }, 'Someone sent a version at the same moment. Send again to add yours.'],
    ['the owner closes the project', { $set: { status: 'closed' } }, 'This project is closed'],
  ])('says so and undoes the send when %s in the meantime', async (_label, change, message) => {
    const { agent } = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, project)).expect(201)).body.data.id as string
    const recording = await readyRecording()
    interleaveBeforeCount(() => Project.collection.updateOne({ _id: new Types.ObjectId(id) }, change))

    const res = await agent.post(`/api/projects/${id}/contributions`).send(await withStems(agent, { recordingId: String(recording._id), baseVersion: 1 }, `/api/projects/${id}/contributions`))
    expect(res.status).toBe(409)
    expect(res.body.message).toBe(message)
    expect(await Contribution.countDocuments({ project: id })).toBe(1)
    expect((await Recording.findById(recording._id).orFail()).project).toBeUndefined()
  })
})
