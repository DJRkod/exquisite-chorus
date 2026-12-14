import {
  CHECK_YOUR_EMAIL,
  CONFIRM_LINK_EXPIRED,
  CONFIRM_LINK_INVALID,
  CONFIRM_LINK_USED,
  CONFIRMATION_RESENT,
  EMAIL_NOT_CONFIRMED,
  MAIL_QUOTA_REACHED,
} from '@exquisite-chorus/shared/messages'
import bcrypt from 'bcryptjs'
import { Router } from 'express'
import mongoose from 'mongoose'
import request from 'supertest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, type AppDeps } from '../src/app.js'
import { requireAuth } from '../src/auth/guards.js'
import { SESSION_COOKIE } from '../src/auth/session.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { respond } from '../src/http.js'
import { confirmationEmail } from '../src/mail/confirmationEmail.js'
import type { Mailer, MailMessage } from '../src/mail/mailer.js'
import { DAILY_MAIL_LIMIT, MailCount } from '../src/mail/quota.js'

const APP_ORIGIN = 'http://localhost:5173'
const config = loadConfig({ NODE_ENV: 'test', APP_ORIGIN })

// A data route behind the guard, standing in for the real data routes.
function privateRouter(): Router {
  const router = Router()
  router.get('/private', requireAuth, (req, res) => {
    respond(res, 200, 'OK', { userId: req.user?.id })
  })
  return router
}

/** Every email the app sends in a test, in order. */
let sent: MailMessage[] = []
const capturingMailer: Mailer = {
  async send(message) {
    sent.push(message)
  },
}

function makeApp(deps: AppDeps = {}) {
  return createApp(config, {
    clientDist: null,
    bcryptRounds: 4,
    apiRouters: [privateRouter()],
    mailer: capturingMailer,
    ...deps,
  })
}

const alice = { email: 'alice@example.com', password: 'correct horse', displayName: 'Alice' }

function sessionCookie(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined
  return raw?.find((c) => c.startsWith(`${SESSION_COOKIE}=`))
}

function cookieValue(cookie: string | undefined): string | undefined {
  return cookie?.split(';')[0]
}

/** The token in an emailed confirmation link. */
function tokenIn(text: string): string {
  const match = /\/confirm-email\?token=([A-Za-z0-9_-]+)/.exec(text)
  if (!match) throw new Error('No confirmation link in the email')
  return match[1]!
}

const lastToken = () => tokenIn(sent.at(-1)?.text ?? '')

