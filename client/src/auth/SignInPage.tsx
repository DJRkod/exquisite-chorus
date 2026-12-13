import { EMAIL_NOT_CONFIRMED } from '@exquisite-chorus/shared/messages'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import { errorMessage } from './errorMessage.ts'
import ResendConfirmation from './ResendConfirmation.tsx'
import { returnTo, useAuth } from './useAuth.ts'

export default function SignInPage() {
  const { status, signIn } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  /** The address a sign-in was refused for because it isn't confirmed yet. */
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (status === 'loading') return <p role="status">Loading…</p>
  // Covers both a visit while already signed in and a successful submit.
  if (status === 'signedIn') return <Navigate to={returnTo(location.state)} replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setUnconfirmed(null)
    setSubmitting(true)
    try {
      await signIn({ email, password })
    } catch (err) {
      setError(errorMessage(err))
      if (err instanceof ApiError && err.status === 403 && err.message === EMAIL_NOT_CONFIRMED) setUnconfirmed(email)
      setPassword('')
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <h1>Sign in</h1>
      <form className="panel" onSubmit={handleSubmit}>
        <label htmlFor="signin-email">Email</label>
        <input
          id="signin-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <label htmlFor="signin-password">Password</label>
        <input
          id="signin-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={submitting}>
          Sign in
        </button>
      </form>
      {unconfirmed && (
        <div className="panel">
          <ResendConfirmation key={unconfirmed} email={unconfirmed} />
        </div>
      )}
      <p className="muted">
        New here?{' '}
        <Link to="/signup" state={location.state}>
          Create an account
        </Link>
      </p>
    </main>
  )
}
