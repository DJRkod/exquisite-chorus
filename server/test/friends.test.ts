import { MUSICIAN_SEARCH_LIMIT } from '@exquisite-chorus/shared/friends'
import session from 'express-session'
import { Types } from 'mongoose'
import request from 'supertest'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { signUpConfirmed } from './accounts.js'

const config = loadConfig({ NODE_ENV: 'test' })
let app: ReturnType<typeof createApp>
const password = 'correct horse'

beforeAll(async () => { await User.init() })
beforeEach(() => {
  app = createApp(config, { clientDist: null, bcryptRounds: 4, sessionStore: new session.MemoryStore() })
})

async function signup(name: string, email: string, skills: string[] = []) {
  const agent = request.agent(app)
  const res = await signUpConfirmed(agent, { displayName: name, email, password, skills })
  expect(res.status).toBe(200)
  return { agent, id: res.body.data.id as string }
}

describe('Friends API', () => {
  it('requires authentication for discovery, listing, adding and removing', async () => {
    const id = new Types.ObjectId().toString()
    await request(app).get('/api/users?search=A').expect(401)
    await request(app).get('/api/friends').expect(401)
    await request(app).post(`/api/friends/${id}`).expect(401)
    await request(app).delete(`/api/friends/${id}`).expect(401)
  })

  it('searches display names case-insensitively, excludes self and omits private fields', async () => {
    const { agent } = await signup('Alice', 'a@example.com')
    const { id } = await signup('Alicia', 'b@example.com', ['Bass'])
    await signup('Bob', 'c@example.com')
    const result = await agent.get('/api/users?search=ALI').expect(200)
    expect(result.body.data).toEqual([{ id, displayName: 'Alicia', skills: ['Bass'], skillNotes: {} }])
    expect(JSON.stringify(result.body)).not.toMatch(/passwordHash|email|friendIds/)
  })

  it('treats regex characters literally and validates search input', async () => {
    const { agent } = await signup('Alice', 'a@example.com')
    const { id } = await signup('Dot.*', 'b@example.com')
    await signup('Bob', 'c@example.com')
    const result = await agent.get('/api/users').query({ search: '.*' }).expect(200)
    expect(result.body.data).toEqual([{ id, displayName: 'Dot.*', skills: [], skillNotes: {} }])
    await agent.get('/api/users').expect(400)
    await agent.get('/api/users').query({ search: '   ' }).expect(400)
    await agent.get('/api/users').query({ search: 'x'.repeat(51) }).expect(400)
    await agent.get('/api/users?search=A&search=B').expect(400)
  })

  it('adds friends idempotently, persists them across sessions, and removes them', async () => {
    const alice = await signup('Alice', 'a@example.com')
    const bob = await signup('Bob', 'b@example.com', ['Drums'])
    expect((await alice.agent.get('/api/friends').expect(200)).body.data).toEqual([])
    const saved = { id: bob.id, displayName: 'Bob', skills: ['Drums'], skillNotes: {} }
    expect((await alice.agent.post(`/api/friends/${bob.id}`).expect(200)).body.data).toEqual(saved)
    await alice.agent.post(`/api/friends/${bob.id}`).expect(200)
    const stored = await User.findById(alice.id)
    expect(stored?.friendIds.map(String)).toEqual([bob.id])
    expect((await bob.agent.get('/api/friends').expect(200)).body.data).toEqual([])
    const secondSession = request.agent(app)
    await secondSession.post('/api/auth/login').send({ email: 'a@example.com', password }).expect(200)
    expect((await secondSession.get('/api/friends').expect(200)).body.data).toEqual([saved])
    await bob.agent.delete(`/api/friends/${bob.id}`).expect(204)
    expect((await secondSession.get('/api/friends').expect(200)).body.data).toEqual([saved])
    await secondSession.delete(`/api/friends/${bob.id}`).expect(204)
    await secondSession.delete(`/api/friends/${bob.id}`).expect(204)
    expect((await alice.agent.get('/api/friends').expect(200)).body.data).toEqual([])
    expect((await alice.agent.get('/api/auth/me').expect(200)).body.data).not.toHaveProperty('friendIds')
  })

  it('rejects self, invalid and unknown musician ids', async () => {
    const { agent, id } = await signup('Alice', 'a@example.com')
    await agent.post(`/api/friends/${id}`).expect(400)
    await agent.post('/api/friends/invalid').expect(400)
    await agent.delete('/api/friends/invalid').expect(400)
    await agent.post(`/api/friends/${new Types.ObjectId()}`).expect(404)
  })

  it('leaves unconfirmed accounts out of search and refuses to save one as a friend', async () => {
    const { agent } = await signup('Alice', 'a@example.com')
    await signup('Alicia', 'b@example.com')
    const pending = await User.create({
      email: 'squatter@example.com', displayName: 'Alicia Pending', passwordHash: 'not-a-real-hash', emailConfirmed: false,
    })
    const result = await agent.get('/api/users?search=ali').expect(200)
    expect(result.body.data.map((m: { displayName: string }) => m.displayName)).toEqual(['Alicia'])
    await agent.post(`/api/friends/${pending.id}`).expect(404)
  })

  it('finds and saves accounts stored before email confirmation existed', async () => {
    const { agent } = await signup('Alice', 'a@example.com')
    const now = new Date()
    // A raw insert, as documents created before the field existed are stored.
    const { insertedId } = await User.collection.insertOne({
      email: 'legacy@example.com', displayName: 'Alicia Legacy', passwordHash: 'not-a-real-hash', skills: [], friendIds: [], createdAt: now, updatedAt: now,
    })
    const result = await agent.get('/api/users?search=legacy').expect(200)
    expect(result.body.data.map((m: { displayName: string }) => m.displayName)).toEqual(['Alicia Legacy'])
    await agent.post(`/api/friends/${String(insertedId)}`).expect(200)
  })

  it('omits stale references to deleted musicians', async () => {
    const alice = await signup('Alice', 'a@example.com')
    const bob = await signup('Bob', 'b@example.com')
    await alice.agent.post(`/api/friends/${bob.id}`).expect(200)
    await User.deleteOne({ _id: bob.id })
    expect((await alice.agent.get('/api/friends').expect(200)).body.data).toEqual([])
  })
})

