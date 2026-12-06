import session from 'express-session'
import request from 'supertest'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'

let app: ReturnType<typeof createApp>

beforeAll(async () => {
  await User.init()
})
beforeEach(() => {
  app = createApp(loadConfig({ NODE_ENV: 'test' }), {
    clientDist: null,
    bcryptRounds: 4,
    sessionStore: new session.MemoryStore(),
  })
})

async function signedIn() {
  const agent = request.agent(app)
  await agent
    .post('/api/auth/signup')
    .send({ email: 'alice@example.com', password: 'correct horse', displayName: 'Alice' })
    .expect(201)
  return agent
}

type Candidate = { trustProxy: number; ip: string }

describe('GET /api/debug/proxy', () => {
  it('returns 401 without a session', async () => {
    await request(app).get('/api/debug/proxy').expect(401)
  })

  it('counts the hops and names a hashed client address for each trust proxy setting', async () => {
    const agent = await signedIn()
    const two = await agent.get('/api/debug/proxy').set('X-Forwarded-For', '203.0.113.7, 198.51.100.9').expect(200)
    const one = await agent.get('/api/debug/proxy').set('X-Forwarded-For', '198.51.100.9').expect(200)
    const none = await agent.get('/api/debug/proxy').expect(200)

    expect(two.body.data.hops).toBe(3)
    expect(one.body.data.hops).toBe(2)
    expect(none.body.data.hops).toBe(1)
    const ips = (res: request.Response) => (res.body.data.candidates as Candidate[]).map((c) => c.ip)
    expect((two.body.data.candidates as Candidate[]).map((c) => c.trustProxy)).toEqual([0, 1, 2, 3])
    for (const ip of ips(two)) expect(ip).toMatch(/^[0-9a-f]{10}$/)

    const [socket, nearest, farthest, beyond] = ips(two)
    // Trusting nothing gives the socket; each hop trusted moves one address
    // further left in X-Forwarded-For; trusting more hops than exist stops at
    // the leftmost address.
    expect(ips(none)).toEqual([socket, socket])
    expect(ips(one)).toEqual([socket, nearest, nearest])
    expect(new Set([socket, nearest, farthest]).size).toBe(3)
    expect(beyond).toBe(farthest)
  })

  it('never returns a raw address', async () => {
    const agent = await signedIn()
    const res = await agent.get('/api/debug/proxy').set('X-Forwarded-For', '203.0.113.7, 2001:db8::1').expect(200)
    const body = JSON.stringify(res.body)
    expect(body).not.toMatch(/203\.0\.113|2001:db8|127\.0\.0\.1|::1|::ffff/)
  })
})
