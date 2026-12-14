import { randomUUID } from 'node:crypto'
import type { Skill } from '@exquisite-chorus/shared'
import { BASE_VERSION_DELETED, BUILT_ON_VERSION, NEEDS_A_FILE } from '@exquisite-chorus/shared/messages'
import { GENRES, MOODS, MUSICAL_KEYS, SKILLS } from '@exquisite-chorus/shared/vocabulary'
import session from 'express-session'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { Contribution, ORIGINAL_TRACK_NOTE } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { Recording } from '../src/recordings/recording.model.js'
import { signUpConfirmed } from './accounts.js'
import { keepAll, TEST_STEM_LABELS, withStems } from './fixtures.js'

// The signup limiter is intentionally scoped per Express app (10 attempts
// per 15 minutes). Create a fresh app for each test so independent tests
// don't exhaust each other's rate-limit quota.
let app: ReturnType<typeof createApp>
beforeEach(() => {
  app = createApp(loadConfig({ NODE_ENV: 'test', APP_ORIGIN: 'http://localhost:5173' }), {
    clientDist: null,
    bcryptRounds: 4,
    // These API tests verify auth cookies, not MongoDB session persistence.
    sessionStore: new session.MemoryStore(),
  })
})

const alice = {
  email: 'alice@example.com',
  password: 'correct horse',
  displayName: 'Alice',
  skills: ['Bass', 'Vocals'],
}

async function signedIn(profile = alice) {
  const agent = request.agent(app)
  expect((await signUpConfirmed(agent, profile)).status).toBe(200)
  return agent
}

const validProject = {
  title: '  Indie Guitar Riff  ',
  description: 'Need drums and bass!',
  bpm: 120,
  musicalKey: 'G major',
  genres: ['Indie'],
  moods: ['Upbeat'],
  needs: ['Drums', 'Bass', 'Bass'],
}

afterEach(() => {
  vi.restoreAllMocks()
})

beforeAll(async () => {
  await User.init()
  await Project.init()
  await Contribution.init()
  await Recording.init()
})

describe('POST /api/projects', () => {
  it('requires authentication', async () => {
    const res = await request(app).post('/api/projects').send(validProject)
    expect(res.status).toBe(401)
    expect(await Project.countDocuments()).toBe(0)
  })

  it('creates an owned project and its original version', async () => {
    const agent = await signedIn()
    const res = await agent.post('/api/projects').send(await withStems(agent, validProject))
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({
      message: 'Project created',
      data: {
        title: 'Indie Guitar Riff',
        ownerDisplayName: 'Alice',
        status: 'open',
        currentVersion: 1,
        needs: ['Drums', 'Bass'],
        bpm: 120,
        genres: ['Indie'],
        moods: ['Upbeat'],
      },
    })
    const user = await User.findOne({ email: alice.email })
    expect(res.body.data.ownerId).toBe(String(user!._id))
    const saved = await Project.findById(res.body.data.id)
    expect(saved?.owner.toString()).toBe(String(user!._id))
    const versions = await Contribution.find({ project: saved!._id })
    expect(versions).toHaveLength(1)
    expect(versions[0]).toMatchObject({ version: 1, note: ORIGINAL_TRACK_NOTE, needs: ['Drums', 'Bass'] })
    expect(versions[0].contributor.toString()).toBe(String(user!._id))
  })

  it('accepts projects without optional tags and rejects owner spoofing', async () => {
    const agent = await signedIn()
    const res = await agent.post('/api/projects').send(await withStems(agent, {
      title: 'Minimal Idea',
      needs: ['Keys'],
      owner: '000000000000000000000000',
      status: 'closed',
      currentVersion: 999,
    }))
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      title: 'Minimal Idea',
      status: 'open',
      currentVersion: 1,
      description: null,
      bpm: null,
      musicalKey: null,
      genres: [],
      moods: [],
    })
    expect(res.body.data.ownerId).not.toBe('000000000000000000000000')
  })

  it.each([
    ['missing title', { ...validProject, title: '   ' }],
    ['oversized title', { ...validProject, title: 'x'.repeat(141) }],
    ['missing needs', { ...validProject, needs: undefined }],
    ['empty needs', { ...validProject, needs: [] }],
    ['unknown skills', { ...validProject, needs: ['Triangle'] }],
    ['invalid BPM', { ...validProject, bpm: 120.5 }],
    ['BPM out of range', { ...validProject, bpm: 401 }],
    ['unknown genre', { ...validProject, genres: ['Polka'] }],
    ['unknown mood', { ...validProject, moods: ['Hopeful', 'Wistful'] }],
    ['a genre that is not a list', { ...validProject, genres: 'Rock' }],
    ['a genre that is not text', { ...validProject, genres: [1] }],
    ['invalid description', { ...validProject, description: 123 }],
  ])('rejects %s with 400', async (_label, body) => {
    const agent = await signedIn()
    const res = await agent.post('/api/projects').send(await withStems(agent, body))
    expect(res.status).toBe(400)
    expect(res.body.data).toBeNull()
    expect(await Project.countDocuments()).toBe(0)
  })
})

describe('GET /api/projects', () => {
  it('requires auth and lists open projects with owner names', async () => {
    const agent = await signedIn()
    const user = await User.findOne({ email: alice.email })
    await Project.create({ owner: user!._id, title: 'Open', needs: ['Bass'] })
    await Project.create({ owner: user!._id, title: 'Closed', needs: ['Bass'], status: 'closed' })
    await request(app).get('/api/projects').expect(401)
    const res = await agent.get('/api/projects')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0]).toMatchObject({ title: 'Open', ownerDisplayName: 'Alice' })
  })

  it('matched=true returns projects requiring the user skills, excluding their own', async () => {
    const agent = await signedIn()
    const other = await User.create({ email: 'other@example.com', displayName: 'Other', passwordHash: 'unused' })
    const me = await User.findOne({ email: alice.email })
    await Project.create({ owner: other._id, title: 'Bass wanted', needs: ['Bass'] })
    await Project.create({ owner: other._id, title: 'Drummer wanted', needs: ['Drums'] })
    await Project.create({ owner: me!._id, title: 'My bass project', needs: ['Bass'] })
    const res = await agent.get('/api/projects?matched=true')
    expect(res.status).toBe(200)
    expect(res.body.data.map((p: {title:string}) => p.title)).toEqual(['Bass wanted'])
  })

  describe('matched=true with instrument families', () => {
    let signups = 0
    async function feedFor(skills: Skill[]) {
      signups += 1
      const agent = await signedIn({ ...alice, email: `player${signups}@example.com`, skills })
      const res = await agent.get('/api/projects?matched=true').expect(200)
      return res.body.data.map((p: { title: string }) => p.title).sort()
    }

    beforeEach(async () => {
      const other = await User.create({ email: 'owner@example.com', displayName: 'Owner', passwordHash: 'unused' })
      const wanted = (title: string, need: Skill) => ({ owner: other._id, title, needs: [need] })
      await Project.create(
        wanted('Woodwinds wanted', 'Woodwinds'),
        wanted('Saxophone wanted', 'Saxophone'),
        wanted('Percussion wanted', 'Percussion'),
        wanted('Xylophone wanted', 'Xylophone'),
        wanted('Guitar wanted', 'Guitar'),
        { ...wanted('Closed woodwinds', 'Woodwinds'), status: 'closed' },
      )
    })

    it('does not show a family request to someone who plays a member', async () => {
      expect(await feedFor(['Saxophone'])).toEqual(['Saxophone wanted'])
      expect(await feedFor(['Xylophone'])).toEqual(['Xylophone wanted'])
    })

    it('shows a member request to someone who plays the family, but not to a sibling', async () => {
      expect(await feedFor(['Woodwinds'])).toEqual(['Saxophone wanted', 'Woodwinds wanted'])
      expect(await feedFor(['Percussion'])).toEqual(['Percussion wanted', 'Xylophone wanted'])
      expect(await feedFor(['Clarinet'])).toEqual([])
    })

    it('does not show a Percussion request to a drummer, or a Guitar request to an electric guitarist', async () => {
      expect(await feedFor(['Drums'])).toEqual([])
      expect(await feedFor(['Electric guitar'])).toEqual([])
    })

    it('shows a family request to someone who plays its Other entry', async () => {
      expect(await feedFor(['Other Percussion'])).toEqual(['Percussion wanted'])
    })

    it('does not show a Guitar request to a Banjo player', async () => {
      expect(await feedFor(['Banjo'])).toEqual([])
    })
  })

  it('mine=true includes closed projects, and invalid flags return 400', async () => {
    const agent = await signedIn()
    const me = await User.findOne({ email: alice.email })
    await Project.create({ owner: me!._id, title: 'Closed', needs: ['Bass'], status: 'closed' })
    expect((await agent.get('/api/projects?mine=true')).body.data).toHaveLength(1)
    await agent.get('/api/projects?matched=maybe').expect(400)
    await agent.get('/api/projects?mine=true&matched=true').expect(400)
  })
})

