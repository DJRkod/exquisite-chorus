// Daily per-account limits: 50 upload requests and 20 new projects or
// versions per rolling 24 hours, counted in the usage collection.
import { randomUUID } from 'node:crypto'
import { S3Client } from '@aws-sdk/client-s3'
import { mockClient } from 'aws-sdk-client-mock'
import session from 'express-session'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { Usage, type UsageKind } from '../src/limits/usage.model.js'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { Recording } from '../src/recordings/recording.model.js'
import { SENT_AT_SAME_MOMENT } from '@exquisite-chorus/shared/messages'
import { signUpConfirmed } from './accounts.js'
import { withStems } from './fixtures.js'

const HOUR = 60 * 60 * 1000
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

const alice = { email: 'alice@example.com', password: 'correct horse', displayName: 'Alice', skills: ['Bass'] }
const bob = { email: 'bob@example.com', password: 'battery staple', displayName: 'Bob', skills: ['Drums'] }

async function signedIn(profile = alice) {
  const agent = request.agent(app)
  const res = await signUpConfirmed(agent, profile)
  expect(res.status).toBe(200)
  return { agent, userId: new Types.ObjectId(res.body.data.id as string) }
}

/** `count` usage records for `owner`, each made `hoursAgo` hours ago (oldest first when given a list). */
async function usedEarlier(owner: Types.ObjectId, kind: UsageKind, count: number, hoursAgo: number | number[]) {
  const ages = Array.isArray(hoursAgo) ? hoursAgo : Array.from({ length: count }, () => hoursAgo)
  await Usage.insertMany(ages.map((age) => ({ owner, kind, createdAt: new Date(Date.now() - age * HOUR) })))
}

async function readyRecording(owner: Types.ObjectId) {
  const uuid = randomUUID()
  return Recording.create({
    owner,
    status: 'ready',
    pendingKey: `pending/${owner}/${uuid}`,
    key: `audio/${owner}/${uuid}`,
    contentType: 'audio/wav',
  })
}

const presign = (agent: request.Agent) => agent.post('/api/recordings').send({ contentType: 'audio/wav', size: 1000 })
const newProject = async (agent: request.Agent, extra: Record<string, unknown> = {}) =>
  agent.post('/api/projects').send(await withStems(agent, { title: 'Porch Song', needs: ['Bass'], ...extra }))

describe('upload limit', () => {
  it('refuses a 51st upload request in 24 hours with a wait, creating nothing', async () => {
    const { agent, userId } = await signedIn()
    await usedEarlier(userId, 'upload', 50, 2)

    const res = await presign(agent)
    expect(res.status).toBe(429)
    expect(res.body.data).toBeNull()
    expect(res.body.message).toBe('You’ve reached the limit of 50 uploads a day. You can upload again in about 22 hours.')
    expect(Number(res.headers['retry-after'])).toBeCloseTo(22 * 3600, -2)
    expect(await Recording.countDocuments()).toBe(0)
    expect(await Usage.countDocuments({ owner: userId, kind: 'upload' })).toBe(50)
  })

  it('counts the wait from the oldest counted upload', async () => {
    const { agent, userId } = await signedIn()
    await usedEarlier(userId, 'upload', 50, [23, ...Array.from({ length: 49 }, () => 1)])

    const res = await presign(agent)
    expect(res.status).toBe(429)
    expect(res.body.message).toMatch(/You can upload again in about 1 hour\.$/)
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(3500)
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(3600)
  })

  it('says minutes when the wait is under an hour', async () => {
    const { agent, userId } = await signedIn()
    await usedEarlier(userId, 'upload', 50, 23.75)

    const res = await presign(agent)
    expect(res.status).toBe(429)
    expect(res.body.message).toMatch(/You can upload again in about 15 minutes\.$/)
  })

  it('stops counting uploads older than 24 hours', async () => {
    const { agent, userId } = await signedIn()
    await usedEarlier(userId, 'upload', 50, 25)
    expect((await presign(agent)).status).toBe(201)
  })

  it('counts per account', async () => {
    const { userId: aliceId } = await signedIn()
    await usedEarlier(aliceId, 'upload', 50, 1)
    const { agent: bobAgent } = await signedIn(bob)
    expect((await presign(bobAgent)).status).toBe(201)
  })

  it('records each upload request, and lets at most one of two simultaneous requests past the last slot', async () => {
    const { agent, userId } = await signedIn()
    await usedEarlier(userId, 'upload', 49, 1)

    const results = await Promise.all([presign(agent), presign(agent)])
    expect(results.filter((res) => res.status === 201).length).toBeLessThanOrEqual(1)
    expect(results.every((res) => res.status === 201 || res.status === 429)).toBe(true)
    expect(await Usage.countDocuments({ owner: userId, kind: 'upload' })).toBeLessThanOrEqual(50)
    expect(await Recording.countDocuments()).toBe(results.filter((res) => res.status === 201).length)
  })
})

