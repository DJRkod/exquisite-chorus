import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../src/config.js'
import { confirmationEmail } from '../src/mail/confirmationEmail.js'
import { logMailer, mailerFor, resendMailer } from '../src/mail/mailer.js'

const KEY = 're_secret_key_123'
const FROM = 'Exquisite Chorus <no-reply@mail.chorus.example>'
const message = { to: 'jo@example.org', subject: 'Hello', text: 'plain body', html: '<p>html body</p>' }

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => {
    if (response instanceof Error) throw response
    return response
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('resendMailer', () => {
  it('POSTs the message to Resend with the key as a Bearer token and only the message fields', async () => {
    const fetchMock = stubFetch(new Response(JSON.stringify({ id: 'abc' }), { status: 200 }))
    await resendMailer(KEY, FROM).send(message)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer ${KEY}`)
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json')
    expect(JSON.parse(init.body as string)).toEqual({
      from: FROM,
      to: 'jo@example.org',
      subject: 'Hello',
      text: 'plain body',
      html: '<p>html body</p>',
    })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('rejects on a 422 with Resend’s message and without the key', async () => {
    stubFetch(new Response(JSON.stringify({ name: 'validation_error', message: 'Invalid `to` field' }), { status: 422 }))
    const error = await resendMailer(KEY, FROM).send(message).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(Error)
    expect(String((error as Error).message)).toMatch(/422/)
    expect(String((error as Error).message)).toMatch(/Invalid `to` field/)
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(KEY)
  })

  it('rejects when the request times out', async () => {
    stubFetch(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
    await expect(resendMailer(KEY, FROM).send(message)).rejects.toThrow(/timeout/i)
  })
})

describe('logMailer', () => {
  it('writes the message, link included, to the server log', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    await logMailer.send(confirmationEmail('jo@example.org', 'http://localhost:5173/confirm-email?token=abc'))
    const logged = info.mock.calls.flat().join(' ')
    expect(logged).toContain('jo@example.org')
    expect(logged).toContain('http://localhost:5173/confirm-email?token=abc')
  })
})

describe('mailerFor', () => {
  it('sends through Resend when a key is set', async () => {
    const fetchMock = stubFetch(new Response('{}', { status: 200 }))
    await mailerFor(loadConfig({ NODE_ENV: 'test', RESEND_API_KEY: KEY, MAIL_FROM: FROM })).send(message)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('logs in development without a key', () => {
    expect(mailerFor(loadConfig({ NODE_ENV: 'development' }))).toBe(logMailer)
  })

  it('sends nothing and logs nothing in test without a key', async () => {
    const fetchMock = stubFetch(new Response('{}', { status: 200 }))
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    await mailerFor(loadConfig({ NODE_ENV: 'test' })).send(message)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(info).not.toHaveBeenCalled()
  })
})

describe('confirmationEmail', () => {
  const link = 'https://chorus.example/confirm-email?token=AbC-123_x'

  it('is addressed to the recipient and carries the link and the 24-hour expiry in both bodies', () => {
    const email = confirmationEmail('jo@example.org', link)
    expect(email.to).toBe('jo@example.org')
    expect(email.subject).toBe('Confirm your email for Exquisite Chorus')
    for (const body of [email.text, email.html]) {
      expect(body).toContain(link)
      expect(body).toContain('24 hours')
      expect(body).toContain('Exquisite Chorus')
    }
  })

  it('carries nothing that varies except the link: the same link gives the same bodies for any address', () => {
    const jo = confirmationEmail('jo@example.org', link)
    const sam = confirmationEmail('sam@example.net', link)
    expect(sam.text).toBe(jo.text)
    expect(sam.html).toBe(jo.html)
    expect(jo.text).not.toContain('jo@example.org')
  })
})