describe('GET /api/projects/:id', () => {
  it('returns project metadata or useful 400 and 404 errors', async () => {
    const agent = await signedIn()
    const user = await User.findOne({ email: alice.email })
    const project = await Project.create({ owner: user!._id, title: 'Detail', needs: ['Vocals'] })
    await request(app).get(`/api/projects/${project._id}`).expect(401)
    const found = await agent.get(`/api/projects/${project._id}`)
    expect(found.status).toBe(200)
    expect(found.body.data).toMatchObject({ title: 'Detail', ownerDisplayName: 'Alice' })
    await agent.get('/api/projects/not-an-id').expect(400)
    await agent.get('/api/projects/000000000000000000000000').expect(404)
  })
})

const bob = { ...alice, email: 'bob@example.com', displayName: 'Bob', skills: ['Drums'] }

// Confirmed-recording fixtures keep these tests local; the recording API's
// separate suite covers the S3 upload/confirmation steps.
async function recordingFor(email: string, status: 'ready' | 'pending' = 'ready') {
  const user = await User.findOne({ email }).orFail()
  const uuid = randomUUID()
  return Recording.create({
    owner: user._id,
    status,
    pendingKey: `pending/${user._id}/${uuid}`,
    ...(status === 'ready' ? { key: `audio/${user._id}/${uuid}` } : {}),
    contentType: 'audio/wav',
  })
}

describe('original audio attachment', () => {
  it('attaches a confirmed recording to version 1 and prevents reuse', async () => {
    const agent = await signedIn()
    const rec = await recordingFor(alice.email)
    const res = await agent.post('/api/projects').send(await withStems(agent, { ...validProject, recordingId: rec.id })).expect(201)
    const id = res.body.data.id as string
    const history = await agent.get(`/api/projects/${id}/contributions`).expect(200)
    expect(history.body.data).toHaveLength(1)
    expect(history.body.data[0]).toMatchObject({ version: 1, parentVersion: null, approved: false, skillsAdded: TEST_STEM_LABELS, recordingId: null, stems: [expect.objectContaining({ recordingId: rec.id })], contributorDisplayName: 'Alice' })
    expect(history.body.data[0]).not.toHaveProperty('key')
    expect(String((await Recording.findById(rec.id))?.project)).toBe(id)
    await agent.post('/api/projects').send(await withStems(agent, { ...validProject, recordingId: rec.id })).expect(409)
    expect(await Project.countDocuments()).toBe(1)
  })

  it('gives a version made before stems its mix’s length and outline, and a stems version neither', async () => {
    const agent = await signedIn()
    const user = await User.findOne({ email: alice.email }).orFail()
    const outline = 'A'.repeat(344)
    const withOutline = await Recording.create({ owner: user._id, status: 'ready', pendingKey: `pending/${randomUUID()}`, key: `audio/${randomUUID()}`, contentType: 'audio/wav', durationMs: 111_000, outline })
    const without = await recordingFor(alice.email)
    const now = new Date()
    const { insertedId } = await Project.collection.insertOne({
      owner: user._id, title: 'Old mix', needs: [], status: 'open', stems: false, currentVersion: 2, createdAt: now, updatedAt: now,
    })
    await Contribution.collection.insertMany([
      { project: insertedId, contributor: user._id, version: 1, parentVersion: null, skillsAdded: [], recording: withOutline._id, createdAt: now, updatedAt: now },
      { project: insertedId, contributor: user._id, version: 2, parentVersion: 1, skillsAdded: [], recording: without._id, createdAt: now, updatedAt: now },
    ])
    const list = (await agent.get(`/api/projects/${insertedId}/contributions`).expect(200)).body.data
    const byVersion = (n: number) => list.find((v: { version: number }) => v.version === n)
    expect(byVersion(1)).toMatchObject({ recordingId: withOutline.id, recordingDurationMs: 111_000, recordingOutline: outline })
    expect(byVersion(2)).toMatchObject({ recordingId: without.id, recordingDurationMs: null, recordingOutline: null })

    const stemsProject = await agent.post('/api/projects').send(await withStems(agent, validProject)).expect(201)
    const [original] = (await agent.get(`/api/projects/${stemsProject.body.data.id}/contributions`).expect(200)).body.data
    expect(original).not.toHaveProperty('recordingOutline')
    expect(original).not.toHaveProperty('recordingDurationMs')
  })

  it('rejects malformed, missing, foreign and unconfirmed recordings', async () => {
    const agent = await signedIn()
    await signedIn(bob)
    const foreign = await recordingFor(bob.email)
    const pending = await recordingFor(alice.email, 'pending')
    await agent.post('/api/projects').send(await withStems(agent, { ...validProject, recordingId: 'bad' })).expect(400)
    await agent.post('/api/projects').send(await withStems(agent, { ...validProject, recordingId: '000000000000000000000000' })).expect(404)
    await agent.post('/api/projects').send(await withStems(agent, { ...validProject, recordingId: foreign.id })).expect(404)
    await agent.post('/api/projects').send(await withStems(agent, { ...validProject, recordingId: pending.id })).expect(409)
    expect(await Project.countDocuments()).toBe(0)
    expect(await Contribution.countDocuments()).toBe(0)
  })
})

