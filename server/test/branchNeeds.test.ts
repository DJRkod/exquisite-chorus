// Needs belong to each version: a new version starts from its parent's needs,
// only a version's author can change them, nobody's request changes another
// person's version, and the matched feed points at the versions that need you.
import session from 'express-session'
import { Types } from 'mongoose'
import request from 'supertest'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Skill } from '@exquisite-chorus/shared'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { Recording } from '../src/recordings/recording.model.js'
import { signUpConfirmed } from './accounts.js'
import { readyFile, withStems } from './fixtures.js'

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
async function signedIn(skills: Skill[] = ['Guitar']) {
  signups += 1
  const agent = request.agent(app)
  const res = await signUpConfirmed(agent, { email: `player${signups}@example.com`, password: 'correct horse', displayName: `Player ${signups}`, skills })
  expect(res.status).toBe(200)
  return { agent, id: res.body.data.id as string }
}

async function startProject(owner: request.Agent, needs: Skill[], needNotes?: Record<string, string[]>) {
  const res = await owner.post('/api/projects').send(await withStems(owner, { title: 'Porch Song', needs, ...(needNotes ? { needNotes } : {}) })).expect(201)
  return res.body.data.id as string
}

/** Each published version's needs and descriptions, oldest first. */
async function versionNeeds(agent: request.Agent, id: string) {
  const res = await agent.get(`/api/projects/${id}/contributions`).expect(200)
  return (res.body.data as { version: number; needs: Skill[]; needNotes: Record<string, string[]> }[])
    .map(({ version, needs, needNotes }) => ({ version, needs, needNotes }))
    .reverse()
}

async function summary(agent: request.Agent, id: string) {
  return (await agent.get(`/api/projects/${id}`).expect(200)).body.data as { needs: Skill[]; needNotes: Record<string, string[]> }
}

const matchedFeed = async (agent: request.Agent) =>
  ((await agent.get('/api/projects?matched=true').expect(200)).body.data as { id: string; matchedVersions?: number[] }[])

