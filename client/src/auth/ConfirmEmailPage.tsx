// Where the emailed link lands. Opening it sends nothing, so mail scanners
// that follow links can't use it up; the account is confirmed only when its
// password is entered here, and then the person is signed in.
import { CONFIRM_LINK_EXPIRED, CONFIRM_LINK_USED } from '@exquisite-chorus/shared/messages'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { errorMessage } from './errorMessage.ts'
import ResendConfirmation from './ResendConfirmation.tsx'
import { useAuth } from './useAuth.ts'

const INCOMPLETE_LINK = 'This link is incomplete. Open the whole link from the email, or get a new one.'

/** What went wrong with the last attempt; `retry` keeps the form, the others replace it. */
type Problem =
  | { kind: 'retry'; message: string; offerResend: boolean }
  | { kind: 'expired' }
  | { kind: 'used' }

function problemFor(err: unknown): Problem {
  if (err instanceof ApiError && err.status === 410) return { kind: 'expired' }
  if (err instanceof ApiError && err.status === 409) return { kind: 'used' }
  // A wrong password and a dead link get the same answer, so keep the form and offer a new link.
  if (err instanceof ApiError && err.status === 400) return { kind: 'retry', message: err.message, offerResend: true }
  if (err instanceof ApiError && err.status === 429) return { kind: 'retry', message: err.message, offerResend: false }
  return { kind: 'retry', message: `${errorMessage(err)} Your link wasn’t used, so you can try again.`, offerResend: false }
}

export default function ConfirmEmailPage() {
  const { confirmEmail } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setProblem(null)
    try {
      await confirmEmail(token, password)
      navigate('/', { replace: true })
    } catch (err) {
      setProblem(problemFor(err))
      setPassword('')
      setSubmitting(false)
    }
  }

  if (!token) {
    return (
      <main className="auth-page">
        <h1>Confirm your email</h1>
        <div className="panel">
          <p className="form-error">{INCOMPLETE_LINK}</p>
          <ResendConfirmation />
        </div>
      </main>
    )
  }

  if (problem?.kind === 'used') {
    return (
      <main className="auth-page">
        <h1>Confirm your email</h1>
        <div className="panel">
          <p role="alert">{CONFIRM_LINK_USED}</p>
          <Link className="btn primary" to="/signin">
            Sign in
          </Link>
        </div>
      </main>
    )
  }

  if (problem?.kind === 'expired') {
    return (
      <main className="auth-page">
        <h1>Confirm your email</h1>
        <div className="panel">
          <p role="alert">{CONFIRM_LINK_EXPIRED}</p>
          <ResendConfirmation token={token} />
        </div>
      </main>
    )
  }

  return (
    <main className="auth-page">
      <h1>Confirm your email</h1>
      <form className="panel" onSubmit={handleSubmit}>
        <p>Enter the password you chose when you signed up.</p>
        <label htmlFor="confirm-password">Password</label>
        <input
          id="confirm-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {problem && (
          <p className="form-error" role="alert">
            {problem.message}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={submitting}>
          {submitting ? 'Confirming your email…' : 'Confirm email'}
        </button>
      </form>
      {problem?.offerResend && (
        <div className="panel">
          <p>Need a new link?</p>
          <ResendConfirmation />
        </div>
      )}
    </main>
  )
}