/** Moves an account's last email back in time, past the resend cooldown or the link's expiry. */
async function ageLink(email: string, ms: number) {
  const user = await User.findOne({ email }).lean()
  const { sentAt, expiresAt } = user!.emailConfirmation!
  await User.collection.updateOne(
    { email },
    {
      $set: {
        'emailConfirmation.sentAt': new Date(sentAt.getTime() - ms),
        'emailConfirmation.expiresAt': new Date(expiresAt.getTime() - ms),
      },
    },
  )
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

/** Signs up through the API, then confirms through `client`, which ends signed in. */
async function confirmedAccount(
  app: ReturnType<typeof makeApp>,
  client: request.Agent | ReturnType<typeof request> = request(app),
  body: Record<string, unknown> = alice,
) {
  await request(app).post('/api/auth/signup').send(body).expect(201)
  return client
    .post('/api/auth/confirm-email')
    .send({ token: lastToken(), password: body.password })
    .expect(200)
}

beforeAll(async () => {
  // Build the unique email index so duplicate sign-ups hit a real E11000.
  await User.init()
})

beforeEach(() => {
  sent = []
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /api/auth/signup', () => {
  it('answers 201 with only the address, sets no session, and leaves the visitor signed out', async () => {
    const agent = request.agent(makeApp())
    const res = await agent.post('/api/auth/signup').send(alice)
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ message: CHECK_YOUR_EMAIL, data: { email: 'alice@example.com' } })
    expect(sessionCookie(res)).toBeUndefined()
    expect((await agent.get('/api/auth/me')).body.data).toBeNull()
    expect(await mongoose.connection.db!.collection('sessions').countDocuments()).toBe(0)
  })

  it('stores the account unconfirmed with a hashed, 24-hour token and emails the link', async () => {
    await request(makeApp()).post('/api/auth/signup').send(alice).expect(201)
    expect(sent).toHaveLength(1)
    const token = lastToken()
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const stored = await User.findOne({ email: alice.email }).lean()
    expect(stored?.emailConfirmed).toBe(false)
    const { tokenHash, expiresAt, sentAt } = stored!.emailConfirmation!
    expect(tokenHash).not.toBe(token)
    expect(JSON.stringify(stored)).not.toContain(token)
    expect(expiresAt.getTime() - sentAt.getTime()).toBe(24 * HOUR)
  })

  it('sends only the address and a message whose one variable part is the link', async () => {
    await request(makeApp())
      .post('/api/auth/signup')
      .send({ ...alice, displayName: 'Alice Liddell', skills: ['Drums'] })
      .expect(201)
    const link = `${APP_ORIGIN}/confirm-email?token=${lastToken()}`
    expect(sent[0]).toEqual(confirmationEmail(alice.email, link))
    expect(JSON.stringify(sent[0])).not.toMatch(/Liddell|Drums|correct horse/)
  })

  it('returns 409 for a confirmed address, including one that differs only in case', async () => {
    const app = makeApp()
    await confirmedAccount(app, request(app), { ...alice, email: 'Foo@X.com' })
    const res = await request(app).post('/api/auth/signup').send({ ...alice, email: 'foo@x.com' })
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: 'An account with that email already exists', data: null })
  })

  it('replaces an unconfirmed account at the same address: only the new link works, and it keeps the new details (AE3)', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send({ ...alice, displayName: 'Sam', password: 'sams password' }).expect(201)
    const samToken = lastToken()
    await ageLink(alice.email, 2 * MINUTE)

    await request(app).post('/api/auth/signup').send({ ...alice, skills: ['Bass'] }).expect(201)
    const aliceToken = lastToken()
    expect(sent).toHaveLength(2)
    expect(await User.countDocuments({ email: alice.email })).toBe(1)

    const stale = await request(app).post('/api/auth/confirm-email').send({ token: samToken, password: 'sams password' })
    expect(stale.status).toBe(400)
    expect(stale.body.message).toBe(CONFIRM_LINK_INVALID)

    const res = await request(app).post('/api/auth/confirm-email').send({ token: aliceToken, password: alice.password })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ email: alice.email, displayName: 'Alice', skills: ['Bass'] })
  })

  it('sends one email when the same unconfirmed address signs up twice within a minute, and answers 201 both times', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    expect(sent).toHaveLength(1)
    expect(await User.countDocuments({ email: alice.email, emailConfirmed: false })).toBe(1)
  })

  it('keeps the account and still answers 201 when the email fails to send, logging no token', async () => {
    const links: string[] = []
    const failing: Mailer = {
      async send(message) {
        links.push(message.text)
        throw new Error('Resend answered 500: internal error')
      },
    }
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await request(makeApp({ mailer: failing })).post('/api/auth/signup').send(alice)
    expect(res.status).toBe(201)
    expect(await User.countDocuments({ email: alice.email, emailConfirmed: false })).toBe(1)
    expect(error).toHaveBeenCalled()
    const logged = JSON.stringify(error.mock.calls.map((args) => args.map(String)))
    expect(logged).toMatch(/Resend answered 500/)
    expect(logged).not.toContain(tokenIn(links[0]!))
  })

  it('trims email and display name', async () => {
    const app = makeApp()
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...alice, email: '  Alice@Example.COM ', displayName: '  Alice  ' })
    expect(res.status).toBe(201)
    expect(res.body.data.email).toBe('alice@example.com')
    expect((await User.findOne({ email: 'alice@example.com' }))?.displayName).toBe('Alice')
  })

  it.each([
    ['a 7-character password', { ...alice, password: '1234567' }],
    ['a password over 128 characters', { ...alice, password: 'x'.repeat(129) }],
    ['a malformed email', { ...alice, email: 'not-an-email' }],
    ['a missing display name', { ...alice, displayName: '   ' }],
    ['a display name over 50 characters', { ...alice, displayName: 'x'.repeat(51) }],
    ['a non-string password', { ...alice, password: 12345678 }],
  ])('rejects %s with a 400 envelope', async (_name, body) => {
    const res = await request(makeApp()).post('/api/auth/signup').send(body)
    expect(res.status).toBe(400)
    expect(res.body.data).toBeNull()
    expect(res.body.message.length).toBeGreaterThan(0)
    expect(await User.countDocuments()).toBe(0)
    expect(sent).toHaveLength(0)
  })

  it('stores a bcrypt hash that verifies and is not the plaintext', async () => {
    await request(makeApp()).post('/api/auth/signup').send(alice).expect(201)
    const user = await User.findOne({ email: alice.email }).lean()
    expect(user?.passwordHash).toBeDefined()
    expect(user?.passwordHash).not.toBe(alice.password)
    expect(await bcrypt.compare(alice.password, user!.passwordHash)).toBe(true)
    expect(await bcrypt.compare('wrong password', user!.passwordHash)).toBe(false)
  })

  it('sends at most 20 confirmation emails per 15 minutes from one IP, still answering 201', async () => {
    const app = makeApp()
    for (let i = 0; i < 21; i++) {
      await request(app).post('/api/auth/signup').send({ ...alice, email: `user${i}@example.com` }).expect(201)
    }
    expect(sent).toHaveLength(20)
    expect(await User.countDocuments({ emailConfirmed: false })).toBe(21)
  })

  it('counts resends and sign-ups against the same per-IP email budget', async () => {
    const app = makeApp()
    for (let i = 0; i < 19; i++) {
      await request(app).post('/api/auth/signup').send({ ...alice, email: `user${i}@example.com` }).expect(201)
    }
    await ageLink('user0@example.com', 2 * MINUTE)
    await ageLink('user1@example.com', 2 * MINUTE)
    await request(app).post('/api/auth/resend-confirmation').send({ email: 'user0@example.com' }).expect(200)
    expect(sent).toHaveLength(20)
    const res = await request(app).post('/api/auth/resend-confirmation').send({ email: 'user1@example.com' })
    expect(res.status).toBe(200)
    expect(res.body.message).toBe(CONFIRMATION_RESENT)
    expect(sent).toHaveLength(20)
  })

  it('rate-limits sign-ups from one IP: the 31st returns 429', async () => {
    const app = makeApp()
    for (let i = 0; i < 30; i++) {
      await request(app)
        .post('/api/auth/signup')
        .send({ ...alice, email: `user${i}@example.com` })
        .expect(201)
    }
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...alice, email: 'user30@example.com' })
    expect(res.status).toBe(429)
    expect(res.body.data).toBeNull()
    expect(typeof res.body.message).toBe('string')
  })
})

