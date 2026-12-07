// Change your skills after sign-up, with the same picker and the same rule
// (at least one). The Feed matches the saved skills the next time it opens.
import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { ReauthForm } from '../auth/ReauthForm.tsx'
import { useAuth } from '../auth/useAuth.ts'
import SkillPicker from '../components/SkillPicker.tsx'
import { filledNotes } from '../projects/format.ts'

export default function SkillsPage() {
  const { user, updateSkills } = useAuth()
  const [skills, setSkills] = useState<Skill[]>(user?.skills ?? [])
  const [skillNotes, setSkillNotes] = useState<SkillNotes>(user?.skillNotes ?? {})
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [expired, setExpired] = useState(false)
  const saveButton = useRef<HTMLButtonElement>(null)

  async function save() {
    // Save stays focusable while saving (aria-disabled), so focus never drops.
    if (saving || skills.length === 0) return
    setSaving(true)
    setNotice('')
    setError(null)
    try {
      await updateSkills(skills, filledNotes(skillNotes))
      setNotice('Skills saved. Your feed now shows projects that need them.')
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setExpired(true)
      else setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save()
  }

  function change(next: Skill[]) {
    setSkills(next)
    setNotice('')
  }

  return (
    <main className="auth-page wide">
      <h1>What do you play?</h1>
      <form className="panel" onSubmit={handleSubmit}>
        <SkillPicker
          id="edit-skills"
          legend="Your skills"
          hint="Pick everything you could add to someone’s track. Your feed shows projects that need these."
          value={skills}
          onChange={change}
          notes={skillNotes}
          onNotesChange={(next) => {
            setSkillNotes(next)
            setNotice('')
          }}
        />
        <p className="hint">{skills.length ? `${skills.length} selected` : 'Pick at least one'}</p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          ref={saveButton}
          type="submit"
          className="btn primary"
          disabled={skills.length === 0}
          aria-disabled={saving || undefined}
        >
          Save skills
        </button>
        <p role="status">{notice}</p>
      </form>
      {expired && (
        <div className="panel">
          <p className="form-error" role="alert">
            Your session expired. Sign in again to continue.
          </p>
          <ReauthForm
            label="Sign in and save"
            onSignedIn={() => {
              setExpired(false)
              saveButton.current?.focus()
              void save()
            }}
          />
        </div>
      )}
    </main>
  )
}
