import { useState, type FormEvent } from 'react'
import { errorMessage } from './errorMessage.ts'
import { useAuth } from './useAuth.ts'

interface Props {
  /** The submit button's text, naming what happens after signing in. */
  label: string
  onSignedIn: () => void
}

/** Signs back in without leaving the page, so work in progress is not lost. */
export function ReauthForm({ label, onSignedIn }: Props) {
  const { user, signIn } = useAuth()
  const [email, setEmail] = useState(user?.email ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await signIn({ email, password })
    } catch (err) {
      setError(errorMessage(err))
      setPassword('')
      setSubmitting(false)
      return
    }
    onSignedIn()
  }

  return (
    <form className="reauth" onSubmit={handleSubmit}>
      <label htmlFor="reauth-email">Email</label>
      <input
        id="reauth-email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <label htmlFor="reauth-password">Password</label>
      <input
        id="reauth-password"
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
        {label}
      </button>
    </form>
  )
}
