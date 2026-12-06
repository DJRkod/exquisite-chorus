// Sign-up in two steps, as in the prototype: the account form, then "What do
// you play?". The account is created only after the second step, so the skills
// travel in the same POST /api/auth/signup request.
import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import SkillPicker from '../components/SkillPicker.tsx'
import { filledNotes } from '../projects/format.ts'
import { errorMessage } from './errorMessage.ts'
import { returnTo, useAuth } from './useAuth.ts'

// Mirrors the server's limits (server/src/auth/routes.ts) so most mistakes are
// caught before a round trip; the server still decides.
const PASSWORD_MIN = 8
const PASSWORD_MAX = 128

type Step = 'account' | 'skills'

export default function SignUpPage() {
  const { status, signUp } = useAuth()
  const location = useLocation()
  const [step, setStep] = useState<Step>('account')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [skills, setSkills] = useState<Skill[]>([])
  const [skillNotes, setSkillNotes] = useState<SkillNotes>({})
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)

  // Move focus to the new step's heading so screen readers announce it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    heading.current?.focus()
  }, [step])

  if (status === 'loading') return <p role="status">Loading…</p>
  if (status === 'signedIn') return <Navigate to={returnTo(location.state)} replace />

  function handleContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setStep('skills')
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (skills.length === 0) return
    setError(null)
    setSubmitting(true)
    try {
      const notes = filledNotes(skillNotes)
      await signUp({ displayName, email, password, skills, ...(Object.keys(notes).length ? { skillNotes: notes } : {}) })
    } catch (err) {
      setError(errorMessage(err))
      setSubmitting(false)
    }
  }

  if (step === 'skills') {
    return (
      <main className="auth-page">
        <p className="label">Step 2 of 2</p>
        <h1 ref={heading} tabIndex={-1}>
          What do you play?
        </h1>
        <form className="panel" onSubmit={handleCreate}>
          <SkillPicker
            id="signup-skills"
            legend="Your skills"
            hint="Pick everything you could add to someone’s track. Your feed shows projects that need these."
            value={skills}
            onChange={setSkills}
            notes={skillNotes}
            onNotesChange={setSkillNotes}
          />
          <p className="hint" role="status">
            {skills.length ? `${skills.length} selected` : 'Pick at least one'}
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn primary" disabled={submitting || skills.length === 0}>
            Create account
          </button>
          <button type="button" className="btn" disabled={submitting} onClick={() => setStep('account')}>
            Back
          </button>
        </form>
      </main>
    )
  }

  return (
    <main className="auth-page">
      <p className="label">Step 1 of 2</p>
      <h1 ref={heading} tabIndex={-1}>
        Create an account
      </h1>
      <form className="panel" onSubmit={handleContinue}>
        <label htmlFor="signup-name">Display name</label>
        <input
          id="signup-name"
          autoComplete="nickname"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <label htmlFor="signup-email">Email</label>
        <input
          id="signup-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <label htmlFor="signup-password">Password</label>
        <input
          id="signup-password"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          aria-describedby="signup-password-hint"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p id="signup-password-hint" className="hint">
          At least {PASSWORD_MIN} characters.
        </p>
        <button type="submit" className="btn primary">
          Continue
        </button>
      </form>
      <p className="muted">
        Already have an account?{' '}
        <Link to="/signin" state={location.state}>
          Sign in
        </Link>
      </p>
    </main>
  )
}