describe('POST /api/auth/confirm-email', () => {
  it('confirms with the emailed token and the password, signs in, and a second use answers 409 (AE1)', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    const token = lastToken()

    const agent = request.agent(app)
    const res = await agent.post('/api/auth/confirm-email').send({ token, password: alice.password })
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({
      id: expect.any(String),
      email: 'alice@example.com',
      displayName: 'Alice',
      skills: [],
      skillNotes: {},
    })
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|emailConfirm|tokenHash|__v|_id/)

    const cookie = sessionCookie(res)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(cookie).not.toMatch(/Secure/i)
    expect((await agent.get('/api/auth/me')).body.data).toEqual(res.body.data)
    expect(await mongoose.connection.db!.collection('sessions').countDocuments()).toBe(1)

    const again = await request(app).post('/api/auth/confirm-email').send({ token, password: alice.password })
    expect(again.status).toBe(409)
    expect(again.body).toEqual({ message: CONFIRM_LINK_USED, data: null })
    expect(sessionCookie(again)).toBeUndefined()
  })

  it('refuses the right link with someone else’s password, the same as an unknown link (AE1)', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send({ ...alice, password: 'sams password' }).expect(201)
    const token = lastToken()

    const wrong = await request(app).post('/api/auth/confirm-email').send({ token, password: alice.password })
    const unknown = await request(app)
      .post('/api/auth/confirm-email')
      .send({ token: 'A'.repeat(43), password: alice.password })
    expect(wrong.status).toBe(400)
    expect(wrong.body).toEqual({ message: CONFIRM_LINK_INVALID, data: null })
    expect(unknown.body).toEqual(wrong.body)
    expect(sessionCookie(wrong)).toBeUndefined()
    expect((await User.findOne({ email: alice.email }))?.emailConfirmed).toBe(false)
  })

  it('answers 410 for a link more than 24 hours old, and a resend by token sends a link that confirms (AE5)', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    const old = lastToken()
    await ageLink(alice.email, 25 * HOUR)

    const expired = await request(app).post('/api/auth/confirm-email').send({ token: old, password: alice.password })
    expect(expired.status).toBe(410)
    expect(expired.body).toEqual({ message: CONFIRM_LINK_EXPIRED, data: null })

    await request(app).post('/api/auth/resend-confirmation').send({ token: old }).expect(200)
    expect(sent).toHaveLength(2)
    expect(sent[1]!.to).toBe(alice.email)
    await request(app).post('/api/auth/confirm-email').send({ token: lastToken(), password: alice.password }).expect(200)
  })

  it.each([
    ['a missing token', { password: alice.password }],
    ['a non-string token', { token: 12345, password: alice.password }],
    ['a malformed token', { token: 'not a token!', password: alice.password }],
  ])('answers 400 for %s', async (_name, body) => {
    const res = await request(makeApp()).post('/api/auth/confirm-email').send(body)
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ message: CONFIRM_LINK_INVALID, data: null })
  })

  it('answers 409, not 200, when another request confirms between the password check and the update', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    const token = lastToken()

    const original = User.findOneAndUpdate.bind(User)
    vi.spyOn(User, 'findOneAndUpdate').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      User.collection
        .updateOne({ email: alice.email }, { $set: { emailConfirmed: true } })
        .then(() => original(...args))) as unknown as typeof User.findOneAndUpdate)

    const res = await request(app).post('/api/auth/confirm-email').send({ token, password: alice.password })
    expect(res.status).toBe(409)
    expect(res.body.message).toBe(CONFIRM_LINK_USED)
    expect(sessionCookie(res)).toBeUndefined()
  })

  it('rate-limits wrong passwords on one link: the 11th attempt answers 429', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    const token = lastToken()
    for (let i = 0; i < 10; i++) {
      await request(app).post('/api/auth/confirm-email').send({ token, password: `guess ${i}` }).expect(400)
    }
    const limited = await request(app).post('/api/auth/confirm-email').send({ token, password: alice.password })
    expect(limited.status).toBe(429)
    expect(limited.body.data).toBeNull()
  })

  it('rate-limits wrong attempts across links from one IP: the 31st answers 429, even for a new link', async () => {
    const app = makeApp()
    const token = (i: number) => String(i).padStart(43, 'A')
    for (let i = 0; i < 30; i++) {
      await request(app).post('/api/auth/confirm-email').send({ token: token(i), password: alice.password }).expect(400)
    }
    const limited = await request(app).post('/api/auth/confirm-email').send({ token: token(30), password: alice.password })
    expect(limited.status).toBe(429)
  })
})