describe('project contributions', () => {
  it('publishes the next mix with its own needs, and keeps the original’s', async () => {
    const owner = await signedIn()
    const contributor = await signedIn(bob)
    const original = await recordingFor(alice.email)
    const project = await owner.post('/api/projects').send(await withStems(owner, { ...validProject, recordingId: original.id })).expect(201)
    const id = project.body.data.id as string
    const path = `/api/projects/${id}/contributions`
    const mix = await recordingFor(bob.email)
    const submitted = await contributor.post(path).send(await withStems(contributor, { recordingId: mix.id, note: ' Added drums ', baseVersion: 1, needs: ['Vocals'] }, path)).expect(201)
    expect(submitted.body.data).toMatchObject({ version: 2, stems: [expect.objectContaining({ recordingId: original.id }), expect.objectContaining({ recordingId: mix.id })], note: 'Added drums', contributorDisplayName: 'Bob', needs: ['Vocals'] })
    expect((await owner.get(`/api/projects/${id}`).expect(200)).body.data).toMatchObject({ currentVersion: 2, needs: ['Vocals', 'Bass', 'Drums'] })
    const history = await owner.get(path).expect(200)
    expect(history.body.data.map((v: { needs: string[] }) => v.needs)).toEqual([['Vocals'], ['Drums', 'Bass']])
    expect(history.body.data.map((v: {version: number}) => v.version)).toEqual([2, 1])
    expect(history.body.data.map((v: { stems: { recordingId: string }[] }) => v.stems.at(-1)!.recordingId)).toEqual([mix.id, original.id])
    expect(String((await Recording.findById(mix.id))?.project)).toBe(id)
    await contributor.post(path).send(await withStems(contributor, { recordingId: mix.id, baseVersion: 1 }, path)).expect(409)
    await contributor.post(path).send(await withStems(contributor, { note: 'Missing parent', baseVersion: 99 }, path)).expect(404)
    expect(await Contribution.countDocuments()).toBe(2)
  })

  it('makes one version from two simultaneous sends of the same recording, and attaches the recording to it', async () => {
    const agent = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, validProject)).expect(201)).body.data.id as string
    const mix = await recordingFor(alice.email)
    const path = `/api/projects/${id}/contributions`

    const results = await Promise.all([
      agent.post(path).send(await withStems(agent, { recordingId: mix.id, baseVersion: 1 }, path)),
      agent.post(path).send(await withStems(agent, { recordingId: mix.id, baseVersion: 1 }, path)),
    ])
    expect(results.map((res) => res.status).sort()).toEqual([201, 409])
    const versions = await Contribution.find({ project: id, version: { $gt: 1 } }).lean()
    expect(versions).toHaveLength(1)
    expect(versions[0].stems!.map((stem) => String(stem.recording))).toContain(mix.id)
    expect(String((await Recording.findById(mix.id))?.project)).toBe(id)
  })

  it('lets a failed send go of its recording, kept for 48 hours so a retry finds it', async () => {
    const agent = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, validProject)).expect(201)).body.data.id as string
    const mix = await recordingFor(alice.email)
    // Another version lands between this send's read of the project and its update.
    const original = Project.updateOne.bind(Project)
    vi.spyOn(Project, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Project.collection
        .updateOne({ _id: new Types.ObjectId(id) }, { $inc: { currentVersion: 1 } })
        .then(() => original(...args))) as unknown as typeof Project.updateOne)

    await agent.post(`/api/projects/${id}/contributions`).send(await withStems(agent, { recordingId: mix.id }, `/api/projects/${id}/contributions`)).expect(409)
    const released = await Recording.findById(mix.id).lean()
    expect(released?.project).toBeUndefined()
    expect(released!.sweepAt!.getTime() - Date.now()).toBeGreaterThan(48 * 60 * 60 * 1000 - 60_000)
  })

  it('refuses a note-only contribution; a version keeps the base version’s needs when none are sent', async () => {
    const agent = await signedIn()
    const project = await agent.post('/api/projects').send(await withStems(agent, validProject)).expect(201)
    const id = project.body.data.id as string
    const noteOnly = await agent.post(`/api/projects/${id}/contributions`)
      .send({ note: 'New lyric idea', baseVersion: 1, baseStems: await keepAll(`/api/projects/${id}/contributions`, 1) }).expect(400)
    expect(noteOnly.body.message).toBe(NEEDS_A_FILE)
    const res = await agent.post(`/api/projects/${id}/contributions`).send(await withStems(agent, { note: 'New lyric idea', baseVersion: 1 }, `/api/projects/${id}/contributions`)).expect(201)
    expect(res.body.data).toMatchObject({ version: 2, needs: ['Drums', 'Bass'] })
    expect((await agent.get(`/api/projects/${id}`).expect(200)).body.data.needs).toEqual(['Bass', 'Drums'])
  })

  it('checks auth, input, ownership, upload status and closed projects', async () => {
    const owner = await signedIn()
    const contributor = await signedIn(bob)
    const project = await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)
    const id = project.body.data.id as string
    const path = `/api/projects/${id}/contributions`
    const foreign = await recordingFor(alice.email)
    const pending = await recordingFor(bob.email, 'pending')
    await request(app).get(path).expect(401)
    await request(app).post(path).send({ note: 'Hello' }).expect(401)
    await contributor.post(path).send({ note: '  ' }).expect(400)
    await contributor.post(path).send(await withStems(contributor, { note: 'x'.repeat(501) }, path)).expect(400)
    await contributor.post(path).send(await withStems(contributor, { note: 'Lyrics', baseVersion: 0 }, path)).expect(400)
    await contributor.post(path).send(await withStems(contributor, { recordingId: foreign.id }, path)).expect(404)
    await contributor.post(path).send(await withStems(contributor, { recordingId: pending.id }, path)).expect(409)
    await contributor.get('/api/projects/bad/contributions').expect(400)
    await contributor.get('/api/projects/000000000000000000000000/contributions').expect(404)
    await contributor.post('/api/projects/000000000000000000000000/contributions').send(await withStems(contributor, { note: 'Hello' }, '/api/projects/000000000000000000000000/contributions')).expect(404)
    await Project.updateOne({ _id: id }, { status: 'closed' })
    await contributor.post(path).send(await withStems(contributor, { note: 'Lyrics' }, path)).expect(409)
    expect(await Contribution.countDocuments()).toBe(1)
  })

  it('keeps version numbers unique for simultaneous branches and permits a conflicted submission to retry', async () => {
    const owner = await signedIn()
    const contributor = await signedIn(bob)
    const project = await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)
    const id = project.body.data.id as string
    const path = `/api/projects/${id}/contributions`
    const a = await recordingFor(bob.email)
    const b = await recordingFor(bob.email)
    const results = await Promise.all([
      contributor.post(path).send(await withStems(contributor, { recordingId: a.id, baseVersion: 1 }, path)),
      contributor.post(path).send(await withStems(contributor, { recordingId: b.id, baseVersion: 1 }, path)),
    ])
    // Either both requests serialize successfully or one sees a version-number
    // conflict. A retry still branches from v1, rather than changing its parent.
    expect(results.map((r) => r.status)).toContain(201)
    const recordings = [a, b]
    for (const [index, result] of results.entries()) {
      if (result.status === 409) {
        await contributor.post(path).send(await withStems(contributor, { recordingId: recordings[index].id, baseVersion: 1 }, path)).expect(201)
      } else {
        expect(result.status).toBe(201)
      }
    }
    expect((await Project.findById(id))?.currentVersion).toBe(3)
    const versions = await Contribution.find({ project: id }).sort({ version: 1 }).lean()
    expect(versions.map((v) => v.version)).toEqual([1, 2, 3])
    expect(versions.slice(1).map((v) => v.parentVersion)).toEqual([1, 1])
    // The original track and the two mixes.
    expect(await Recording.countDocuments({ project: id })).toBe(3)
  })
})