describe('a new version’s needs', () => {
  it('moves a filled need to the new version and leaves the parent needing it', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Bass', 'Drums'])
    const { agent: bassist } = await signedIn(['Bass'])
    const res = await bassist.post(`/api/projects/${id}/contributions`).send(await withStems(bassist, { note: 'Bass line', baseVersion: 1, skillsAdded: ['Bass'] }, `/api/projects/${id}/contributions`)).expect(201)
    expect(res.body.data).toMatchObject({ version: 2, needs: ['Drums'], needNotes: {} })
    expect(await versionNeeds(owner, id)).toEqual([
      { version: 1, needs: ['Bass', 'Drums'], needNotes: {} },
      { version: 2, needs: ['Drums'], needNotes: {} },
    ])
    expect((await summary(owner, id)).needs).toEqual(['Bass', 'Drums'])
  })

  it('takes the needs the contributor chose instead, adding to the summary', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Bass', 'Drums'])
    const { agent: bassist } = await signedIn(['Bass'])
    const res = await bassist.post(`/api/projects/${id}/contributions`).send(await withStems(bassist, { note: 'Bass line', skillsAdded: ['Bass'], needs: ['Vocals'] }, `/api/projects/${id}/contributions`)).expect(201)
    expect(res.body.data.needs).toEqual(['Vocals'])
    expect((await versionNeeds(owner, id))[0].needs).toEqual(['Bass', 'Drums'])
    expect((await summary(owner, id)).needs).toEqual(['Vocals', 'Bass', 'Drums'])
  })

  it('accepts a version that needs nothing', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Woodwinds'])
    const { agent: sax } = await signedIn(['Saxophone'])
    const res = await sax.post(`/api/projects/${id}/contributions`).send(await withStems(sax, { note: 'Sax solo', skillsAdded: ['Saxophone'], needs: [] }, `/api/projects/${id}/contributions`)).expect(201)
    expect(res.body.data.needs).toEqual([])
  })

  it('inherits the parent’s descriptions of the needs it keeps, unless it sends its own', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Other Strings', 'Bass'], { 'Other Strings': ['cello'] })
    const { agent: bassist } = await signedIn(['Bass'])
    const inherited = await bassist.post(`/api/projects/${id}/contributions`).send(await withStems(bassist, { note: 'Bass', skillsAdded: ['Bass'] }, `/api/projects/${id}/contributions`)).expect(201)
    expect(inherited.body.data).toMatchObject({ needs: ['Other Strings'], needNotes: { 'Other Strings': ['cello'] } })
    const own = await bassist.post(`/api/projects/${id}/contributions`)
      .send(await withStems(bassist, { note: 'Bass again', baseVersion: 1, skillsAdded: ['Bass'], needNotes: { 'Other Strings': ['viola'] } }, `/api/projects/${id}/contributions`)).expect(201)
    expect(own.body.data).toMatchObject({ needs: ['Other Strings'], needNotes: { 'Other Strings': ['viola'] } })
    await bassist.post(`/api/projects/${id}/contributions`).send(await withStems(bassist, { note: 'Bad', needs: ['Bass'], needNotes: { 'Other Strings': ['viola'] } }, `/api/projects/${id}/contributions`)).expect(400)
    expect((await summary(owner, id)).needNotes).toEqual({ 'Other Strings': ['cello'] })
  })

  it('fills one described Other need per stem, the earlier descriptions first', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Other Strings'], { 'Other Strings': ['viola', 'contrabass'] })
    const { agent: player } = await signedIn(['Other Strings'])
    const path = `/api/projects/${id}/contributions`
    const one = await player.post(path).send(await withStems(player, { note: 'Viola', baseVersion: 1, skillsAdded: ['Other Strings'] }, path)).expect(201)
    expect(one.body.data).toMatchObject({ needs: ['Other Strings'], needNotes: { 'Other Strings': ['contrabass'] } })

    const both = await withStems(player, { note: 'Viola and contrabass', baseVersion: 1, skillsAdded: ['Other Strings'] }, path)
    both.newStems = [...(both.newStems as object[]), { recordingId: await readyFile(player), labels: ['Other Strings'] }]
    const two = await player.post(path).send(both).expect(201)
    expect(two.body.data).toMatchObject({ skillsAdded: ['Other Strings'], needs: [], needNotes: {} })
    expect((await versionNeeds(owner, id))[0]).toEqual({ version: 1, needs: ['Other Strings'], needNotes: { 'Other Strings': ['viola', 'contrabass'] } })
  })

  it('keeps the descriptions left open on needs the contributor sends, and the parent’s on a need sent back', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Other Strings', 'Bass'], { 'Other Strings': ['viola', 'contrabass'] })
    const { agent: player } = await signedIn(['Other Strings'])
    const path = `/api/projects/${id}/contributions`
    const kept = await player.post(path).send(await withStems(player, { note: 'Viola', baseVersion: 1, skillsAdded: ['Other Strings'], needs: ['Other Strings'] }, path)).expect(201)
    expect(kept.body.data.needNotes).toEqual({ 'Other Strings': ['contrabass'] })

    const both = await withStems(player, { note: 'Both', baseVersion: 1, skillsAdded: ['Other Strings'], needs: ['Other Strings', 'Bass'] }, path)
    both.newStems = [...(both.newStems as object[]), { recordingId: await readyFile(player), labels: ['Other Strings'] }]
    const back = await player.post(path).send(both).expect(201)
    expect(back.body.data.needNotes).toEqual({ 'Other Strings': ['viola', 'contrabass'] })
  })

  it('leaves no new version and the summary unchanged when the contribution fails', async () => {
    const { agent: owner, id: ownerId } = await signedIn()
    const id = await startProject(owner, ['Bass'])
    const { agent: bassist, id: bassistId } = await signedIn(['Bass'])
    const now = new Date()
    const { insertedId } = await Recording.collection.insertOne({
      owner: new Types.ObjectId(bassistId), status: 'ready', key: 'audio/x.webm', name: 'x.webm', contentType: 'audio/webm', size: 1,
      project: new Types.ObjectId(ownerId), createdAt: now, updatedAt: now,
    })
    await bassist.post(`/api/projects/${id}/contributions`).send(await withStems(bassist, { recordingId: String(insertedId), needs: ['Keys'] }, `/api/projects/${id}/contributions`)).expect(409)
    expect(await Contribution.countDocuments({ project: id })).toBe(1)
    expect((await summary(owner, id)).needs).toEqual(['Bass'])
  })
})