describe('POST /api/auth/resend-confirmation', () => {
  it('sends a new link by address after the cooldown, and the earlier link stops working', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    const first = lastToken()
    await ageLink(alice.email, 2 * MINUTE)

    const res = await request(app).post('/api/auth/resend-confirmation').send({ email: ' ALICE@example.com ' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: CONFIRMATION_RESENT, data: null })
    expect(sent).toHaveLength(2)
    expect(lastToken()).not.toBe(first)

    const stale = await request(app).post('/api/auth/confirm-email').send({ token: first, password: alice.password })
    expect(stale.status).toBe(400)
    await request(app).post('/api/auth/confirm-email').send({ token: lastToken(), password: alice.password }).expect(200)
  })

  it('sends nothing inside the one-minute cooldown but answers the same 200', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    const res = await request(app).post('/api/auth/resend-confirmation').send({ email: alice.email })
    expect(res.status).toBe(200)
    expect(res.body.message).toBe(CONFIRMATION_RESENT)
    expect(sent).toHaveLength(1)
  })

  it('answers the same 200 and sends nothing for an unknown or a confirmed address', async () => {
    const app = makeApp()
    await confirmedAccount(app)
    await ageLink(alice.email, 2 * MINUTE)
    sent = []
    const unknown = await request(app).post('/api/auth/resend-confirmation').send({ email: 'nobody@example.com' })
    const confirmed = await request(app).post('/api/auth/resend-confirmation').send({ email: alice.email })
    expect(unknown.status).toBe(200)
    expect(confirmed.body).toEqual(unknown.body)
    expect(sent).toHaveLength(0)
  })

  it('answers 400 when neither an address nor a token is sent', async () => {
    const res = await request(makeApp()).post('/api/auth/resend-confirmation').send({})
    expect(res.status).toBe(400)
    expect(res.body.data).toBeNull()
  })

  it('rate-limits one IP and address: the 6th resend in 15 minutes answers 429', async () => {
    const app = makeApp()
    const resend = () => request(app).post('/api/auth/resend-confirmation').send({ email: alice.email })
    for (let i = 0; i < 5; i++) expect((await resend()).status).toBe(200)
    const limited = await resend()
    expect(limited.status).toBe(429)
    expect(limited.body.data).toBeNull()
    // Another address from the same IP still gets through.
    await request(app).post('/api/auth/resend-confirmation').send({ email: 'bob@example.com' }).expect(200)
  })

  it('caps one IP across addresses: the 21st resend in 15 minutes answers 429', async () => {
    const app = makeApp()
    for (let i = 0; i < 20; i++) {
      await request(app).post('/api/auth/resend-confirmation').send({ email: `user${i}@example.com` }).expect(200)
    }
    const res = await request(app).post('/api/auth/resend-confirmation').send({ email: 'user20@example.com' })
    expect(res.status).toBe(429)
  })
})

