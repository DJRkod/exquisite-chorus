// /api/auth: sign up, confirm the email, sign in, sign out, and the current user.
import { createHash, randomBytes } from 'node:crypto'
import type { PublicUser, SignInRequest, SignUpRequest, SignUpResponse, Skill } from '@exquisite-chorus/shared'
import {
  CHECK_YOUR_EMAIL,
  CONFIRM_LINK_EXPIRED,
  CONFIRM_LINK_INVALID,
  CONFIRM_LINK_USED,
  CONFIRMATION_RESENT,
  EMAIL_NOT_CONFIRMED,
  MAIL_QUOTA_REACHED,
} from '@exquisite-chorus/shared/messages'
import { fitsChars, visibleText } from '@exquisite-chorus/shared/text'
import { SKILLS } from '@exquisite-chorus/shared/vocabulary'
import bcrypt from 'bcryptjs'
import { Router, type Request, type Response } from 'express'
import { ipKeyGenerator, MemoryStore, rateLimit, type Options } from 'express-rate-limit'
import type { Config } from '../config.js'
import { field, HttpError, isRecord, respond } from '../http.js'
import { confirmationEmail } from '../mail/confirmationEmail.js'
import type { Mailer } from '../mail/mailer.js'
import { mailQuotaSpent, takeMailSlot } from '../mail/quota.js'
import { keptNotes, parseSkillNotes } from '../notes.js'
import { NOT_SIGNED_IN, PRIVATE_FIELDS_HIDDEN, requireAuth, sessionUser } from './guards.js'
import { sessionCookieOptions, SESSION_COOKIE } from './session.js'
import { DISPLAY_NAME_MAX, toPublicUser, User, type EmailConfirmation } from './user.model.js'

export const DEFAULT_BCRYPT_ROUNDS = 12
export const INVALID_CREDENTIALS = 'Invalid email or password'

const PASSWORD_MIN = 8
const PASSWORD_MAX = 128
const EMAIL_MAX = 254
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RATE_WINDOW_MS = 15 * 60 * 1000
const LOGIN_LIMIT = 10
const SIGNUP_LIMIT = 30
/** Wrong confirm attempts allowed per link, and per IP across links. */
const CONFIRM_TOKEN_LIMIT = 10
const CONFIRM_IP_LIMIT = 30
/** Resends allowed per IP and address (or link), and per IP across addresses. */
const RESEND_LIMIT = 5
const RESEND_IP_LIMIT = 20
/** Confirmation emails one IP can cause per window, by sign-up and resend together. */
const MAIL_IP_LIMIT = 20

const LINK_LIFETIME_MS = 24 * 60 * 60 * 1000
/** At most one confirmation email per account per minute, however it was asked for. */
const RESEND_COOLDOWN_MS = 60 * 1000
/** 32 random bytes in base64url. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/

export interface AuthRouterOptions {
  /** bcrypt cost factor; tests lower it for speed. */
  bcryptRounds?: number
  mailer: Mailer
}

function normalizeEmail(raw: unknown): string | undefined {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : undefined
}

function parseSkills(raw: unknown): Skill[] | undefined {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) throw new HttpError(400, 'Skills must be a list from the skill picker')
  const known = SKILLS as readonly string[]
  const skills = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string' || !known.includes(item)) {
      throw new HttpError(400, 'Skills must be chosen from the list of instruments and studio skills')
    }
    skills.add(item)
  }
  return [...skills] as Skill[]
}

function parseSignUp(body: unknown): SignUpRequest {
  const email = normalizeEmail(field(body, 'email'))
  const password = field(body, 'password')
  const rawName = field(body, 'displayName')
  const displayName = typeof rawName === 'string' ? visibleText(rawName) : ''
  const skills = parseSkills(field(body, 'skills'))
  const skillNotes = parseSkillNotes(field(body, 'skillNotes'), skills ?? [], 'skillNotes')

  if (!email || email.length > EMAIL_MAX || !EMAIL_SHAPE.test(email)) {
    throw new HttpError(400, 'Enter a valid email address')
  }
  if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new HttpError(400, `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`)
  }
  if (!displayName || !fitsChars(displayName, DISPLAY_NAME_MAX)) {
    throw new HttpError(400, `Display name must be 1 to ${DISPLAY_NAME_MAX} characters`)
  }
  return {
    email,
    password,
    displayName,
    ...(skills === undefined ? {} : { skills }),
    ...(skillNotes === undefined ? {} : { skillNotes }),
  }
}