describe('contribution levels', () => {
  const levels = (version: { postProcessing: unknown, effects: unknown, ai: unknown }) =>
    ({ postProcessing: version.postProcessing, effects: version.effects, ai: version.ai })

  it('stores the levels a contributor states and returns null for the one left out', async () => {
    const owner = await signedIn()
    const contributor = await signedIn(bob)
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    const sent = await contributor.post(path).send(await withStems(contributor, { note: 'Drums', postProcessing: 'Lightly Corrected', effects: 'Light' }, path)).expect(201)
    expect(levels(sent.body.data)).toEqual({ postProcessing: 'Lightly Corrected', effects: 'Light', ai: null })
    const history = (await owner.get(path).expect(200)).body.data
    expect(levels(history[0])).toEqual({ postProcessing: 'Lightly Corrected', effects: 'Light', ai: null })
    expect((await contributor.get('/api/contributions?mine=true').expect(200)).body.data[0]).toMatchObject({ postProcessing: 'Lightly Corrected', effects: 'Light', ai: null })
  })

  it('stores levels sent with a new project on version 1, not on the project', async () => {
    const owner = await signedIn()
    const created = await owner.post('/api/projects').send(await withStems(owner, { ...validProject, effects: 'Heavy' })).expect(201)
    const id = created.body.data.id as string
    expect(created.body.data).not.toHaveProperty('effects')
    expect((await Project.findById(id).lean())).not.toHaveProperty('effects')
    const [original] = (await owner.get(`/api/projects/${id}/contributions`).expect(200)).body.data
    expect(levels(original)).toEqual({ postProcessing: null, effects: 'Heavy', ai: null })
  })

  it('accepts full AI without blocking it', async () => {
    const owner = await signedIn()
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    const sent = await owner.post(`/api/projects/${id}/contributions`).send(await withStems(owner, { note: 'Generated', ai: 'Full' }, `/api/projects/${id}/contributions`)).expect(201)
    expect(sent.body.data.ai).toBe('Full')
  })

  it('leaves all three unstated, and unstored, when none are sent', async () => {
    const owner = await signedIn()
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    await owner.post(`/api/projects/${id}/contributions`).send(await withStems(owner, { note: 'Plain' }, `/api/projects/${id}/contributions`)).expect(201)
    for (const version of (await owner.get(`/api/projects/${id}/contributions`).expect(200)).body.data) {
      expect(levels(version)).toEqual({ postProcessing: null, effects: null, ai: null })
    }
    for (const stored of await Contribution.find({ project: id }).lean()) {
      for (const name of ['postProcessing', 'effects', 'ai']) expect(stored).not.toHaveProperty(name)
    }
  })

  it('rejects an unknown step, a step from another scale, a number and null on both routes without claiming audio', async () => {
    const owner = await signedIn()
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    const recording = await recordingFor(alice.email)
    for (const invalid of [{ effects: 'Medium' }, { ai: 'Raw' }, { postProcessing: 3 }, { ai: null }]) {
      await owner.post('/api/projects').send(await withStems(owner, { ...validProject, recordingId: recording.id, ...invalid })).expect(400)
      await owner.post(path).send(await withStems(owner, { recordingId: recording.id, ...invalid }, path)).expect(400)
    }
    expect((await Recording.findById(recording.id))?.project).toBeUndefined()
    expect(await Project.countDocuments()).toBe(1)
    expect(await Contribution.countDocuments({ project: id })).toBe(1)
  })

  it('cannot be changed after sending, by project edits or by approval', async () => {
    const owner = await signedIn()
    const id = (await owner.post('/api/projects').send(await withStems(owner, { ...validProject, ai: 'None' })).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    for (const edit of [{ postProcessing: 'Raw' }, { effects: 'Full' }, { ai: 'Full' }]) {
      await owner.patch(`/api/projects/${id}`).send(edit).expect(400)
    }
    await owner.put(`${path}/1/approval`).expect(204)
    await owner.delete(`${path}/1/approval`).expect(204)
    const [original] = (await owner.get(path).expect(200)).body.data
    expect(levels(original)).toEqual({ postProcessing: null, effects: null, ai: 'None' })
  })
})

describe('GET /api/tags', () => {
  it('returns the shared picker options without requiring a session', async () => {
    const res = await request(app).get('/api/tags').expect(200)
    expect(res.body.data).toEqual({ skills: [...SKILLS], genres: [...GENRES], moods: [...MOODS], musicalKeys: [...MUSICAL_KEYS], bpmMin: 20, bpmMax: 400 })
  })
})

describe('project tag filters', () => {
  it('combines exact tags, BPM and requested skill', async () => {
    const agent = await signedIn()
    const owner = await User.findOne({ email: alice.email }).orFail()
    const base = { owner: owner._id, needs: ['Bass' as const], genres: ['Rock'], moods: ['Driving'], musicalKey: 'G major' as const, bpm: 120 }
    await Project.create({ ...base, title: 'Match' }, { ...base, title: 'Wrong genre', genres: ['Indie'] }, { ...base, title: 'Wrong BPM', bpm: 130 }, { ...base, title: 'Closed', status: 'closed' }, { ...base, title: 'Wrong skill', needs: ['Drums'] }, { ...base, title: 'Wrong mood', moods: ['Dreamy'] }, { ...base, title: 'Wrong key', musicalKey: 'C major' })
    const res = await agent.get('/api/projects').query({ genre: 'Rock', mood: 'Driving', musicalKey: 'G major', bpm: '120', need: 'Bass' }).expect(200)
    expect(res.body.data.map((p: {title: string}) => p.title)).toEqual(['Match'])
  })

  it('preserves skill matching when another requested skill is selected', async () => {
    const agent = await signedIn()
    const other = await User.create({ email: 'filter@example.com', displayName: 'Other', passwordHash: 'unused' })
    await Project.create({ owner: other._id, title: 'Both', needs: ['Bass', 'Drums'] }, { owner: other._id, title: 'Only drums', needs: ['Drums'] }, { owner: other._id, title: 'Only bass', needs: ['Bass'] })
    const res = await agent.get('/api/projects?matched=true&need=Drums').expect(200)
    expect(res.body.data.map((p: {title: string}) => p.title)).toEqual(['Both'])
  })

  it('matches a requested family to projects that need one of its instruments', async () => {
    const agent = await signedIn()
    const other = await User.create({ email: 'family@example.com', displayName: 'Other', passwordHash: 'unused' })
    await Project.create({ owner: other._id, title: 'Sax', needs: ['Saxophone'] }, { owner: other._id, title: 'Clarinet', needs: ['Clarinet'] }, { owner: other._id, title: 'Violin', needs: ['Violin'] })
    const res = await agent.get('/api/projects?need=Woodwinds').expect(200)
    expect(res.body.data.map((p: {title: string}) => p.title).sort()).toEqual(['Clarinet', 'Sax'])
  })

  it('does not match a requested instrument to projects that need only its family', async () => {
    const agent = await signedIn()
    const other = await User.create({ email: 'percussion@example.com', displayName: 'Other', passwordHash: 'unused' })
    await Project.create({ owner: other._id, title: 'Percussion', needs: ['Percussion'] }, { owner: other._id, title: 'Drums', needs: ['Drums'] })
    const res = await agent.get('/api/projects?need=Drums').expect(200)
    expect(res.body.data.map((p: {title: string}) => p.title)).toEqual(['Drums'])
  })

  it('combines a family filter with the matched feed', async () => {
    const agent = await signedIn({ ...alice, email: 'sax@example.com', skills: ['Saxophone'] })
    const other = await User.create({ email: 'band@example.com', displayName: 'Other', passwordHash: 'unused' })
    await Project.create(
      { owner: other._id, title: 'Sax and bass', needs: ['Saxophone', 'Bass'] },
      { owner: other._id, title: 'Clarinet only', needs: ['Clarinet'] },
      { owner: other._id, title: 'Bass only', needs: ['Bass'] },
    )
    const res = await agent.get('/api/projects?matched=true&need=Woodwinds').expect(200)
    expect(res.body.data.map((p: {title: string}) => p.title)).toEqual(['Sax and bass'])
  })

  it('filters to projects whose genre is Other', async () => {
    const agent = await signedIn()
    const owner = await User.findOne({ email: alice.email }).orFail()
    await Project.create({ owner: owner._id, title: 'Custom', needs: ['Bass'], genres: ['Rock', 'Other'], genreNote: 'Shoegaze' }, { owner: owner._id, title: 'Rock', needs: ['Bass'], genres: ['Rock'] })
    const res = await agent.get('/api/projects?genre=Other').expect(200)
    expect(res.body.data.map((p: {title: string}) => p.title)).toEqual(['Custom'])
    expect(res.body.data[0].genreNote).toBe('Shoegaze')
  })

  it('rejects invalid or repeated filters', async () => {
    const agent = await signedIn()
    for (const query of ['genre=Polka', 'mood=unknown', 'musicalKey=H', 'need=Triangle', 'bpm=120.5', 'bpm=401', 'genre=Rock&genre=Indie', 'need=Bass&need=Drums']) {
      await agent.get(`/api/projects?${query}`).expect(400)
    }
  })
})

describe('genre and mood lists', () => {
  async function insertLegacy(owner: Types.ObjectId, title: string, fields: Record<string, unknown>) {
    const now = new Date()
    const { insertedId } = await Project.collection.insertOne({ owner, title, needs: ['Bass'], status: 'open', currentVersion: 1, createdAt: now, updatedAt: now, ...fields })
    return String(insertedId)
  }
  const titles = (res: request.Response) => res.body.data.map((p: { title: string }) => p.title).sort()

  it('creates a project with several genres and moods', async () => {
    const agent = await signedIn()
    const res = await agent.post('/api/projects').send(await withStems(agent, { title: 'Field Song', needs: ['Bass'], genres: ['Folk', 'Ambient'], moods: ['Hopeful', 'Melancholy'] })).expect(201)
    expect(res.body.data).toMatchObject({ genres: ['Folk', 'Ambient'], moods: ['Hopeful', 'Melancholy'] })
  })

  it('stores any number of genres, each once', async () => {
    const agent = await signedIn()
    const many = GENRES.slice(0, 7)
    const res = await agent.post('/api/projects').send(await withStems(agent, { title: 'Everything', needs: ['Bass'], genres: [...many, 'Rock', 'Rock'] })).expect(201)
    expect(res.body.data.genres).toEqual([...new Set([...many, 'Rock'])])
    const once = await agent.post('/api/projects').send(await withStems(agent, { title: 'Twice', needs: ['Bass'], genres: ['Rock', 'Rock'] })).expect(201)
    expect(once.body.data.genres).toEqual(['Rock'])
  })

  it('finds a project under each of its genres', async () => {
    const agent = await signedIn()
    await agent.post('/api/projects').send(await withStems(agent, { title: 'Field Song', needs: ['Bass'], genres: ['Folk', 'Ambient'] })).expect(201)
    expect(titles(await agent.get('/api/projects?genre=Folk').expect(200))).toEqual(['Field Song'])
    expect(titles(await agent.get('/api/projects?genre=Ambient').expect(200))).toEqual(['Field Song'])
    expect(titles(await agent.get('/api/projects?genre=Rock').expect(200))).toEqual([])
  })

  it('finds a project saved with a single genre and mood, and shows them as lists', async () => {
    const agent = await signedIn()
    const owner = await User.findOne({ email: alice.email }).orFail()
    const id = await insertLegacy(owner._id, 'Old Song', { genre: 'Rock', mood: 'Epic' })
    await agent.post('/api/projects').send(await withStems(agent, { title: 'New Song', needs: ['Bass'], genres: ['Rock'], moods: ['Driving'] })).expect(201)
    expect(titles(await agent.get('/api/projects?genre=Rock').expect(200))).toEqual(['New Song', 'Old Song'])
    expect(titles(await agent.get('/api/projects?mood=Epic').expect(200))).toEqual(['Old Song'])
    expect(titles(await agent.get('/api/projects?mood=Driving').expect(200))).toEqual(['New Song'])
    expect((await agent.get(`/api/projects/${id}`).expect(200)).body.data).toMatchObject({ genres: ['Rock'], moods: ['Epic'] })
  })

  it('keeps the requested-skill filter alongside a genre on the matched feed', async () => {
    const agent = await signedIn()
    const other = await User.create({ email: 'lists@example.com', displayName: 'Other', passwordHash: 'unused' })
    await Project.create(
      { owner: other._id, title: 'Rock bass', needs: ['Bass'], genres: ['Rock'] },
      { owner: other._id, title: 'Rock vocals', needs: ['Vocals'], genres: ['Rock'] },
      { owner: other._id, title: 'Jazz bass', needs: ['Bass'], genres: ['Jazz'] },
    )
    await insertLegacy(other._id, 'Old rock bass', { genre: 'Rock' })
    const res = await agent.get('/api/projects?matched=true&genre=Rock&need=Bass').expect(200)
    expect(titles(res)).toEqual(['Old rock bass', 'Rock bass'])
  })

  it('replaces the genres on PATCH', async () => {
    const agent = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, validProject)).expect(201)).body.data.id
    const res = await agent.patch(`/api/projects/${id}`).send({ genres: ['Rock', 'Jazz'] }).expect(200)
    expect(res.body.data.genres).toEqual(['Rock', 'Jazz'])
  })

  it('clears the genres of a project saved with a single genre for good', async () => {
    const agent = await signedIn()
    const owner = await User.findOne({ email: alice.email }).orFail()
    const id = await insertLegacy(owner._id, 'Old Song', { genre: 'Rock', mood: 'Epic' })
    const res = await agent.patch(`/api/projects/${id}`).send({ genres: [] }).expect(200)
    expect(res.body.data).toMatchObject({ genres: [], moods: ['Epic'] })
    expect((await agent.get(`/api/projects/${id}`).expect(200)).body.data.genres).toEqual([])
    const stored = await Project.findById(id).lean()
    expect(stored).not.toHaveProperty('genre')
    expect(stored).toHaveProperty('mood', 'Epic')
  })

  it('moves a project saved with a single genre onto the list when its genres change', async () => {
    const agent = await signedIn()
    const owner = await User.findOne({ email: alice.email }).orFail()
    const id = await insertLegacy(owner._id, 'Old Song', { genre: 'Rock' })
    await agent.patch(`/api/projects/${id}`).send({ genres: ['Jazz'] }).expect(200)
    const stored = await Project.findById(id).lean()
    expect(stored).toMatchObject({ genres: ['Jazz'] })
    expect(stored).not.toHaveProperty('genre')
    expect(titles(await agent.get('/api/projects?genre=Rock').expect(200))).toEqual([])
  })
})