describe('daily email allowance', () => {
  /** Uses up today's confirmation emails. */
  async function spendToday() {
    const day = new Date().toISOString().slice(0, 10)
    await MailCount.create({ _id: `day:${day}`, count: DAILY_MAIL_LIMIT, expiresAt: new Date(Date.now() + 86_400_000) })
  }

  it('counts each confirmation email it sends', async () => {
    await request(makeApp()).post('/api/auth/signup').send(alice).expect(201)
    const day = await MailCount.findById(`day:${new Date().toISOString().slice(0, 10)}`).lean()
    expect(day?.count).toBe(1)
  })

  it('refuses sign-up with 503 once today’s emails are used up, and creates no account', async () => {
    await spendToday()
    const res = await request(makeApp()).post('/api/auth/signup').send(alice)
    expect(res.status).toBe(503)
    expect(res.body).toEqual({ message: MAIL_QUOTA_REACHED, data: null })
    expect(sent).toHaveLength(0)
    expect(await User.countDocuments({ email: alice.email })).toBe(0)
  })

  it('refuses a resend with 503 once today’s emails are used up, and keeps the existing link', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    const first = lastToken()
    await ageLink(alice.email, 2 * MINUTE)
    await MailCount.deleteMany({})
    await spendToday()

    const res = await request(app).post('/api/auth/resend-confirmation').send({ email: alice.email })
    expect(res.status).toBe(503)
    expect(res.body.message).toBe(MAIL_QUOTA_REACHED)
    expect(sent).toHaveLength(1)
    await request(app).post('/api/auth/confirm-email').send({ token: first, password: alice.password }).expect(200)
  })
})