describe('publish limit', () => {
  it('counts projects and versions together: the 20th publish passes, the 21st is refused', async () => {
    const { agent, userId } = await signedIn()
    await usedEarlier(userId, 'publish', 19, 3)

    const created = await newProject(agent)
    expect(created.status).toBe(201)
    expect(await Usage.countDocuments({ owner: userId, kind: 'publish' })).toBe(20)

    const rec = await readyRecording(userId)
    const res = await agent.post(`/api/projects/${created.body.data.id}/contributions`).send(await withStems(agent, { recordingId: rec.id }, `/api/projects/${created.body.data.id}/contributions`))
    expect(res.status).toBe(429)
    expect(res.body.message).toBe(
      'You’ve reached the limit of 20 new projects and versions a day. You can publish again in about 21 hours.',
    )
    expect(res.headers['retry-after']).toBeDefined()
    expect(await Contribution.countDocuments()).toBe(1)
    // The upload is kept, ready to send once the wait is over.
    const kept = await Recording.findById(rec._id).lean()
    expect(kept?.status).toBe('ready')
    expect(kept?.project).toBeUndefined()
  })

  it('refuses a new project over the limit and creates nothing', async () => {
    const { agent, userId } = await signedIn()
    await usedEarlier(userId, 'publish', 20, 1)
    const res = await newProject(agent)
    expect(res.status).toBe(429)
    expect(await Project.countDocuments()).toBe(0)
    expect(await Usage.countDocuments({ owner: userId, kind: 'publish' })).toBe(20)
  })

  it('does not count a contribution that fails because another version landed first', async () => {
    const { agent, userId } = await signedIn()
    const project = (await newProject(agent)).body.data
    const before = await Usage.countDocuments({ owner: userId, kind: 'publish' })

    // Another contribution moves the project on between this one's read and its update.
    const original = Project.updateOne.bind(Project)
    vi.spyOn(Project, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Project.collection
        .updateOne({ _id: new Types.ObjectId(project.id as string) }, { $inc: { currentVersion: 1 } })
        .then(() => original(...args))) as unknown as typeof Project.updateOne)

    const res = await agent.post(`/api/projects/${project.id}/contributions`).send(await withStems(agent, { note: 'Bass line' }, `/api/projects/${project.id}/contributions`))
    expect(res.status).toBe(409)
    expect(res.body.message).toBe(SENT_AT_SAME_MOMENT)
    expect(await Usage.countDocuments({ owner: userId, kind: 'publish' })).toBe(before)
  })

  it('does not count a contribution refused for a missing base version or a closed project', async () => {
    const { agent, userId } = await signedIn()
    const project = (await newProject(agent)).body.data
    const before = await Usage.countDocuments({ owner: userId, kind: 'publish' })

    const missing = await agent.post(`/api/projects/${project.id}/contributions`).send(await withStems(agent, { note: 'x', baseVersion: 9 }, `/api/projects/${project.id}/contributions`))
    expect(missing.status).toBe(404)
    await agent.patch(`/api/projects/${project.id}`).send({ status: 'closed' }).expect(200)
    const closed = await agent.post(`/api/projects/${project.id}/contributions`).send(await withStems(agent, { note: 'x' }, `/api/projects/${project.id}/contributions`))
    expect(closed.status).toBe(409)
    expect(await Usage.countDocuments({ owner: userId, kind: 'publish' })).toBe(before)
  })

  it('does not count a project whose recording is already attached elsewhere', async () => {
    const { agent, userId } = await signedIn()
    const rec = await readyRecording(userId)
    expect((await newProject(agent, { recordingId: rec.id })).status).toBe(201)

    const res = await newProject(agent, { recordingId: rec.id })
    expect(res.status).toBe(409)
    expect(await Usage.countDocuments({ owner: userId, kind: 'publish' })).toBe(1)
  })
})

describe('GET /api/limits/publish', () => {
  it('reports the publishes left today without using one', async () => {
    const { agent, userId } = await signedIn()
    await usedEarlier(userId, 'publish', 5, 1)

    const res = await agent.get('/api/limits/publish')
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ limit: 20, remaining: 15, message: null })
    expect(await Usage.countDocuments({ owner: userId, kind: 'publish' })).toBe(5)
  })

  it('names the wait once the limit is reached', async () => {
    const { agent, userId } = await signedIn()
    await usedEarlier(userId, 'publish', 20, 4)

    const res = await agent.get('/api/limits/publish')
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({
      limit: 20,
      remaining: 0,
      message: 'You’ve reached the limit of 20 new projects and versions a day. You can publish again in about 20 hours.',
    })
  })

  it('needs a session', async () => {
    expect((await request(app).get('/api/limits/publish')).status).toBe(401)
  })
})
