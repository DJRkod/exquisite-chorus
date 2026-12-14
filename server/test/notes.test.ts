// Typed descriptions on Other entries, genres and moods: what is saved, what
// is rejected, and that a description never changes who matches.
import session from 'express-session'
import { Types } from 'mongoose'
import request from 'supertest'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { signUpConfirmed } from './accounts.js'
import { withStems } from './fixtures.js'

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
})

let signups = 0
async function signedIn(body: Record<string, unknown> = {}) {
  signups += 1
  const agent = request.agent(app)
  const res = await signUpConfirmed(agent, { email: `user${signups}@example.com`, password: 'correct horse', displayName: `User ${signups}`, skills: ['Bass'], ...body })
  return { agent, res }
}

const cello = { skills: ['Other Strings'], skillNotes: { 'Other Strings': [' cello '] } }

describe('skill descriptions', () => {
  it('saves a trimmed description at sign-up and returns it from /me', async () => {
    const { agent, res } = await signedIn(cello)
    expect(res.status).toBe(200)
    expect(res.body.data.skillNotes).toEqual({ 'Other Strings': ['cello'] })
    expect((await agent.get('/api/auth/me')).body.data.skillNotes).toEqual({ 'Other Strings': ['cello'] })
  })

  it('stores nothing for an Other entry left undescribed', async () => {
    const { res } = await signedIn({ skills: ['Other Brass'], skillNotes: { 'Other Brass': ['   '] } })
    expect(res.body.data.skillNotes).toEqual({})
  })

  it('rejects a description over 40 characters, saving nothing', async () => {
    const { res } = await signedIn({ skills: ['Other Strings'], skillNotes: { 'Other Strings': ['x'.repeat(41)] } })
    expect(res.status).toBe(400)
    expect(await User.countDocuments({ email: `user${signups}@example.com` })).toBe(0)
  })

  it('rejects a description on a non-Other skill or on an entry not chosen', async () => {
    expect((await signedIn({ skills: ['Violin'], skillNotes: { Violin: 'baroque' } })).res.status).toBe(400)
    expect((await signedIn({ skills: ['Bass'], skillNotes: { 'Other Strings': ['cello'] } })).res.status).toBe(400)
    expect((await signedIn({ skills: ['Other Strings'], skillNotes: ['cello'] })).res.status).toBe(400)
  })

  it('keeps several descriptions per entry in the order they were typed', async () => {
    const guitars = { 'Other Guitar': ['7 string', '8 string', 'lap steel'] }
    const { agent, res } = await signedIn({ skills: ['Other Guitar'], skillNotes: guitars })
    expect(res.body.data.skillNotes).toEqual(guitars)
    expect((await agent.get('/api/auth/me')).body.data.skillNotes).toEqual(guitars)
  })

  it('refuses a single description per entry, the shape sent before entries held several', async () => {
    const { res } = await signedIn({ skills: ['Other Strings'], skillNotes: { 'Other Strings': 'cello' } })
    expect(res.status).toBe(400)
    expect(await User.countDocuments({ email: `user${signups}@example.com` })).toBe(0)
    const { agent } = await signedIn(cello)
    await agent.patch('/api/auth/me').send({ skills: ['Other Strings'], skillNotes: { 'Other Strings': 'viola' } }).expect(400)
    expect((await agent.get('/api/auth/me')).body.data.skillNotes).toEqual({ 'Other Strings': ['cello'] })
  })

  it('stores a repeated description once and drops blank ones', async () => {
    const { res } = await signedIn({
      skills: ['Other Strings', 'Other Brass'],
      skillNotes: { 'Other Strings': ['viola', ' Viola ', '', 'contrabass'], 'Other Brass': [' ', ''] },
    })
    expect(res.body.data.skillNotes).toEqual({ 'Other Strings': ['viola', 'contrabass'] })
  })

  it('accepts five descriptions per entry and refuses a sixth, saving nothing', async () => {
    const five = ['a', 'b', 'c', 'd', 'e']
    expect((await signedIn({ skills: ['Other Keys'], skillNotes: { 'Other Keys': five } })).res.body.data.skillNotes).toEqual({ 'Other Keys': five })
    const { agent } = await signedIn(cello)
    await agent.patch('/api/auth/me').send({ skills: ['Other Strings'], skillNotes: { 'Other Strings': [...five, 'f'] } }).expect(400)
    expect((await agent.get('/api/auth/me')).body.data.skillNotes).toEqual({ 'Other Strings': ['cello'] })
  })

  it('drops a description when its entry is unticked, and replaces the set when one is sent', async () => {
    const { agent } = await signedIn({ skills: ['Other Strings', 'Other voice'], skillNotes: { 'Other Strings': ['cello'], 'Other voice': ['beatbox'] } })
    const kept = await agent.patch('/api/auth/me').send({ skills: ['Other voice'] }).expect(200)
    expect(kept.body.data.skillNotes).toEqual({ 'Other voice': ['beatbox'] })
    const cleared = await agent.patch('/api/auth/me').send({ skills: ['Other voice'], skillNotes: {} }).expect(200)
    expect(cleared.body.data.skillNotes).toEqual({})
  })

  it('replaces descriptions with a sent set, and validates it like sign-up does', async () => {
    const { agent } = await signedIn(cello)
    const replaced = await agent.patch('/api/auth/me').send({ skills: ['Other Strings'], skillNotes: { 'Other Strings': ['viola'] } }).expect(200)
    expect(replaced.body.data.skillNotes).toEqual({ 'Other Strings': ['viola'] })
    await agent.patch('/api/auth/me').send({ skills: ['Other Strings'], skillNotes: { 'Other Strings': ['x'.repeat(41)] } }).expect(400)
    await agent.patch('/api/auth/me').send({ skills: ['Other Strings'], skillNotes: { 'Other voice': ['beatbox'] } }).expect(400)
    expect((await agent.get('/api/auth/me')).body.data.skillNotes).toEqual({ 'Other Strings': ['viola'] })
  })

  it('returns descriptions to friends and musician search', async () => {
    const { agent } = await signedIn()
    const { res } = await signedIn({ displayName: 'Cellist', ...cello })
    const found = await agent.get('/api/users?search=Cellist').expect(200)
    expect(found.body.data).toEqual([{ id: res.body.data.id, displayName: 'Cellist', skills: ['Other Strings'], skillNotes: { 'Other Strings': ['cello'] } }])
    await agent.post(`/api/friends/${res.body.data.id}`).expect(200)
    const friends = await agent.get('/api/friends').expect(200)
    expect(friends.body.data[0].skillNotes).toEqual({ 'Other Strings': ['cello'] })
  })
})