describe('login, logout and /me', () => {
  it('logs in with a cookie, logs out with 204, and /me then has no user', async () => {
    const app = makeApp()
    await confirmedAccount(app)

    const agent = request.agent(app)
    const login = await agent
      .post('/api/auth/login')
      .send({ email: alice.email, password: alice.password })
    expect(login.status).toBe(200)
    expect(login.body.data).toMatchObject({ email: alice.email, displayName: 'Alice' })
    expect(login.body.data.passwordHash).toBeUndefined()
    expect(sessionCookie(login)).toBeDefined()
    expect((await agent.get('/api/auth/me')).status).toBe(200)

    const logout = await agent.post('/api/auth/logout')
    expect(logout.status).toBe(204)
    expect(sessionCookie(logout)).toMatch(/Expires=Thu, 01 Jan 1970/)

    const me = await agent.get('/api/auth/me')
    expect(me.status).toBe(200)
    expect(me.body.data).toBeNull()
  })

  it('accepts a login email in a different case', async () => {
    const app = makeApp()
    await confirmedAccount(app)
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: ' ALICE@example.com ', password: alice.password })
    expect(res.status).toBe(200)
  })

  it('returns identical 401 bodies for an unknown email and a wrong password', async () => {
    const app = makeApp()
    await confirmedAccount(app)
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: alice.password })
    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email: alice.email, password: 'wrong password' })
    expect(unknown.status).toBe(401)
    expect(wrong.status).toBe(401)
    expect(unknown.body).toEqual(wrong.body)
    expect(unknown.body.data).toBeNull()
    expect(sessionCookie(unknown)).toBeUndefined()
  })

  it('answers an unconfirmed account 403 with the same body for the right and a wrong password (AE2)', async () => {
    const app = makeApp()
    await request(app).post('/api/auth/signup').send(alice).expect(201)
    const right = await request(app).post('/api/auth/login').send({ email: alice.email, password: alice.password })
    const wrong = await request(app).post('/api/auth/login').send({ email: alice.email, password: 'wrong password' })
    expect(right.status).toBe(403)
    expect(right.body).toEqual({ message: EMAIL_NOT_CONFIRMED, data: null })
    expect(wrong.status).toBe(403)
    expect(wrong.body).toEqual(right.body)
    expect(sessionCookie(right)).toBeUndefined()
    expect(sessionCookie(wrong)).toBeUndefined()
  })

  it('signs in accounts from before confirmation existed, with no confirmation step (AE4)', async () => {
    const app = makeApp()
    const passwordHash = await bcrypt.hash(alice.password, 4)
    const now = new Date()
    // A raw insert, as documents created before the field existed are stored.
    await User.collection.insertOne({
      email: 'legacy@example.com', displayName: 'Legacy', passwordHash, skills: [], friendIds: [], createdAt: now, updatedAt: now,
    })
    await User.create({ email: 'seeded@example.com', displayName: 'Seeded', passwordHash })

    for (const email of ['legacy@example.com', 'seeded@example.com']) {
      const agent = request.agent(app)
      await agent.post('/api/auth/login').send({ email, password: alice.password }).expect(200)
      expect((await agent.get('/api/private')).status).toBe(200)
    }
  })

  it('updates the signed-in user skills, deduplicated, and persists them', async () => {
    const app = makeApp()
    const agent = request.agent(app)
    await confirmedAccount(app, agent, { ...alice, skills: ['Drums'] })
    const res = await agent.patch('/api/auth/me').send({ skills: ['Guitar', 'Bass', 'Guitar'] })
    expect(res.status).toBe(200)
    expect(res.body.data.skills).toEqual(['Guitar', 'Bass'])
    expect(res.body.data.email).toBe(alice.email)
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/)
    const me = await agent.get('/api/auth/me')
    expect(me.body.data.skills).toEqual(['Guitar', 'Bass'])
  })

  it.each([
    ['an unknown skill', { skills: ['Kazoo-ish'] }],
    ['an empty list', { skills: [] }],
    ['a non-array', { skills: 'Guitar' }],
    ['a missing field', {}],
  ])('rejects a skills update with %s and keeps the old skills', async (_label, body) => {
    const app = makeApp()
    const agent = request.agent(app)
    await confirmedAccount(app, agent, { ...alice, skills: ['Drums'] })
    const res = await agent.patch('/api/auth/me').send(body)
    expect(res.status).toBe(400)
    expect((await agent.get('/api/auth/me')).body.data.skills).toEqual(['Drums'])
  })

  it('returns 401 from PATCH /me when signed out', async () => {
    const res = await request(makeApp()).patch('/api/auth/me').send({ skills: ['Guitar'] })
    expect(res.status).toBe(401)
    expect(res.body.data).toBeNull()
  })

  it('answers GET /me without a cookie with 200 and no user, so a signed-out page load logs no error', async () => {
    const res = await request(makeApp()).get('/api/auth/me')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ message: 'Not signed in', data: null })
  })

  it('returns 429 envelope on the 11th login attempt for one IP and email', async () => {
    const app = makeApp()
    const attempt = (email: string) =>
      request(app).post('/api/auth/login').send({ email, password: 'wrong password' })
    for (let i = 0; i < 10; i++) expect((await attempt(alice.email)).status).toBe(401)

    const limited = await attempt(alice.email)
    expect(limited.status).toBe(429)
    expect(limited.body.data).toBeNull()
    expect(typeof limited.body.message).toBe('string')
    expect(limited.headers['ratelimit']).toBeDefined()

    // The key is IP + email: same email in another case is the same key,
    // a different email from the same IP is not.
    expect((await attempt('ALICE@example.com')).status).toBe(429)
    expect((await attempt('bob@example.com')).status).toBe(401)
  })

  it('regenerates the session ID on login', async () => {
    const app = makeApp()
    const agent = request.agent(app)
    const confirm = await confirmedAccount(app, agent)
    const before = cookieValue(sessionCookie(confirm))
    const login = await agent
      .post('/api/auth/login')
      .send({ email: alice.email, password: alice.password })
    const after = cookieValue(sessionCookie(login))
    expect(before).toBeDefined()
    expect(after).toBeDefined()
    expect(after).not.toBe(before)
    // Only the new session survives.
    expect(await mongoose.connection.db!.collection('sessions').countDocuments()).toBe(1)
  })
})

