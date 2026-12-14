// Parses and validates environment variables into a typed config object.
// In production, missing or weak settings stop the server at startup; in
// development and test, sensible local defaults apply.

export type NodeEnv = 'development' | 'test' | 'production'

export interface Config {
  nodeEnv: NodeEnv
  port: number
  mongodbUri: string
  sessionSecret: string
  /** Allowed browser origins, from comma-separated APP_ORIGIN. */
  appOrigins: string[]
  /** Number of reverse-proxy hops to trust, or false. Never `true`. */
  trustProxy: number | false
  /**
   * The one origin the site answers on, from CANONICAL_ORIGIN, e.g.
   * `https://exquisitechorus.com`. Requests for any other host are redirected
   * there. Undefined (the default) means no redirect.
   */
  canonicalOrigin?: string
  aws: {
    region: string
    bucket: string
    accessKeyId?: string
    secretAccessKey?: string
  }
  /** `https://<bucket>.s3.<region>.amazonaws.com`, or undefined without a bucket. */
  s3Origin?: string
  mail: {
    /** Resend sending key. Without one, mail is logged (development) or dropped (test). */
    resendApiKey?: string
    /** Sender, e.g. `Exquisite Chorus <no-reply@mail.exquisitechorus.com>`. */
    from?: string
    /** Site address that emailed links open, without a trailing slash. */
    appUrl: string
  }
}

type Env = Record<string, string | undefined>

const MIN_SECRET_LENGTH = 32

function value(env: Env, name: string): string | undefined {
  const raw = env[name]?.trim()
  return raw ? raw : undefined
}

function parseNodeEnv(raw: string | undefined): NodeEnv {
  if (raw === undefined) return 'development'
  if (raw === 'development' || raw === 'test' || raw === 'production') return raw
  throw new Error(`NODE_ENV must be development, test or production (got "${raw}")`)
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined) return 3000
  const port = Number(raw)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be an integer from 0 to 65535 (got "${raw}")`)
  }
  return port
}

function parseTrustProxy(raw: string | undefined, nodeEnv: NodeEnv): number | false {
  // On Render a request passes three proxies (measured 2026-12-06, #50), so the
  // visitor's address is three hops back. Fewer would key rate limits on a proxy.
  if (raw === undefined) return nodeEnv === 'production' ? 3 : false
  if (raw === 'false') return false
  if (!/^\d+$/.test(raw)) {
    throw new Error(`TRUST_PROXY must be a number of proxy hops or "false" (got "${raw}")`)
  }
  const hops = Number(raw)
  return hops === 0 ? false : hops
}

function parseAppUrl(raw: string): string {
  let url: URL | undefined
  try {
    url = new URL(raw)
  } catch {
    url = undefined
  }
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    throw new Error(`APP_URL must be an http or https address (got "${raw}")`)
  }
  return raw.replace(/\/+$/, '')
}

function parseCanonicalOrigin(raw: string | undefined, appOrigins: string[]): string | undefined {
  if (raw === undefined) return undefined
  let url: URL | undefined
  try {
    url = new URL(raw)
  } catch {
    url = undefined
  }
  // Only an origin: a path, query or fragment would be dropped from every
  // redirect without anyone noticing.
  if (
    !url ||
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== '' ||
    url.username !== '' ||
    url.password !== ''
  ) {
    throw new Error(`CANONICAL_ORIGIN must be an http or https origin with no path, like https://example.com (got "${raw}")`)
  }
  // Redirecting to an origin the CSRF check rejects would break every form.
  if (!appOrigins.includes(url.origin)) {
    throw new Error(`CANONICAL_ORIGIN (${url.origin}) must also be listed in APP_ORIGIN`)
  }
  return url.origin
}

export interface LoadConfigOptions {
  /**
   * Also require the mail settings in production. Only the web server sends
   * mail, so only it passes this; scripts that load .env.production (seeding,
   * conversions, backfills) run without them.
   */
  requireMail?: boolean
}

const MAIL_SETTINGS = ['RESEND_API_KEY', 'MAIL_FROM', 'APP_URL']

export function loadConfig(env: Env, { requireMail = false }: LoadConfigOptions = {}): Config {
  const nodeEnv = parseNodeEnv(value(env, 'NODE_ENV'))
  const production = nodeEnv === 'production'

  if (production) {
    const required = [
      'MONGODB_URI',
      'SESSION_SECRET',
      'APP_ORIGIN',
      'S3_BUCKET',
      'AWS_REGION',
      ...(requireMail ? MAIL_SETTINGS : []),
    ]
    const missing = required.filter((name) => value(env, name) === undefined)
    if (missing.length > 0) {
      throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
    }
  }

  const sessionSecret = value(env, 'SESSION_SECRET') ?? 'dev-only-session-secret-not-for-production'
  if (production && sessionSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(`SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters in production`)
  }

  const appOrigins = (value(env, 'APP_ORIGIN') ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0)

  const resendApiKey = value(env, 'RESEND_API_KEY')
  const from = value(env, 'MAIL_FROM')
  if (resendApiKey && !from) throw new Error('MAIL_FROM is required when RESEND_API_KEY is set')
  const appUrl = parseAppUrl(value(env, 'APP_URL') ?? appOrigins[0] ?? 'http://localhost:5173')

  const region = value(env, 'AWS_REGION') ?? 'us-east-2'
  const bucket = value(env, 'S3_BUCKET') ?? ''

  return {
    nodeEnv,
    port: parsePort(value(env, 'PORT')),
    mongodbUri: value(env, 'MONGODB_URI') ?? 'mongodb://127.0.0.1:27017/exquisite-chorus',
    sessionSecret,
    appOrigins,
    trustProxy: parseTrustProxy(value(env, 'TRUST_PROXY'), nodeEnv),
    canonicalOrigin: parseCanonicalOrigin(value(env, 'CANONICAL_ORIGIN'), appOrigins),
    aws: {
      region,
      bucket,
      accessKeyId: value(env, 'AWS_ACCESS_KEY_ID'),
      secretAccessKey: value(env, 'AWS_SECRET_ACCESS_KEY'),
    },
    s3Origin: bucket ? `https://${bucket}.s3.${region}.amazonaws.com` : undefined,
    mail: { resendApiKey, from, appUrl },
  }
}