function parseSignIn(body: unknown): SignInRequest {
  const email = normalizeEmail(field(body, 'email'))
  const password = field(body, 'password')
  if (!email || typeof password !== 'string' || password.length === 0) {
    throw new HttpError(400, 'Email and password are required')
  }
  return { email, password }
}

/** Promisifies a session method that takes a single error-first callback. */
function viaCallback(fn: (callback: (err: unknown) => void) => unknown): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    fn((err: unknown) => (err ? reject(err) : resolve()))
  })
}

/** Starts a fresh session (new ID, defeating fixation) for the given user. */
async function signIn(req: Request, userId: string): Promise<void> {
  await viaCallback((cb) => req.session.regenerate(cb))
  req.session.userId = userId
  await viaCallback((cb) => req.session.save(cb))
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url')
}

/** A new link's token (sent, never stored) and what the account stores about it. */
function newConfirmation(): { token: string; confirmation: EmailConfirmation } {
  const token = randomBytes(32).toString('base64url')
  const now = Date.now()
  return {
    token,
    confirmation: { tokenHash: hashToken(token), expiresAt: new Date(now + LINK_LIFETIME_MS), sentAt: new Date(now) },
  }
}

/** The body's token when it has the shape of one; anything else can't match a link. */
function bodyToken(body: unknown): string | undefined {
  const token = field(body, 'token')
  return typeof token === 'string' && TOKEN_SHAPE.test(token) ? token : undefined
}

/** Rate-limit key part for a request that names a link: its hash, so raw tokens stay out of memory. */
function tokenKey(body: unknown): string {
  const token = field(body, 'token')
  return typeof token === 'string' ? hashToken(token) : ''
}

function limiterOptions(limit: number): Partial<Options> {
  return {
    windowMs: RATE_WINDOW_MS,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => {
      respond(res, 429, 'Too many attempts. Try again in a few minutes.')
    },
  }
}