describe('requireAuth', () => {
  it('returns 401 without a cookie', async () => {
    const res = await request(makeApp()).get('/api/private')
    expect(res.status).toBe(401)
    expect(res.body.data).toBeNull()
  })

  it('attaches req.user for a signed-in request', async () => {
    const app = makeApp()
    const agent = request.agent(app)
    const confirm = await confirmedAccount(app, agent)
    const res = await agent.get('/api/private')
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ userId: confirm.body.data.id })
  })

  it('returns 401 when the session user no longer exists', async () => {
    const app = makeApp()
    const agent = request.agent(app)
    await confirmedAccount(app, agent)
    await User.deleteMany({})
    expect((await agent.get('/api/private')).status).toBe(401)
    const me = await agent.get('/api/auth/me')
    expect(me.status).toBe(200)
    expect(me.body.data).toBeNull()
    expect((await agent.patch('/api/auth/me').send({ skills: ['Guitar'] })).status).toBe(401)
  })

  it('treats a session that names an unconfirmed account as signed out', async () => {
    const app = makeApp()
    const agent = request.agent(app)
    await confirmedAccount(app, agent)
    await User.collection.updateOne({ email: alice.email }, { $set: { emailConfirmed: false } })
    expect((await agent.get('/api/private')).status).toBe(401)
    expect((await agent.get('/api/auth/me')).body.data).toBeNull()
  })
})

describe('CSRF defenses', () => {
  it('rejects logout with a foreign Origin with 403', async () => {
    const res = await request(makeApp())
      .post('/api/auth/logout')
      .set('Origin', 'https://evil.example')
    expect(res.status).toBe(403)
    expect(res.body.data).toBeNull()
  })

  it('rejects signup with a foreign Origin with 403 and creates no user', async () => {
    const res = await request(makeApp())
      .post('/api/auth/signup')
      .set('Origin', 'https://evil.example')
      .send(alice)
    expect(res.status).toBe(403)
    expect(await User.countDocuments()).toBe(0)
  })

  it('allows the configured app origin', async () => {
    const res = await request(makeApp()).post('/api/auth/logout').set('Origin', APP_ORIGIN)
    expect(res.status).toBe(204)
  })

  it.each([
    ['text/plain', JSON.stringify(alice)],
    ['application/x-www-form-urlencoded', 'email=a%40b.co&password=12345678&displayName=A'],
  ])('rejects a %s body with 415', async (type, body) => {
    const res = await request(makeApp())
      .post('/api/auth/signup')
      .set('Content-Type', type)
      .send(body)
    expect(res.status).toBe(415)
    expect(res.body.data).toBeNull()
    expect(await User.countDocuments()).toBe(0)
  })
})

describe('session cookie in production', () => {
  it('is Secure behind a TLS-terminating proxy', async () => {
    const prodConfig = loadConfig({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://unused.example/chorus',
      SESSION_SECRET: 'x'.repeat(32),
      APP_ORIGIN,
      S3_BUCKET: 'chorus-audio',
      AWS_REGION: 'us-east-2',
      RESEND_API_KEY: 're_test_key',
      MAIL_FROM: 'Exquisite Chorus <no-reply@mail.chorus.example>',
      APP_URL: APP_ORIGIN,
    })
    const app = createApp(prodConfig, { clientDist: null, bcryptRounds: 4, mailer: capturingMailer })
    await request(app).post('/api/auth/signup').set('X-Forwarded-Proto', 'https').send(alice).expect(201)
    const res = await request(app)
      .post('/api/auth/confirm-email')
      .set('X-Forwarded-Proto', 'https')
      .send({ token: lastToken(), password: alice.password })
    expect(res.status).toBe(200)
    expect(sessionCookie(res)).toMatch(/Secure/)
  })
})