describe('nobody changes another person’s version', () => {
  it('keeps every existing version as it was when someone else contributes with needs and descriptions', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Other Strings', 'Drums'], { 'Other Strings': ['cello'] })
    const { agent: drummer } = await signedIn(['Drums'])
    await drummer.post(`/api/projects/${id}/contributions`).send(await withStems(drummer, { note: 'Drums', skillsAdded: ['Drums'] }, `/api/projects/${id}/contributions`)).expect(201)
    const before = await versionNeeds(owner, id)

    const { agent: stranger } = await signedIn(['Lyrics'])
    await stranger.post(`/api/projects/${id}/contributions`)
      .send(await withStems(stranger, { note: 'x', baseVersion: 1, needs: ['Lyrics'], needNotes: {}, version: 1, parentVersion: null }, `/api/projects/${id}/contributions`)).expect(201)
    const after = await versionNeeds(owner, id)
    expect(after.slice(0, 2)).toEqual(before)
    expect(after[2]).toMatchObject({ version: 3, needs: ['Lyrics'] })
  })

  it('lets each author edit only their own version’s needs, the project owner included', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Bass', 'Drums'])
    const { agent: bassist } = await signedIn(['Bass'])
    await bassist.post(`/api/projects/${id}/contributions`).send(await withStems(bassist, { note: 'Bass', skillsAdded: ['Bass'], needs: ['Vocals'] }, `/api/projects/${id}/contributions`)).expect(201)

    const edited = await bassist.put(`/api/projects/${id}/contributions/2/needs`).send({ needs: ['Vocals', 'Keys'] }).expect(200)
    expect(edited.body.data).toMatchObject({ version: 2, needs: ['Vocals', 'Keys'] })
    await owner.put(`/api/projects/${id}/contributions/2/needs`).send({ needs: ['Lyrics'] }).expect(403)
    await bassist.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Lyrics'] }).expect(403)
    await request(app).put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Lyrics'] }).expect(401)

    expect(await versionNeeds(owner, id)).toEqual([
      { version: 1, needs: ['Bass', 'Drums'], needNotes: {} },
      { version: 2, needs: ['Vocals', 'Keys'], needNotes: {} },
    ])
    expect((await summary(owner, id)).needs).toEqual(['Vocals', 'Bass', 'Drums', 'Keys'])
  })

  it('accepts an empty list, and the summary shrinks once no version needs a skill', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Bass', 'Drums'])
    await owner.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Bass'] }).expect(200)
    expect((await summary(owner, id)).needs).toEqual(['Bass'])
    await owner.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: [] }).expect(200)
    expect((await summary(owner, id)).needs).toEqual([])
  })

  it('answers 404 for a missing project or an unpublished version, and 400 for bad input', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Bass'])
    await owner.put(`/api/projects/000000000000000000000000/contributions/1/needs`).send({ needs: [] }).expect(404)
    await owner.put(`/api/projects/${id}/contributions/2/needs`).send({ needs: [] }).expect(404)
    await owner.post(`/api/projects/${id}/contributions`).send(await withStems(owner, { note: 'Hidden' }, `/api/projects/${id}/contributions`)).expect(201)
    await Project.updateOne({ _id: id }, { $set: { currentVersion: 1 } })
    await owner.put(`/api/projects/${id}/contributions/2/needs`).send({ needs: [] }).expect(404)
    await owner.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Triangle'] }).expect(400)
    await owner.put(`/api/projects/${id}/contributions/1/needs`).send({}).expect(400)
    await owner.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Bass'], needNotes: { 'Other Strings': ['cello'] } }).expect(400)
    await owner.put(`/api/projects/${id}/contributions/0/needs`).send({ needs: [] }).expect(400)
    expect((await versionNeeds(owner, id))[0].needs).toEqual(['Bass'])
  })

  it('lets an author edit needs on a closed project, where contributing is refused', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Bass'])
    await owner.patch(`/api/projects/${id}`).send({ status: 'closed' }).expect(200)
    await owner.post(`/api/projects/${id}/contributions`).send(await withStems(owner, { note: 'Late' }, `/api/projects/${id}/contributions`)).expect(409)
    await owner.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Keys'] }).expect(200)
  })
})