describe('musician search limit', () => {
  it('returns at most the shared limit when more musicians match', async () => {
    const { agent } = await signup('Searcher', 'searcher@example.com')
    await User.insertMany(Array.from({ length: 30 }, (_, i) => ({
      email: `player${i}@example.com`,
      displayName: `Player ${String(i).padStart(2, '0')}`,
      passwordHash: 'not-a-real-hash',
    })))
    const result = await agent.get('/api/users').query({ search: 'Player' }).expect(200)
    expect(result.body.data).toHaveLength(MUSICIAN_SEARCH_LIMIT)
    expect(MUSICIAN_SEARCH_LIMIT).toBe(25)
  })
})

describe('accent-insensitive musician search', () => {
  async function seedNames(...names: string[]) {
    await User.insertMany(names.map((displayName, i) => ({
      email: `accent${i}@example.com`,
      displayName,
      passwordHash: 'not-a-real-hash',
    })))
  }
  async function namesFor(agent: request.Agent, search: string) {
    const res = await agent.get('/api/users').query({ search }).expect(200)
    return (res.body.data as { displayName: string }[]).map((m) => m.displayName)
  }

  it('matches accented names from plain letters and plain names from accented letters', async () => {
    const { agent } = await signup('Searcher', 'searcher@example.com')
    await seedNames('Zoë Ünicode', 'Zoe Plain', 'Bjørn', 'Bjorn', 'Dot.*', 'Bob')
    expect(await namesFor(agent, 'zoe')).toEqual(['Zoe Plain', 'Zoë Ünicode'])
    expect(await namesFor(agent, 'ZOË')).toEqual(['Zoe Plain', 'Zoë Ünicode'])
    expect(await namesFor(agent, 'unicode')).toEqual(['Zoë Ünicode'])
    expect(await namesFor(agent, 'bjorn')).toEqual(['Bjorn', 'Bjørn'])
    expect(await namesFor(agent, 'bjørn')).toEqual(['Bjorn', 'Bjørn'])
    expect(await namesFor(agent, '.*')).toEqual(['Dot.*'])
  })

  it('still finds names whose letters are outside the common accent range', async () => {
    const { agent } = await signup('Searcher', 'searcher@example.com')
    await seedNames('Nguyễn', 'Ǎna')
    expect(await namesFor(agent, 'Nguyễn')).toEqual(['Nguyễn'])
    expect(await namesFor(agent, 'nguyen')).toEqual(['Nguyễn'])
    expect(await namesFor(agent, 'Ǎna')).toEqual(['Ǎna'])
  })

  it('still accepts 50 characters and rejects 51', async () => {
    const { agent } = await signup('Searcher', 'searcher@example.com')
    await agent.get('/api/users').query({ search: 'é'.repeat(50) }).expect(200)
    await agent.get('/api/users').query({ search: 'é'.repeat(51) }).expect(400)
  })
})