describe('PATCH /api/projects/:id', () => {
  it('edits owned metadata, clears optional tags and preserves versions', async () => {
    const agent = await signedIn()
    const created = await agent.post('/api/projects').send(await withStems(agent, validProject)).expect(201)
    const id = created.body.data.id as string
    const res = await agent.patch(`/api/projects/${id}`).send({ title: ' New title ', genres: null, bpm: null }).expect(200)
    expect(res.body.data).toMatchObject({ title: 'New title', genres: [], moods: ['Upbeat'], bpm: null, needs: ['Drums', 'Bass'], currentVersion: 1, ownerId: created.body.data.ownerId, description: validProject.description })
    expect((await Project.findById(id).lean())?.genres).toBeUndefined()
    expect(await Contribution.countDocuments({ project: id })).toBe(1)
  })

  it('requires authentication and ownership', async () => {
    const owner = await signedIn()
    const other = await signedIn(bob)
    const created = await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)
    const path = `/api/projects/${created.body.data.id}`
    await request(app).patch(path).send({ title: 'Changed' }).expect(401)
    await other.patch(path).send({ title: 'Changed' }).expect(403)
    await owner.patch('/api/projects/bad').send({ title: 'Changed' }).expect(400)
    await owner.patch('/api/projects/000000000000000000000000').send({ title: 'Changed' }).expect(404)
    expect((await owner.get(path).expect(200)).body.data.title).toBe('Indie Guitar Riff')
  })

  it('rejects invalid and noneditable fields', async () => {
    const agent = await signedIn()
    const created = await agent.post('/api/projects').send(await withStems(agent, validProject)).expect(201)
    const path = `/api/projects/${created.body.data.id}`
    for (const invalid of [{}, { title: ' ' }, { needs: [] }, { needs: ['Triangle'] }, { needs: ['Keys'] }, { needNotes: {} }, { title: 'Ok', needs: ['Keys'] }, { status: 'archived' }, { genre: 'Rock' }, { genres: ['Polka'] }, { genres: 'Rock' }, { bpm: 0 }, { description: 123 }, { owner: '000000000000000000000000' }, { currentVersion: 99 }]) {
      await agent.patch(path).send(invalid).expect(400)
    }
    expect((await agent.get(path).expect(200)).body.data).toMatchObject({ currentVersion: 1, title: 'Indie Guitar Riff', needs: ['Drums', 'Bass'] })
  })

  it('closes and reopens projects, controlling browse and contribution access', async () => {
    const owner = await signedIn()
    const other = await signedIn(bob)
    const created = await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)
    const path = `/api/projects/${created.body.data.id}`
    await owner.patch(path).send({ status: 'closed' }).expect(200)
    expect((await other.get('/api/projects').expect(200)).body.data).toEqual([])
    expect((await owner.get('/api/projects?mine=true').expect(200)).body.data[0].status).toBe('closed')
    await other.post(`${path}/contributions`).send(await withStems(other, { note: 'New mix' }, `${path}/contributions`)).expect(409)
    await owner.patch(path).send({ status: 'open' }).expect(200)
    await other.post(`${path}/contributions`).send(await withStems(other, { note: 'New mix' }, `${path}/contributions`)).expect(201)
    expect((await other.get('/api/projects').expect(200)).body.data[0].currentVersion).toBe(2)
  })
})


