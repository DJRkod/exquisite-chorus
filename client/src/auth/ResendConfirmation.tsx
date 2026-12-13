// "Send a new link", wherever a person may need another confirmation email:
// after sign-up, on a sign-in refused for an unconfirmed address, and on a
// confirmation link that expired or didn't work. Given an address or a token
// it sends that; given neither it asks for the address.
import { CONFIRMATION_RESENT } from '@exquisite-chorus/shared/messages'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { resendConfirmation } from '../api/client.ts'
import { errorMessage } from './errorMessage.ts'

/** The server sends at most one link a minute per account, so the button waits as long. */
const RESEND_WAIT_MS = 60_000

export default function ResendConfirmation({ email, token }: { email?: string; token?: string }) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const [sending, setSending] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setWaiting(false), RESEND_WAIT_MS)
    return () => clearTimeout(timer)
  }, [waiting])

  const asksForAddress = email === undefined && token === undefined

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSending(true)
    setNote(null)
    try {
      await resendConfirmation(token !== undefined ? { token } : { email: email ?? typed })
      setNote(CONFIRMATION_RESENT)
      setWaiting(true)
    } catch (err) {
      setNote(errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {asksForAddress && (
        <>
          <label htmlFor={`${id}-email`}>Email</label>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            required
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </>
      )}
      <button type="submit" className="btn" disabled={sending || waiting}>
        Send a new link
      </button>
      <p className="hint" role="status">
        {note}
      </p>
    </form>
  )
}