/**
 * A project and versions as production holds them from before versions had
 * needs, marked as a stems project so it still takes new versions.
 */
async function legacyProject(ownerId: string, contributorId: string) {
  const now = new Date()
  const owner = new Types.ObjectId(ownerId)
  const { insertedId } = await Project.collection.insertOne({
    owner, title: 'Old Song', needs: ['Bass', 'Drums'], status: 'open', stems: true, currentVersion: 2, createdAt: now, updatedAt: now,
  })
  await Contribution.collection.insertMany([
    { project: insertedId, contributor: owner, version: 1, parentVersion: null, skillsAdded: [], createdAt: now, updatedAt: now },
    { project: insertedId, contributor: new Types.ObjectId(contributorId), version: 2, parentVersion: 1, skillsAdded: ['Bass'], createdAt: now, updatedAt: now },
  ])
  return String(insertedId)
}

describe('projects saved before versions had needs', () => {
  it('shows the old needs on version 1 and derived needs on later versions, without writing', async () => {
    const { agent: owner, id: ownerId } = await signedIn()
    const { id: bassistId } = await signedIn(['Bass'])
    const id = await legacyProject(ownerId, bassistId)
    expect(await versionNeeds(owner, id)).toEqual([
      { version: 1, needs: ['Bass', 'Drums'], needNotes: {} },
      { version: 2, needs: ['Drums'], needNotes: {} },
    ])
    expect(await Contribution.countDocuments({ project: id, needs: { $exists: true } })).toBe(0)
  })

  it('stores version 1’s old needs before the first contribution changes the summary', async () => {
    const { agent: owner, id: ownerId } = await signedIn()
    const { id: bassistId } = await signedIn(['Bass'])
    const id = await legacyProject(ownerId, bassistId)
    const { agent: singer } = await signedIn(['Vocals'])
    await singer.post(`/api/projects/${id}/contributions`).send(await withStems(singer, { note: 'Vocals', baseVersion: 2, needs: ['Keys'] }, `/api/projects/${id}/contributions`)).expect(201)
    expect((await versionNeeds(owner, id)).map((v) => v.needs)).toEqual([['Bass', 'Drums'], ['Drums'], ['Keys']])
    expect((await summary(owner, id)).needs).toEqual(['Bass', 'Drums', 'Keys'])
    expect(await Contribution.countDocuments({ project: id, needs: { $exists: true } })).toBe(3)
  })
})

describe('the full list of open projects', () => {
  const allProjects = async (agent: request.Agent) =>
    ((await agent.get('/api/projects').expect(200)).body.data as { id: string; matchedVersions?: number[] }[])

  it('also points the viewer at versions that need them, except on their own projects', async () => {
    const { agent: owner } = await signedIn(['Bass'])
    const id = await startProject(owner, ['Bass', 'Drums'])
    const { agent: drummer } = await signedIn(['Drums'])
    const ownId = await startProject(drummer, ['Drums'])
    const { agent: singer } = await signedIn(['Vocals'])
    const list = await allProjects(drummer)
    expect(list.find((p) => p.id === id)?.matchedVersions).toEqual([1])
    expect(list.find((p) => p.id === ownId)?.matchedVersions).toEqual([])
    expect((await allProjects(singer)).find((p) => p.id === id)?.matchedVersions).toEqual([])
  })
})