describe('branching history and version approvals', () => {
  it('branches from older versions, records added skills and uses the latest version if no parent is specified', async () => {
    const owner = await signedIn()
    const contributor = await signedIn(bob)
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    const first = await contributor.post(path).send(await withStems(contributor, { note: 'Drums', baseVersion: 1, skillsAdded: ['Drums', 'Drums'], needs: ['Bass'] }, path)).expect(201)
    expect(first.body.data).toMatchObject({ version: 2, parentVersion: 1, skillsAdded: ['Drums'], approved: false })
    const second = await owner.post(path).send(await withStems(owner, { note: 'Alternative guitar', baseVersion: 1, skillsAdded: ['Guitar'], approved: true, parentVersion: 99 }, path)).expect(201)
    expect(second.body.data).toMatchObject({ version: 3, parentVersion: 1, skillsAdded: ['Guitar'], approved: false })
    const third = await contributor.post(path).send(await withStems(contributor, { note: 'Alternate drums', baseVersion: 2 }, path)).expect(201)
    expect(third.body.data).toMatchObject({ version: 4, parentVersion: 2, skillsAdded: TEST_STEM_LABELS, approved: false })
    await contributor.post(path).send(await withStems(contributor, { note: 'Latest mix', skillsAdded: [] }, path)).expect(201)
    expect((await owner.get(path).expect(200)).body.data).toMatchObject([
      { version: 5, parentVersion: 4 }, { version: 4, parentVersion: 2 },
      { version: 3, parentVersion: 1 }, { version: 2, parentVersion: 1 }, { version: 1, parentVersion: null },
    ])
    expect((await owner.get(`/api/projects/${id}`).expect(200)).body.data).toMatchObject({ currentVersion: 5, needs: ['Bass', 'Drums'] })
  })

  it('rejects malformed or nonexistent parents and invalid skills without claiming audio', async () => {
    const owner = await signedIn()
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    const recording = await recordingFor(alice.email)
    await owner.post(path).send(await withStems(owner, { recordingId: recording.id, baseVersion: 1.5 }, path)).expect(400)
    await owner.post(path).send(await withStems(owner, { recordingId: recording.id, baseVersion: 2 }, path)).expect(404)
    await owner.post(path).send(await withStems(owner, { recordingId: recording.id, skillsAdded: 'Drums' }, path)).expect(400)
    await owner.post(path).send(await withStems(owner, { recordingId: recording.id, skillsAdded: ['Triangle'] }, path)).expect(400)
    expect((await Recording.findById(recording.id))?.project).toBeUndefined()
    expect(await Contribution.countDocuments({ project: id })).toBe(1)
  })

  it('persists multiple independent approvals, and repeated approve/unapprove calls are idempotent', async () => {
    const owner = await signedIn()
    const contributor = await signedIn(bob)
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    await contributor.post(path).send(await withStems(contributor, { note: 'Version 2', baseVersion: 1 }, path)).expect(201)
    await contributor.post(path).send(await withStems(contributor, { note: 'Version 3', baseVersion: 1 }, path)).expect(201)
    const approval = (version: number) => `${path}/${version}/approval`
    expect((await owner.put(approval(2)).expect(204)).text).toBe('')
    await owner.put(approval(2)).expect(204)
    await owner.put(approval(3)).expect(204)
    expect((await contributor.get(path).expect(200)).body.data).toMatchObject([
      { version: 3, approved: true }, { version: 2, approved: true }, { version: 1, approved: false },
    ])
    await owner.delete(approval(2)).expect(204)
    await owner.delete(approval(2)).expect(204)
    expect((await contributor.get(path).expect(200)).body.data).toMatchObject([
      { version: 3, approved: true }, { version: 2, approved: false }, { version: 1, approved: false },
    ])
    expect((await owner.get(`/api/projects/${id}`).expect(200)).body.data.currentVersion).toBe(3)
  })

  it('enforces owner authorization and rejects invalid or unpublished versions', async () => {
    const owner = await signedIn()
    const contributor = await signedIn(bob)
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    const approval = `${path}/1/approval`
    await request(app).put(approval).expect(401)
    await request(app).delete(approval).expect(401)
    await contributor.put(approval).expect(403)
    await contributor.delete(approval).expect(403)
    await owner.put(approval).set('Origin', 'https://untrusted.example').expect(403)
    await owner.put(`${path}/0/approval`).expect(400)
    await owner.delete(`${path}/1.5/approval`).expect(400)
    await owner.put(`${path}/9007199254740992/approval`).expect(400)
    await owner.put(`${path}/2/approval`).expect(404)
    await owner.delete('/api/projects/000000000000000000000000/contributions/1/approval').expect(404)
    expect((await owner.get(path).expect(200)).body.data).toMatchObject([{ version: 1, approved: false }])
    // Owners may also approve the original and approve versions of a closed project.
    await owner.patch(`/api/projects/${id}`).send({ status: 'closed' }).expect(200)
    await owner.put(approval).expect(204)
    expect((await contributor.get(path).expect(200)).body.data).toMatchObject([{ version: 1, approved: true }])
  })
})

describe('GET /api/contributions?mine=true', () => {
  it('lists my published versions on other people\'s projects, newest first, with project title and owner', async () => {
    const owner = await signedIn()
    const me = await signedIn(bob)
    const other = await signedIn({ ...bob, email: 'carol@example.com', displayName: 'Carol' })
    const first = (await owner.post('/api/projects').send(await withStems(owner, { ...validProject, title: 'First song' })).expect(201)).body.data.id as string
    const second = (await owner.post('/api/projects').send(await withStems(owner, { ...validProject, title: 'Second song' })).expect(201)).body.data.id as string
    await me.post(`/api/projects/${first}/contributions`).send(await withStems(me, { note: 'Drums' }, `/api/projects/${first}/contributions`)).expect(201)
    await other.post(`/api/projects/${first}/contributions`).send(await withStems(other, { note: 'Not mine' }, `/api/projects/${first}/contributions`)).expect(201)
    await me.post(`/api/projects/${second}/contributions`).send(await withStems(me, { note: 'Bass' }, `/api/projects/${second}/contributions`)).expect(201)
    await Contribution.collection.updateOne(
      { project: new Types.ObjectId(first), contributor: (await User.findOne({ email: bob.email }))!._id },
      { $set: { createdAt: new Date(Date.now() - 60_000) } },
    )

    const res = await me.get('/api/contributions?mine=true').expect(200)
    expect(res.body.data).toHaveLength(2)
    expect(res.body.data[0]).toMatchObject({
      projectId: second, version: 2, note: 'Bass', projectTitle: 'Second song', projectOwnerDisplayName: 'Alice',
    })
    expect(res.body.data[1]).toMatchObject({ projectId: first, version: 2, note: 'Drums', projectTitle: 'First song' })
    expect(res.body.data[0]).not.toHaveProperty('needs')
  })

  it('leaves out my own projects, version 1, and versions not yet published', async () => {
    const owner = await signedIn()
    const me = await signedIn(bob)
    const own = (await me.post('/api/projects').send(await withStems(me, validProject)).expect(201)).body.data.id as string
    await me.post(`/api/projects/${own}/contributions`).send(await withStems(me, { note: 'My own follow-up' }, `/api/projects/${own}/contributions`)).expect(201)
    const theirs = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    await me.post(`/api/projects/${theirs}/contributions`).send(await withStems(me, { note: 'Hidden for now' }, `/api/projects/${theirs}/contributions`)).expect(201)
    await Project.updateOne({ _id: theirs }, { $set: { currentVersion: 1 } })

    const res = await me.get('/api/contributions?mine=true').expect(200)
    expect(res.body.data).toEqual([])
  })

  it('needs mine=true and a session', async () => {
    const me = await signedIn(bob)
    expect((await me.get('/api/contributions').expect(400)).body.message).toMatch(/mine/)
    expect((await me.get('/api/contributions?mine=false').expect(400)).body.message).toMatch(/mine/)
    expect((await me.get('/api/contributions?mine=maybe').expect(400)).body.message).toMatch(/mine/)
    await request(app).get('/api/contributions?mine=true').expect(401)
  })
})