const shoegaze = {
  title: 'Wall of Sound',
  needs: ['Other Woodwinds', 'Bass'],
  needNotes: { 'Other Woodwinds': ['oboe'] },
  genres: ['Other'],
  genreNote: 'Shoegaze',
  moods: ['Other'],
  moodNote: 'Hazy',
}

describe('project descriptions', () => {
  it('saves need, genre and mood descriptions and returns them in detail and list', async () => {
    const { agent } = await signedIn()
    const created = await agent.post('/api/projects').send(await withStems(agent, shoegaze)).expect(201)
    expect(created.body.data).toMatchObject({ needNotes: { 'Other Woodwinds': ['oboe'] }, genres: ['Other'], genreNote: 'Shoegaze', moods: ['Other'], moodNote: 'Hazy' })
    const detail = await agent.get(`/api/projects/${created.body.data.id}`).expect(200)
    expect(detail.body.data).toMatchObject({ needNotes: { 'Other Woodwinds': ['oboe'] }, genreNote: 'Shoegaze' })
    const list = await agent.get('/api/projects?mine=true').expect(200)
    expect(list.body.data[0]).toMatchObject({ needNotes: { 'Other Woodwinds': ['oboe'] }, genreNote: 'Shoegaze', moodNote: 'Hazy' })
  })

  it('rejects a genre or mood description without the Other choice', async () => {
    const { agent } = await signedIn()
    await agent.post('/api/projects').send(await withStems(agent, { ...shoegaze, genres: ['Rock'] })).expect(400)
    await agent.post('/api/projects').send(await withStems(agent, { ...shoegaze, moods: undefined })).expect(400)
    await agent.post('/api/projects').send(await withStems(agent, { ...shoegaze, moods: [] })).expect(400)
    await agent.post('/api/projects').send(await withStems(agent, { ...shoegaze, genreNote: 'x'.repeat(41) })).expect(400)
  })

  it('accepts a genre description alongside Other and other genres', async () => {
    const { agent } = await signedIn()
    const created = await agent.post('/api/projects').send(await withStems(agent, { ...shoegaze, genres: ['Rock', 'Other'] })).expect(201)
    expect(created.body.data).toMatchObject({ genres: ['Rock', 'Other'], genreNote: 'Shoegaze' })
  })

  it('clears a genre description when Other leaves the genres, and judges a lone description against the stored genres', async () => {
    const { agent } = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, shoegaze)).expect(201)).body.data.id
    const kept = await agent.patch(`/api/projects/${id}`).send({ genres: ['Rock', 'Other'] }).expect(200)
    expect(kept.body.data).toMatchObject({ genres: ['Rock', 'Other'], genreNote: 'Shoegaze' })
    const changed = await agent.patch(`/api/projects/${id}`).send({ genres: ['Rock'] }).expect(200)
    expect(changed.body.data).toMatchObject({ genres: ['Rock'], genreNote: null })
    await agent.patch(`/api/projects/${id}`).send({ genreNote: 'Shoegaze' }).expect(400)
  })

  it('accepts a lone genre description on a project saved with a single Other genre', async () => {
    const { agent, res: signup } = await signedIn()
    const now = new Date()
    const { insertedId } = await Project.collection.insertOne({
      owner: new Types.ObjectId(String(signup.body.data.id)), title: 'Old Other', needs: ['Bass'], genre: 'Other', status: 'open', currentVersion: 1, createdAt: now, updatedAt: now,
    })
    const res = await agent.patch(`/api/projects/${insertedId}`).send({ genreNote: 'Shoegaze' }).expect(200)
    expect(res.body.data).toMatchObject({ genres: ['Other'], genreNote: 'Shoegaze' })
  })

  it('replaces, clears and validates need descriptions on a version needs edit, keeping those of kept needs', async () => {
    const { agent } = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, shoegaze)).expect(201)).body.data.id
    const path = `/api/projects/${id}/contributions/1/needs`
    const kept = await agent.put(path).send({ needs: ['Other Woodwinds', 'Drums'] }).expect(200)
    expect(kept.body.data.needNotes).toEqual({ 'Other Woodwinds': ['oboe'] })
    const replaced = await agent.put(path).send({ needs: ['Other Woodwinds'], needNotes: { 'Other Woodwinds': ['bassoon'] } }).expect(200)
    expect(replaced.body.data.needNotes).toEqual({ 'Other Woodwinds': ['bassoon'] })
    expect((await agent.get(`/api/projects/${id}`).expect(200)).body.data.needNotes).toEqual({ 'Other Woodwinds': ['bassoon'] })
    await agent.put(path).send({ needs: ['Other Woodwinds'], needNotes: { 'Other Strings': ['cello'] } }).expect(400)
    const cleared = await agent.put(path).send({ needs: ['Other Woodwinds'], needNotes: {} }).expect(200)
    expect(cleared.body.data.needNotes).toEqual({})
    expect((await agent.get(`/api/projects/${id}`).expect(200)).body.data.needNotes).toEqual({})
  })

  it('sets, clears and checks a mood description the same way as a genre one', async () => {
    const { agent } = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, { title: 'Mood', needs: ['Bass'] })).expect(201)).body.data.id
    const set = await agent.patch(`/api/projects/${id}`).send({ moods: ['Other'], moodNote: 'Hazy' }).expect(200)
    expect(set.body.data).toMatchObject({ moods: ['Other'], moodNote: 'Hazy' })
    const blank = await agent.patch(`/api/projects/${id}`).send({ moodNote: '' }).expect(200)
    expect(blank.body.data.moodNote).toBeNull()
    await agent.patch(`/api/projects/${id}`).send({ moodNote: 'Hazy' }).expect(200)
    const cleared = await agent.patch(`/api/projects/${id}`).send({ moods: null }).expect(200)
    expect(cleared.body.data).toMatchObject({ moods: [], moodNote: null })
  })

  it('leaves needs and their descriptions alone when a contribution sends needs', async () => {
    const { agent } = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, shoegaze)).expect(201)).body.data.id
    const { agent: player } = await signedIn()
    const v2 = await player.post(`/api/projects/${id}/contributions`).send(await withStems(player, { note: 'Bass line', needs: ['Other Woodwinds'] }, `/api/projects/${id}/contributions`)).expect(201)
    expect(v2.body.data).toMatchObject({ needs: ['Other Woodwinds'], needNotes: { 'Other Woodwinds': ['oboe'] } })
    expect((await agent.get(`/api/projects/${id}`).expect(200)).body.data.needNotes).toEqual({ 'Other Woodwinds': ['oboe'] })
  })

  it('drops a need description when the need goes, through a needs edit or a new version', async () => {
    const { agent } = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, shoegaze)).expect(201)).body.data.id
    const edited = await agent.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Bass'] }).expect(200)
    expect(edited.body.data.needNotes).toEqual({})
    expect((await Project.findById(id).lean())!.needNotes).toBeFalsy()

    const other = (await agent.post('/api/projects').send(await withStems(agent, shoegaze)).expect(201)).body.data.id
    const { agent: player } = await signedIn()
    const v2 = await player.post(`/api/projects/${other}/contributions`).send(await withStems(player, { note: 'Bass line', needs: ['Drums'] }, `/api/projects/${other}/contributions`)).expect(201)
    expect(v2.body.data.needNotes).toEqual({})
    expect((await Contribution.findOne({ project: other, version: 2 }).lean())!.needNotes).toBeFalsy()
  })

  it('reads a project saved with a single-string need description as a one-item list, and stores lists on a needs edit', async () => {
    const { agent } = await signedIn()
    const id = (await agent.post('/api/projects').send(await withStems(agent, shoegaze)).expect(201)).body.data.id
    await Project.collection.updateOne({ _id: new Types.ObjectId(String(id)) }, { $set: { needNotes: { 'Other Woodwinds': 'oboe' } } })
    await Contribution.collection.updateOne({ project: new Types.ObjectId(String(id)), version: 1 }, { $set: { needNotes: { 'Other Woodwinds': 'oboe' } } })
    expect((await agent.get(`/api/projects/${id}`).expect(200)).body.data.needNotes).toEqual({ 'Other Woodwinds': ['oboe'] })
    expect((await agent.get('/api/projects?mine=true').expect(200)).body.data[0].needNotes).toEqual({ 'Other Woodwinds': ['oboe'] })
    const kept = await agent.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Other Woodwinds', 'Drums'] }).expect(200)
    expect(kept.body.data.needNotes).toEqual({ 'Other Woodwinds': ['oboe'] })
    const v1 = await Contribution.collection.findOne({ project: new Types.ObjectId(String(id)), version: 1 })
    expect(v1!.needNotes).toEqual({ 'Other Woodwinds': ['oboe'] })
    expect((await Project.collection.findOne({ _id: new Types.ObjectId(String(id)) }))!.needNotes).toEqual({ 'Other Woodwinds': ['oboe'] })
  })

  it('loads a project saved before descriptions existed', async () => {
    const owner = await User.create({ email: 'old@example.com', displayName: 'Old', passwordHash: 'unused' })
    const old = await Project.create({ owner: owner._id, title: 'Old', needs: ['Bass'] })
    const { agent } = await signedIn()
    const res = await agent.get(`/api/projects/${old._id}`).expect(200)
    expect(res.body.data).toMatchObject({ needNotes: {}, genreNote: null, moodNote: null })
  })
})