describe('the matched feed', () => {
  it('points each musician at the versions that need them', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Bass', 'Drums'])
    const { agent: bassist } = await signedIn(['Bass'])
    await bassist.post(`/api/projects/${id}/contributions`).send(await withStems(bassist, { note: 'Bass', skillsAdded: ['Bass'] }, `/api/projects/${id}/contributions`)).expect(201)
    const { agent: secondBassist } = await signedIn(['Bass'])
    const { agent: drummer } = await signedIn(['Drums'])
    expect(await matchedFeed(secondBassist)).toMatchObject([{ id, matchedVersions: [1] }])
    expect(await matchedFeed(drummer)).toMatchObject([{ id, matchedVersions: [1, 2] }])
  })

  it('matches a version that needs an instrument to a player of its family', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Xylophone'])
    const { agent: percussionist } = await signedIn(['Percussion'])
    expect(await matchedFeed(percussionist)).toMatchObject([{ id, matchedVersions: [1] }])
  })

  it('does not match a version that needs a family to a player of one of its instruments', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Woodwinds'])
    const { agent: sax } = await signedIn(['Saxophone'])
    expect(await matchedFeed(sax)).toEqual([])
    const all = (await sax.get('/api/projects').expect(200)).body.data as { id: string; matchedVersions?: number[] }[]
    expect(all.find((p) => p.id === id)?.matchedVersions).toEqual([])
  })

  it('leaves out a version that is not yet published', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Drums'])
    await owner.post(`/api/projects/${id}/contributions`).send(await withStems(owner, { note: 'Hidden', needs: ['Bass'] }, `/api/projects/${id}/contributions`)).expect(201)
    await owner.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Bass'] }).expect(200)
    await Project.updateOne({ _id: id }, { $set: { currentVersion: 1 } })
    const { agent: bassist } = await signedIn(['Bass'])
    expect(await matchedFeed(bassist)).toMatchObject([{ id, matchedVersions: [1] }])
  })

  it('drops a project once no version needs the viewer', async () => {
    const { agent: owner } = await signedIn()
    const id = await startProject(owner, ['Bass', 'Drums'])
    const { agent: bassist } = await signedIn(['Bass'])
    await owner.put(`/api/projects/${id}/contributions/1/needs`).send({ needs: ['Drums'] }).expect(200)
    expect(await matchedFeed(bassist)).toEqual([])
  })

  it('gives a project without versions an empty list, on the full list too, and My projects no field', async () => {
    const { agent: viewer } = await signedIn(['Bass'])
    await Project.create({ owner: new Types.ObjectId(), title: 'Bare', needs: ['Bass'] })
    expect(await matchedFeed(viewer)).toMatchObject([{ title: 'Bare', matchedVersions: [] }])
    const general = await viewer.get('/api/projects').expect(200)
    expect(general.body.data[0]).toMatchObject({ title: 'Bare', matchedVersions: [] })
    await startProject(viewer, ['Drums'])
    const mine = await viewer.get('/api/projects?mine=true').expect(200)
    expect(mine.body.data[0]).not.toHaveProperty('matchedVersions')
  })

  it('points at versions of a project saved before versions had needs', async () => {
    const { id: ownerId } = await signedIn()
    const { id: bassistId } = await signedIn(['Bass'])
    const id = await legacyProject(ownerId, bassistId)
    const { agent: drummer } = await signedIn(['Drums'])
    expect(await matchedFeed(drummer)).toMatchObject([{ id, matchedVersions: [1, 2] }])
  })
})
