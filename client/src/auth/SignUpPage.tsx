// Sign-up in two steps, as in the prototype: the account form, then "What do
// you play?". The account is created only after the second step, so the skills
// travel in the same POST /api/auth/signup request.
import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { limitText, visibleText } from '@exquisite-chorus/shared/text'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client.ts'
import SkillPicker from '../components/SkillPicker.tsx'
import { filledNotes } from '../projects/format.ts'
import { errorMessage } from './errorMessage.ts'
import { returnTo, useAuth } from './useAuth.ts'

// Mirrors the server's limits (server/src/auth/routes.ts) so most mistakes are
// caught before a round trip; the server still decides.
const PASSWORD_MIN = 8
const PASSWORD_MAX = 128
const DISPLAY_NAME_MAX = 50
const NAME_REQUIRED = 'Enter a display name.'

type Step = 'account' | 'skills'

export default function SignUpPage() {
  const { status, signUp } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>('account')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [skills, setSkills] = useState<Skill[]>([])
  const [skillNotes, setSkillNotes] = useState<SkillNotes>({})
  const [error, setError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  // A taken email belongs to step 1, so it is shown (and fixed) there.
  const [emailError, setEmailError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const emailInput = useRef<HTMLInputElement>(null)
  const firstRender = useRef(true)

  // Move focus to the new step's heading so screen readers announce it, or to
  // the email field when the step changed because that email is taken.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    if (step === 'account' && emailError) emailInput.current?.focus()
    else heading.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  if (status === 'loading') return <p role="status">Loading…</p>
  if (status === 'signedIn') return <Navigate to={returnTo(location.state)} replace />

  function handleContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!visibleText(displayName)) {
      setNameError(NAME_REQUIRED)
      return
    }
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
      const address = await signUp({ displayName, email, password, skills, ...(Object.keys(notes).length ? { skillNotes: notes } : {}) })
      navigate('/check-email', { state: { email: address } })
    } catch (err) {
      setSubmitting(false)
      if (err instanceof ApiError && err.status === 409) {
        setEmailError(errorMessage(err))
        setStep('account')
      } else {
        setError(errorMessage(err))
      }
    }
  }

  if (step === 'skills') {
    return (
      <main className="auth-page wide">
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
          <div className="form-actions">
            <button type="submit" className="btn primary" disabled={submitting || skills.length === 0}>
              Create account
            </button>
            <button type="button" className="btn" disabled={submitting} onClick={() => setStep('account')}>
              Back
            </button>
          </div>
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
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? 'signup-name-error' : undefined}
          value={displayName}
          onChange={(e) => {
            setDisplayName(limitText(e.target.value, displayName, DISPLAY_NAME_MAX))
            setNameError(null)
          }}
        />
        {nameError && (
          <p id="signup-name-error" className="form-error">
            {nameError}
          </p>
        )}
        <label htmlFor="signup-email">Email</label>
        <input
          id="signup-email"
          type="email"
          autoComplete="email"
          required
          ref={emailInput}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? 'signup-email-error' : undefined}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            setEmailError(null)
          }}
        />
        {emailError && (
          <p className="form-error">
            <span id="signup-email-error">{emailError}</span>{' '}
            <Link to="/signin" state={location.state}>
              Sign in instead
            </Link>
          </p>
        )}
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
