// A version's needs on its card, and, for the version's author, an inline
// editor for them. The page keys this by version, so a draft never outlives
// the version it was opened on.
import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../auth/errorMessage.ts'
import { SkillIcon } from '../components/Icon.tsx'
import SkillPicker from '../components/SkillPicker.tsx'
import { withNote } from './format.ts'

interface Props {
  version: number
  needs: readonly Skill[]
  needNotes: SkillNotes
  /** Present only for the version's author; saves and resolves once stored. */
  onSave?: (needs: Skill[], needNotes: SkillNotes) => Promise<void>
}

export default function VersionNeedsEditor({ version, needs, needNotes, onSave }: Props) {
  const v = `v${version}`
  const [draft, setDraft] = useState<{ needs: Skill[]; notes: SkillNotes } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const legend = useRef<HTMLSpanElement>(null)
  const wasEditing = useRef(false)

  // Opening the editor moves focus into it; closing it returns focus to Edit.
  useEffect(() => {
    if (draft && !wasEditing.current) legend.current?.focus()
    if (!draft && wasEditing.current) editButton.current?.focus()
    wasEditing.current = draft !== null
  }, [draft])

  function close() {
    setDraft(null)
    setError(null)
  }

  async function save() {
    if (!draft || !onSave) return
    setSaving(true)
    setError(null)
    try {
      await onSave(draft.needs, draft.notes)
      close()
    } catch (err) {
      // Keep the choices so the author can retry.
      setError(`Couldn’t save the needs of ${v}. ${errorMessage(err)}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="vc-needs">
      <p className="label" id={`vc-needs-${version}`}>
        Needs
      </p>
      {needs.length ? (
        <ul className="chips" aria-labelledby={`vc-needs-${version}`}>
          {needs.map((need) => (
            <li key={need} className="chip static need">
              <SkillIcon skill={need} />
              {withNote(need, needNotes[need])}
            </li>
          ))}
        </ul>
      ) : (
        <p className="vc-hint">Needs nothing right now</p>
      )}
      {onSave && !draft && (
        <button
          ref={editButton}
          type="button"
          className="btn"
          onClick={() => setDraft({ needs: [...needs], notes: { ...needNotes } })}
        >
          Edit needs
        </button>
      )}
      {onSave && draft && (
        <div className="vc-needs-editor">
          <SkillPicker
            id={`vc-needs-edit-${version}`}
            legend={
              <span ref={legend} tabIndex={-1}>
                What does {v} need?
              </span>
            }
            hint="Leave everything unticked if it needs nothing more."
            value={draft.needs}
            onChange={(next) => setDraft((cur) => cur && { ...cur, needs: next })}
            notes={draft.notes}
            onNotesChange={(notes) => setDraft((cur) => cur && { ...cur, notes })}
            error={error}
          />
          <div className="vc-row">
            <button type="button" className="btn primary" onClick={() => void save()} disabled={saving} aria-busy={saving || undefined}>
              {saving ? 'Saving…' : 'Save needs'}
            </button>
            <button type="button" className="btn" onClick={close} disabled={saving}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