describe('deleting your own version', () => {
  const carol = { ...alice, email: 'carol@example.com', displayName: 'Carol', skills: ['Keys'] }

  /** Alice's project, with Bob's v2 built on v1; returns everyone's agents and the paths. */
  async function withVersion(extra: object = {}) {
    const owner = await signedIn()
    const author = await signedIn(bob)
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    await author.post(path).send(await withStems(author, { note: 'Drums', baseVersion: 1, ...extra }, path)).expect(201)
    return { owner, author, id, path }
  }

  const versionsOf = async (id: string) =>
    (await Contribution.find({ project: id }, { version: 1 }).sort({ version: 1 }).lean()).map((v) => v.version)

  it('lets the author delete a version nothing is built on, and never reuses its number', async () => {
    const { author, id, path } = await withVersion()
    expect((await author.delete(`${path}/2`).expect(204)).text).toBe('')
    expect(await versionsOf(id)).toEqual([1])
    expect((await author.get(`/api/projects/${id}`).expect(200)).body.data.currentVersion).toBe(2)
    const next = await author.post(path).send(await withStems(author, { note: 'Again', baseVersion: 1 }, path)).expect(201)
    expect(next.body.data.version).toBe(3)
  })

  it('refuses anyone but the author, refuses the original, and rejects invalid or unpublished versions', async () => {
    const { owner, author, id, path } = await withVersion()
    await request(app).delete(`${path}/2`).expect(401)
    expect((await owner.delete(`${path}/2`).expect(403)).body.message).toMatch(/author/)
    await owner.delete(`${path}/1`).expect(409)
    await author.delete(`${path}/1`).expect(409)
    await author.delete(`${path}/2`).set('Origin', 'https://untrusted.example').expect(403)
    await author.delete(`${path}/0`).expect(400)
    await author.delete(`${path}/9`).expect(404)
    await author.delete('/api/projects/000000000000000000000000/contributions/2').expect(404)
    // A version saved but not yet published is not there to delete.
    await Project.updateOne({ _id: id }, { $set: { currentVersion: 1 } })
    await author.delete(`${path}/2`).expect(404)
    expect(await versionsOf(id)).toEqual([1, 2])
  })

  it('refuses while another version is built on it, including an older one that names no parent', async () => {
    const { author, id, path } = await withVersion()
    const other = await signedIn(carol)
    await other.post(path).send(await withStems(other, { note: 'Keys', baseVersion: 2 }, path)).expect(201)
    expect((await author.delete(`${path}/2`).expect(409)).body.message).toBe(BUILT_ON_VERSION)
    expect((await Contribution.findOne({ project: id, version: 2 }).lean())?.removing).toBeUndefined()

    // Versions saved before parents were stored count as built on the one below.
    const v3 = await Contribution.findOne({ project: id, version: 3 }).lean()
    await Contribution.collection.insertOne({ project: v3!.project, contributor: v3!.contributor, version: 4, skillsAdded: [], createdAt: new Date(), updatedAt: new Date() })
    await Project.updateOne({ _id: id }, { $set: { currentVersion: 4 } })
    expect((await other.delete(`${path}/3`).expect(409)).body.message).toBe(BUILT_ON_VERSION)
    expect(await versionsOf(id)).toEqual([1, 2, 3, 4])
  })

  it('refuses while a version built on it is still being sent', async () => {
    const { author, id, path } = await withVersion()
    const v2 = await Contribution.findOne({ project: id, version: 2 }).lean()
    // Saved, but the project has not moved on to it yet.
    await Contribution.collection.insertOne({ project: v2!.project, contributor: v2!.contributor, version: 3, parentVersion: 2, skillsAdded: [], createdAt: new Date(), updatedAt: new Date() })
    expect((await author.delete(`${path}/2`).expect(409)).body.message).toBe(BUILT_ON_VERSION)
  })

  it('deletes an approved version of a closed project', async () => {
    const { owner, author, id, path } = await withVersion()
    await owner.put(`${path}/2/approval`).expect(204)
    await owner.patch(`/api/projects/${id}`).send({ status: 'closed' }).expect(200)
    await author.delete(`${path}/2`).expect(204)
    expect(await versionsOf(id)).toEqual([1])
  })

  it('drops what only the deleted version needed from the project, the feed and My projects', async () => {
    const { author, id, path } = await withVersion({ needs: ['Keys'] })
    const keys = await signedIn(carol)
    expect((await keys.get('/api/projects?matched=true').expect(200)).body.data[0].matchedVersions).toEqual([2])
    expect((await author.get('/api/contributions?mine=true').expect(200)).body.data).toHaveLength(1)

    await author.delete(`${path}/2`).expect(204)
    expect((await author.get(`/api/projects/${id}`).expect(200)).body.data.needs.sort()).toEqual(['Bass', 'Drums'])
    expect((await keys.get('/api/projects?matched=true').expect(200)).body.data).toEqual([])
    expect((await author.get('/api/contributions?mine=true').expect(200)).body.data).toEqual([])
  })

  it('refuses when a version lands on it between marking it and checking for one', async () => {
    const { author, id, path } = await withVersion()
    const v2 = await Contribution.findOne({ project: id, version: 2 }).lean()
    const original = Contribution.exists.bind(Contribution)
    let markedFirst: boolean | undefined
    vi.spyOn(Contribution, 'exists').mockImplementationOnce((async (...args: Parameters<typeof original>) => {
      // The mark must already be there, or a send saved now would be missed by both sides.
      markedFirst = (await Contribution.collection.findOne({ _id: v2!._id }))?.removing === true
      await Contribution.collection.insertOne({ project: v2!.project, contributor: v2!.contributor, version: 3, parentVersion: 2, skillsAdded: [], createdAt: new Date(), updatedAt: new Date() })
      return original(...args)
    }) as unknown as typeof Contribution.exists)

    expect((await author.delete(`${path}/2`).expect(409)).body.message).toBe(BUILT_ON_VERSION)
    expect(markedFirst).toBe(true)
    const kept = await Contribution.findOne({ project: id, version: 2 }).lean()
    expect(kept?.removing).toBeUndefined()
    expect(String((await Recording.findById(kept!.stems!.at(-1)!.recording).lean())?.project)).toBe(id)
  })

  it('clears its mark when the check for later versions fails, so sends on it still work', async () => {
    const { author, id, path } = await withVersion()
    vi.spyOn(Contribution, 'exists').mockRejectedValueOnce(new Error('database unavailable'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await author.delete(`${path}/2`).expect(500)
    expect((await Contribution.findOne({ project: id, version: 2 }).lean())?.removing).toBeUndefined()
    await author.post(path).send(await withStems(author, { note: 'On top', baseVersion: 2 }, path)).expect(201)
  })

  it('refuses a send built on a deleted version, and lets go of its recording', async () => {
    const { author, id, path } = await withVersion()
    await author.delete(`${path}/2`).expect(204)
    const other = await signedIn(carol)
    const mix = await withStems(other, { note: 'Late', baseVersion: 2 }, path)
    expect((await other.post(path).send(mix).expect(409)).body.message).toBe(BASE_VERSION_DELETED)
    expect((await Recording.findById(mix.recordingId).lean())?.project).toBeUndefined()
    // A version that never existed is still just not found.
    await other.post(path).send(await withStems(other, { baseVersion: 3 }, path)).expect(404)
    expect(await versionsOf(id)).toEqual([1])
  })

  it('refuses a send built on a version being deleted', async () => {
    const { id, path } = await withVersion()
    await Contribution.updateOne({ project: id, version: 2 }, { $set: { removing: true } })
    const other = await signedIn(carol)
    expect((await other.post(path).send(await withStems(other, { baseVersion: 2 }, path)).expect(409)).body.message).toBe(BASE_VERSION_DELETED)
  })

  it('rolls back a send whose base starts being deleted after the send is saved', async () => {
    const { id, path } = await withVersion()
    const other = await signedIn(carol)
    const mix = await withStems(other, { note: 'Racing', baseVersion: 2 }, path)
    const save = Contribution.prototype.save
    vi.spyOn(Contribution.prototype, 'save').mockImplementationOnce(async function (this: InstanceType<typeof Contribution>, ...args: unknown[]) {
      const saved = await (save as (...a: unknown[]) => Promise<unknown>).apply(this, args)
      await Contribution.collection.updateOne({ project: new Types.ObjectId(id), version: 2 }, { $set: { removing: true } })
      return saved
    } as typeof save)

    expect((await other.post(path).send(mix).expect(409)).body.message).toBe(BASE_VERSION_DELETED)
    expect(await versionsOf(id)).toEqual([1, 2])
    expect((await Project.findById(id).lean())?.currentVersion).toBe(2)
    expect((await Recording.findById(mix.recordingId).lean())?.project).toBeUndefined()
  })
})

describe('deleting a project', () => {
  /** Alice's project with Bob's v2 on v1; returns both agents, the id, and every recording in it. */
  async function projectWithVersion() {
    const owner = await signedIn()
    const author = await signedIn(bob)
    const id = (await owner.post('/api/projects').send(await withStems(owner, validProject)).expect(201)).body.data.id as string
    const path = `/api/projects/${id}/contributions`
    await author.post(path).send(await withStems(author, { note: 'Drums', baseVersion: 1 }, path)).expect(201)
    const recordings = (await Contribution.find({ project: id }).lean()).map((v) => v.stems!.at(-1)!.recording)
    return { owner, author, id, path, recordings }
  }

  it('lets the owner delete the project with every version, and lets go of all their files', async () => {
    const { owner, author, id, recordings } = await projectWithVersion()
    expect((await owner.delete(`/api/projects/${id}`).expect(204)).text).toBe('')
    expect(await Project.exists({ _id: id })).toBeNull()
    expect(await Contribution.countDocuments({ project: id })).toBe(0)
    const files = await Recording.find({ _id: { $in: recordings } }).lean()
    expect(files).toHaveLength(2)
    expect(files.every((rec) => rec.status === 'deleting' && rec.project === undefined && rec.sweepAt!.getTime() <= Date.now())).toBe(true)

    await owner.get(`/api/projects/${id}`).expect(404)
    expect((await owner.get('/api/projects?mine=true').expect(200)).body.data).toEqual([])
    expect((await author.get('/api/projects').expect(200)).body.data).toEqual([])
    expect((await author.get('/api/contributions?mine=true').expect(200)).body.data).toEqual([])
  })

  it('deletes a closed project too', async () => {
    const { owner, id } = await projectWithVersion()
    await owner.patch(`/api/projects/${id}`).send({ status: 'closed' }).expect(200)
    await owner.delete(`/api/projects/${id}`).expect(204)
    expect(await Project.exists({ _id: id })).toBeNull()
  })

  it('refuses anyone but the owner, and rejects invalid or missing projects', async () => {
    const { owner, author, id } = await projectWithVersion()
    await request(app).delete(`/api/projects/${id}`).expect(401)
    expect((await author.delete(`/api/projects/${id}`).expect(403)).body.message).toMatch(/owner/)
    await owner.delete(`/api/projects/${id}`).set('Origin', 'https://untrusted.example').expect(403)
    await owner.delete('/api/projects/bad').expect(400)
    await owner.delete('/api/projects/000000000000000000000000').expect(404)
    expect((await Project.findById(id).lean())?.status).toBe('open')
    expect(await Contribution.countDocuments({ project: id })).toBe(2)
  })

  it('rolls back a send the delete overtakes, so nothing is left behind', async () => {
    const { owner, id, path } = await projectWithVersion()
    const other = await signedIn({ ...alice, email: 'carol@example.com', displayName: 'Carol' })
    const mix = await withStems(other, { note: 'Racing', baseVersion: 2 }, path)
    const save = Contribution.prototype.save
    vi.spyOn(Contribution.prototype, 'save').mockImplementationOnce(async function (this: InstanceType<typeof Contribution>, ...args: unknown[]) {
      const saved = await (save as (...a: unknown[]) => Promise<unknown>).apply(this, args)
      // The whole delete runs after the send is saved and before the project moves on to it.
      await owner.delete(`/api/projects/${id}`).expect(204)
      return saved
    } as typeof save)

    await other.post(path).send(mix).expect(409)
    expect(await Project.exists({ _id: id })).toBeNull()
    expect(await Contribution.countDocuments({ project: id })).toBe(0)
    // The send never published, so its recording goes back to the sender rather than being deleted.
    const rec = await Recording.findById(mix.recordingId).lean()
    expect(rec?.project).toBeUndefined()
    expect(rec?.status).toBe('ready')
  })

  it('refuses a send that arrives after the delete has listed the versions, so its file is never stranded', async () => {
    const { owner, id, path } = await projectWithVersion()
    const other = await signedIn({ ...alice, email: 'carol@example.com', displayName: 'Carol' })
    const mix = await withStems(other, { note: 'Late', baseVersion: 2 }, path)
    const original = Recording.updateMany.bind(Recording)
    let late: number | undefined
    vi.spyOn(Recording, 'updateMany').mockImplementationOnce(((...args: Parameters<typeof original>) => {
      // Runs right after the delete has read the versions, before it lets go of their files.
      return other.post(path).send(mix).then((res) => {
        late = res.status
        return original(...args)
      })
    }) as unknown as typeof Recording.updateMany)

    await owner.delete(`/api/projects/${id}`).expect(204)
    expect(late).toBe(409)
    expect(await Contribution.countDocuments({ project: id })).toBe(0)
    // Still the sender's own unused recording, not claimed by a project that is gone.
    const rec = await Recording.findById(mix.recordingId).lean()
    expect(rec?.project).toBeUndefined()
    expect(rec?.status).toBe('ready')
  })

  it('leaves the project closed when it fails part way, and deleting again finishes it', async () => {
    const { owner, author, id, path } = await projectWithVersion()
    vi.spyOn(Contribution, 'deleteMany').mockRejectedValueOnce(new Error('database unavailable'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await owner.delete(`/api/projects/${id}`).expect(500)
    expect((await Project.findById(id).lean())?.status).toBe('closed')
    // Closed, so nothing new lands on it in the meantime.
    expect((await author.post(path).send(await withStems(author, { baseVersion: 1 }, path)).expect(409)).body.message).toMatch(/closed/)

    await owner.delete(`/api/projects/${id}`).expect(204)
    expect(await Project.exists({ _id: id })).toBeNull()
    expect(await Contribution.countDocuments({ project: id })).toBe(0)
  })
})