describe('descriptions saved as a single string, before entries held several', () => {
  /** A signed-in account whose stored description is one string, as accounts saved before the change hold it. */
  async function legacyCellist() {
    const { agent, res } = await signedIn({ displayName: 'Old Cellist', skills: ['Other Strings', 'Bass'] })
    await User.collection.updateOne({ email: res.body.data.email }, { $set: { skillNotes: { 'Other Strings': 'cello' } } })
    return { agent, id: res.body.data.id as string, email: res.body.data.email as string }
  }
  const raw = async (email: string) => (await User.collection.findOne({ email }))!.skillNotes

  it('signs in and reads the description as a one-item list', async () => {
    const { email } = await legacyCellist()
    const agent = request.agent(app)
    const login = await agent.post('/api/auth/login').send({ email, password: 'correct horse' }).expect(200)
    expect(login.body.data.skillNotes).toEqual({ 'Other Strings': ['cello'] })
    expect((await agent.get('/api/auth/me')).body.data.skillNotes).toEqual({ 'Other Strings': ['cello'] })
  })

  it('stores a list when the user adds a second description', async () => {
    const { agent, email } = await legacyCellist()
    const res = await agent.patch('/api/auth/me').send({ skills: ['Other Strings'], skillNotes: { 'Other Strings': ['cello', 'viola'] } }).expect(200)
    expect(res.body.data.skillNotes).toEqual({ 'Other Strings': ['cello', 'viola'] })
    expect(await raw(email)).toEqual({ 'Other Strings': ['cello', 'viola'] })
  })

  it('keeps the description as a list when skills change without descriptions sent', async () => {
    const { agent, email } = await legacyCellist()
    const res = await agent.patch('/api/auth/me').send({ skills: ['Other Strings', 'Drums'] }).expect(200)
    expect(res.body.data).toMatchObject({ skills: ['Other Strings', 'Drums'], skillNotes: { 'Other Strings': ['cello'] } })
    expect(await raw(email)).toEqual({ 'Other Strings': ['cello'] })
    expect((await agent.get('/api/auth/me')).body.data.skillNotes).toEqual({ 'Other Strings': ['cello'] })
  })

  it('drops the description when its entry is unticked', async () => {
    const { agent, email } = await legacyCellist()
    const res = await agent.patch('/api/auth/me').send({ skills: ['Bass'] }).expect(200)
    expect(res.body.data.skillNotes).toEqual({})
    expect(await raw(email)).toBeUndefined()
  })

  it('returns a one-item list to friends and musician search', async () => {
    const { id } = await legacyCellist()
    const { agent } = await signedIn()
    const found = await agent.get('/api/users?search=Old%20Cellist').expect(200)
    expect(found.body.data[0].skillNotes).toEqual({ 'Other Strings': ['cello'] })
    await agent.post(`/api/friends/${id}`).expect(200)
    expect((await agent.get('/api/friends').expect(200)).body.data[0].skillNotes).toEqual({ 'Other Strings': ['cello'] })
  })
})

