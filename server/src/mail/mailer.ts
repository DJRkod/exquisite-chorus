// Outgoing mail sits behind one small interface, so another provider can
// replace Resend without touching the routes that send mail. Resend is called
// over its HTTP API with the built-in fetch; no SDK.
import type { Config } from '../config.js'

export interface MailMessage {
  to: string
  subject: string
  text: string
  html: string
}

export interface Mailer {
  send(message: MailMessage): Promise<void>
}

const RESEND_URL = 'https://api.resend.com/emails'
const SEND_TIMEOUT_MS = 10_000

/** Reads Resend's error message from a failed answer, if it sent one. */
async function resendError(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json()
    if (typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string') {
      return body.message
    }
  } catch {
    // Not JSON; the status alone has to do.
  }
  return res.statusText
}

/** Sends through Resend. Errors carry Resend's status and message, never the key. */
export function resendMailer(apiKey: string, from: string): Mailer {
  return {
    async send({ to, subject, text, html }) {
      const res = await fetch(RESEND_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to, subject, text, html }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      })
      if (!res.ok) throw new Error(`Resend answered ${res.status}: ${await resendError(res)}`)
    },
  }
}

/** Local development without a key: the message, links included, goes to the server log. */
export const logMailer: Mailer = {
  async send({ to, subject, text }) {
    console.info(`[mail] To: ${to}\n[mail] Subject: ${subject}\n${text}`)
  },
}

/** Tests without a key: nothing is sent or printed. */
const noopMailer: Mailer = {
  async send() {},
}

export function mailerFor(config: Config): Mailer {
  const { resendApiKey, from } = config.mail
  if (resendApiKey && from) return resendMailer(resendApiKey, from)
  return config.nodeEnv === 'development' ? logMailer : noopMailer
}