export function authRouter(config: Config, options: AuthRouterOptions): Router {
  const rounds = options.bcryptRounds ?? DEFAULT_BCRYPT_ROUNDS
  const { mailer } = options
  const cookieOptions = sessionCookieOptions(config)
  // Compared against when the email is unknown, so both failure paths do the
  // same bcrypt work and take about the same time.
  let dummyHash: Promise<string> | undefined
  const timingHash = () => (dummyHash ??= bcrypt.hash('timing-equalizer', rounds))

  // Limiters live per router, so every app (and every test) has its own store.
  const ip = (req: Request) => ipKeyGenerator(req.ip ?? '')
  const loginLimiter = rateLimit({
    ...limiterOptions(LOGIN_LIMIT),
    keyGenerator: (req) => `${ip(req)}|${normalizeEmail(field(req.body, 'email')) ?? ''}`,
  })
  const signupLimiter = rateLimit(limiterOptions(SIGNUP_LIMIT))
  // Confirming asks for the password, so wrong attempts are limited like
  // sign-in: per link from any IP, and per IP across links. Successful
  // confirms don't count, so a crowd confirming from one network isn't limited.
  const confirmTokenLimiter = rateLimit({
    ...limiterOptions(CONFIRM_TOKEN_LIMIT),
    skipSuccessfulRequests: true,
    keyGenerator: (req) => tokenKey(req.body),
  })
  const confirmIpLimiter = rateLimit({ ...limiterOptions(CONFIRM_IP_LIMIT), skipSuccessfulRequests: true })
  const resendLimiter = rateLimit({
    ...limiterOptions(RESEND_LIMIT),
    keyGenerator: (req) => `${ip(req)}|${normalizeEmail(field(req.body, 'email')) ?? ''}|${tokenKey(req.body)}`,
  })
  // Bounds how much mail one IP can trigger across many addresses.
  const resendIpLimiter = rateLimit(limiterOptions(RESEND_IP_LIMIT))

  // Counts emails actually sent, not requests, so sign-up keeps its own
  // higher limit while the mail one network can cause (and the provider's
  // sending quota it spends) stays bounded.
  const mailSends = new MemoryStore()
  mailSends.init({ windowMs: RATE_WINDOW_MS } as Options)

  /**
   * Emails a confirmation link, unless this IP has used up its email budget.
   * Neither case is reported to the caller, whose answer must not change: a
   * failure is logged (never the token), and the page offers a resend.
   */
  async function sendConfirmation(req: Request, to: string, token: string): Promise<void> {
    if ((await mailSends.increment(ip(req))).totalHits > MAIL_IP_LIMIT) {
      console.warn('Confirmation email not sent: this network reached its email limit')
      return
    }
    if (!(await takeMailSlot())) {
      console.warn('Confirmation email not sent: the daily or monthly email allowance is used up')
      return
    }
    try {
      await mailer.send(confirmationEmail(to, `${config.mail.appUrl}/confirm-email?token=${token}`))
    } catch (err) {
      console.error('Could not send a confirmation email:', err instanceof Error ? err.message : err)
    }
  }

  /** Why a token can't confirm: its account is already confirmed, its link expired, or it matches nothing. */
  async function linkProblem(tokenHash: string): Promise<HttpError> {
    const owner = await User.findOne({ 'emailConfirmation.tokenHash': tokenHash }, { emailConfirmed: 1, emailConfirmation: 1 }).lean()
    if (owner && owner.emailConfirmed !== false) return new HttpError(409, CONFIRM_LINK_USED)
    if (owner && owner.emailConfirmation!.expiresAt.getTime() <= Date.now()) return new HttpError(410, CONFIRM_LINK_EXPIRED)
    return new HttpError(400, CONFIRM_LINK_INVALID)
  }

  const router = Router()

  // Creates the account unconfirmed and emails a link; no session until the
  // link is used. Whoever controls the inbox ends up with the address: a new
  // sign-up replaces an unconfirmed account (which never had a session, so
  // owns nothing). The replacement gets a new _id, so the old link matches
  // nothing. It inherits a recent send time, so repeated sign-ups can't get
  // around the one-email-a-minute cooldown.
  router.post('/auth/signup', signupLimiter, async (req, res) => {
    const input = parseSignUp(req.body)
    // Checked before anything changes, so a refused sign-up leaves no account
    // behind and can simply be tried again tomorrow. It says nothing about
    // any account, so it reveals nothing.
    if (await mailQuotaSpent()) throw new HttpError(503, MAIL_QUOTA_REACHED)
    const passwordHash = await bcrypt.hash(input.password, rounds)
    const replaced = await User.findOneAndDelete({ email: input.email, emailConfirmed: false }, { projection: { emailConfirmation: 1 } })
    const lastSent = replaced?.emailConfirmation?.sentAt
    const coolingDown = lastSent !== undefined && Date.now() - lastSent.getTime() < RESEND_COOLDOWN_MS
    const { token, confirmation } = newConfirmation()
    if (coolingDown) confirmation.sentAt = lastSent
    try {
      await User.create({
        email: input.email,
        displayName: input.displayName,
        passwordHash,
        ...(input.skills === undefined ? {} : { skills: input.skills }),
        ...(input.skillNotes === undefined ? {} : { skillNotes: input.skillNotes }),
        emailConfirmed: false,
        emailConfirmation: confirmation,
      })
    } catch (err) {
      if (isRecord(err) && err.code === 11000) {
        throw new HttpError(409, 'An account with that email already exists')
      }
      throw err
    }
    if (!coolingDown) await sendConfirmation(req, input.email, token)
    respond<SignUpResponse>(res, 201, CHECK_YOUR_EMAIL, { email: input.email })
  })

  // The link alone never confirms: the password chosen at sign-up must match,
  // so someone who signed up with another person's address can't get a
  // confirmed account when the real owner clicks. A wrong password gets the
  // same answer as an unknown link.
  router.post('/auth/confirm-email', confirmTokenLimiter, confirmIpLimiter, async (req, res) => {
    const token = bodyToken(req.body)
    const password = field(req.body, 'password')
    if (!token || typeof password !== 'string') throw new HttpError(400, CONFIRM_LINK_INVALID)
    const tokenHash = hashToken(token)
    const pending = { 'emailConfirmation.tokenHash': tokenHash, emailConfirmed: false }
    const user = await User.findOne({ ...pending, 'emailConfirmation.expiresAt': { $gt: new Date() } })
    const valid = await bcrypt.compare(password, user?.passwordHash ?? (await timingHash()))
    if (!user) throw await linkProblem(tokenHash)
    if (!valid) throw new HttpError(400, CONFIRM_LINK_INVALID)
    // Conditional, so of two requests racing on one link only one confirms.
    const confirmed = await User.findOneAndUpdate(
      { _id: user._id, ...pending },
      { $set: { emailConfirmed: true } },
      { new: true },
    )
    if (!confirmed) throw await linkProblem(tokenHash)
    await signIn(req, confirmed.id)
    respond<PublicUser>(res, 200, 'Email confirmed', toPublicUser(confirmed))
  })

  // Always the same 200, so it never reveals whether an address has an
  // account. A new link replaces the old one, at most once a minute per
  // account. `{ token }` lets an expired link ask for a new one without the
  // address; the mail still goes only to the account's own address.
  router.post('/auth/resend-confirmation', resendIpLimiter, resendLimiter, async (req, res) => {
    const token = bodyToken(req.body)
    const email = normalizeEmail(field(req.body, 'email'))
    if (!token && !email) throw new HttpError(400, 'Enter your email address')
    if (await mailQuotaSpent()) throw new HttpError(503, MAIL_QUOTA_REACHED)
    const { token: fresh, confirmation } = newConfirmation()
    const user = await User.findOneAndUpdate(
      {
        ...(token ? { 'emailConfirmation.tokenHash': hashToken(token) } : { email }),
        emailConfirmed: false,
        'emailConfirmation.sentAt': { $lte: new Date(Date.now() - RESEND_COOLDOWN_MS) },
      },
      { $set: { emailConfirmation: confirmation } },
      { projection: { email: 1 } },
    )
    if (user) await sendConfirmation(req, user.email, fresh)
    respond(res, 200, CONFIRMATION_RESENT)
  })

  router.post('/auth/login', loginLimiter, async (req, res) => {
    const input = parseSignIn(req.body)
    const user = await User.findOne({ email: input.email })
    const valid = await bcrypt.compare(input.password, user?.passwordHash ?? (await timingHash()))
    // Checked after the password comparison and whatever its result, so the
    // answer doesn't reveal whether the password was right.
    if (user?.emailConfirmed === false) throw new HttpError(403, EMAIL_NOT_CONFIRMED)
    if (!user || !valid) throw new HttpError(401, INVALID_CREDENTIALS)
    await signIn(req, user.id)
    respond<PublicUser>(res, 200, 'Signed in', toPublicUser(user))
  })

  router.post('/auth/logout', async (req, res) => {
    await viaCallback((cb) => req.session.destroy(cb))
    res.clearCookie(SESSION_COOKIE, cookieOptions)
    res.status(204).end()
  })

  // Asked on every page load, so "nobody signed in" is an answer, not an
  // error (a 401 here would log a console error for every visitor). It
  // reveals nothing and authorises nothing; data routes still use requireAuth.
  router.get('/auth/me', async (req, res) => {
    const user = await sessionUser(req)
    if (!user) {
      respond<PublicUser | null>(res, 200, NOT_SIGNED_IN, null)
      return
    }
    respond<PublicUser>(res, 200, 'OK', toPublicUser(user))
  })

  router.patch('/auth/me', requireAuth, async (req, res) => {
    const skills = parseSkills(field(req.body, 'skills'))
    if (skills === undefined || skills.length === 0) {
      throw new HttpError(400, 'Choose at least one instrument or studio skill')
    }
    const sent = parseSkillNotes(field(req.body, 'skillNotes'), skills, 'skillNotes')
    const user = req.user!
    // A sent set replaces every description; otherwise kept entries keep theirs.
    const notes = sent ?? keptNotes(user.skillNotes, skills)
    // One update rather than user.save(): saving a loaded account that still
    // holds a single-string description would lose it (see notes.ts).
    const updated = await User.findOneAndUpdate(
      { _id: user._id },
      Object.keys(notes).length ? { $set: { skills, skillNotes: notes } } : { $set: { skills }, $unset: { skillNotes: 1 } },
      { returnDocument: 'after', runValidators: true },
    ).select(PRIVATE_FIELDS_HIDDEN)
    if (!updated) throw new HttpError(401, NOT_SIGNED_IN)
    respond<PublicUser>(res, 200, 'Skills updated', toPublicUser(updated))
  })

  return router
}