describe('descriptions never change matching', () => {
  it('shows a cellist a project needing Other Strings described as viola', async () => {
    const { agent: owner } = await signedIn()
    await owner.post('/api/projects').send(await withStems(owner, { title: 'Viola wanted', needs: ['Other Strings'], needNotes: { 'Other Strings': ['viola'] } })).expect(201)
    await owner.post('/api/projects').send(await withStems(owner, { title: 'Violin wanted', needs: ['Violin'] })).expect(201)
    const { agent: cellist } = await signedIn(cello)
    const feed = await cellist.get('/api/projects?matched=true').expect(200)
    expect(feed.body.data.map((p: { title: string }) => p.title)).toEqual(['Viola wanted'])
  })

  it('records the entry without its description when a cellist contributes', async () => {
    const { agent: owner } = await signedIn()
    const id = (await owner.post('/api/projects').send(await withStems(owner, { title: 'Strings', needs: ['Other Strings'] })).expect(201)).body.data.id
    const { agent: cellist } = await signedIn(cello)
    const res = await cellist.post(`/api/projects/${id}/contributions`).send(await withStems(cellist, { note: 'Cello part', skillsAdded: ['Other Strings'] }, `/api/projects/${id}/contributions`)).expect(201)
    expect(res.body.data.skillsAdded).toEqual(['Other Strings'])
    expect(JSON.stringify(res.body.data)).not.toMatch(/cello"/)
  })
})
