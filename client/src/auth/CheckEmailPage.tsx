// Where sign-up ends: the account exists but can't be used until the emailed
// link is opened. Sign-up passes the address in router state; opened directly
// or reloaded, the page asks for the address before sending a new link.
import { Link, Navigate, useLocation } from 'react-router-dom'
import ResendConfirmation from './ResendConfirmation.tsx'
import { useAuth } from './useAuth.ts'

export default function CheckEmailPage() {
  const { status } = useAuth()
  const location = useLocation()
  const email = (location.state as { email?: string } | null)?.email

  if (status === 'loading') return <p role="status">Loading…</p>
  if (status === 'signedIn') return <Navigate to="/" replace />

  return (
    <main className="auth-page">
      <h1>Check your email</h1>
      <div className="panel">
        {email ? (
          <p>
            We sent a link to <strong>{email}</strong>. Open it and enter your password to finish creating your
            account. The link works for 24 hours.
          </p>
        ) : (
          <p>
            We sent a link to the address you signed up with. Open it and enter your password to finish creating
            your account. The link works for 24 hours.
          </p>
        )}
        <p className="hint">No email? Check your spam folder, or get a new link.</p>
        <ResendConfirmation email={email} />
      </div>
      <p className="muted">
        Already confirmed? <Link to="/signin">Sign in</Link>
      </p>
    </main>
  )
}
