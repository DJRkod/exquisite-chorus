import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.js'

const productionEnv = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://db.example/chorus',
  SESSION_SECRET: 'x'.repeat(32),
  APP_ORIGIN: 'https://chorus.example',
  S3_BUCKET: 'chorus-audio',
  AWS_REGION: 'us-east-2',
  RESEND_API_KEY: 're_test_key',
  MAIL_FROM: 'Exquisite Chorus <no-reply@mail.chorus.example>',
  APP_URL: 'https://chorus.example/',
}

describe('loadConfig mail settings', () => {
  it.each(['RESEND_API_KEY', 'MAIL_FROM', 'APP_URL'])('throws in production when %s is missing', (name) => {
    const env: Record<string, string | undefined> = { ...productionEnv }
    delete env[name]
    expect(() => loadConfig(env)).toThrow(new RegExp(name))
  })

  it('names every missing mail variable at once', () => {
    const env: Record<string, string | undefined> = { ...productionEnv }
    delete env.RESEND_API_KEY
    delete env.MAIL_FROM
    delete env.APP_URL
    expect(() => loadConfig(env)).toThrow(/RESEND_API_KEY, MAIL_FROM, APP_URL/)
  })

  it('loads the production mail settings with the trailing slash removed from APP_URL', () => {
    expect(loadConfig(productionEnv).mail).toEqual({
      resendApiKey: 're_test_key',
      from: 'Exquisite Chorus <no-reply@mail.chorus.example>',
      appUrl: 'https://chorus.example',
    })
  })

  it.each(['not a url', 'ftp://x'])('rejects an APP_URL of %s', (url) => {
    expect(() => loadConfig({ ...productionEnv, APP_URL: url })).toThrow(/APP_URL/)
  })

  it('defaults the link address to the first APP_ORIGIN outside production, with no key', () => {
    const config = loadConfig({ APP_ORIGIN: 'http://localhost:5180, http://127.0.0.1:5180' })
    expect(config.mail).toEqual({ resendApiKey: undefined, from: undefined, appUrl: 'http://localhost:5180' })
  })

  it('throws in development when a key is set without MAIL_FROM', () => {
    expect(() => loadConfig({ RESEND_API_KEY: 're_test_key' })).toThrow(/MAIL_FROM/)
  })
})
