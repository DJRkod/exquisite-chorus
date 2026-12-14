// "Choose from your recordings" under an audio picker's drop area: the saved
// recordings the page's provider offers, as an inline list with Add selected.
import { formatSpace } from '@exquisite-chorus/shared/recordings'
import { useId, useRef, useState } from 'react'
import { formatDuration } from '../projects/format.ts'
import { useSavedRecordings } from '../recordings/savedRecordings.ts'
import { pickSaved, type PickedAudio } from '../recordings/upload.ts'

interface Props {
  /** The picker's file input, where focus goes once nothing is left to offer. */
  inputId: string
  /** Several may be chosen where the picker takes several files; otherwise one. */
  multiple?: boolean
  disabled?: boolean
  onPick: (picked: PickedAudio[]) => void
}

/**
 * "Choose from your recordings": an inline list of the saved recordings the
 * page hasn't picked, one choice each (several where the picker takes several
 * files), and "Add selected". Hidden outside a provider, and once the list has
 * loaded with nothing to offer.
 */
export default function SavedChoice({ inputId, multiple, disabled, onPick }: Props) {
  const saved = useSavedRecordings()
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<string[]>([])
  const toggle = useRef<HTMLButtonElement>(null)
  const listId = useId()
  if (!saved) return null
  const { state, retry } = saved
  if (state.status === 'ready' && state.recordings.length === 0) return null

  /** Ticks or unticks one; where only one may be chosen, choosing replaces the choice. */
  function choose(id: string, on: boolean) {
    if (!multiple) setChosen([id])
    else setChosen((cur) => (on ? [...cur, id] : cur.filter((other) => other !== id)))
  }

  function add() {
    if (state.status !== 'ready') return
    const picked = state.recordings.filter((rec) => chosen.includes(rec.id)).map(pickSaved)
    setChosen([])
    setOpen(false)
    // Taking every offered recording hides this control, so focus goes to the file input instead.
    if (picked.length === state.recordings.length) document.getElementById(inputId)?.focus()
    else toggle.current?.focus()
    if (picked.length > 0) onPick(picked)
  }

  return (
    <div className="saved-choice">
      <button
        ref={toggle}
        type="button"
        className="btn link"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        Choose from your recordings
      </button>
      {open && (
        <div id={listId} className="saved-choice-list">
          {state.status === 'loading' && <p role="status">Loading your recordings…</p>}
          {state.status === 'error' && (
            <div role="alert">
              <p className="form-error">Couldn’t load your recordings. {state.message}</p>
              <button type="button" className="btn" onClick={retry}>
                Retry
              </button>
            </div>
          )}
          {state.status === 'ready' && (
            <fieldset disabled={disabled}>
              <legend className="visually-hidden">Your saved recordings</legend>
              <ul className="attachment-list">
                {state.recordings.map((rec) => (
                  <li key={rec.id} className="attachment-item">
                    <label className="saved-choice-item">
                      <input
                        type={multiple ? 'checkbox' : 'radio'}
                        name={`${listId}-choice`}
                        checked={chosen.includes(rec.id)}
                        onChange={(e) => choose(rec.id, e.target.checked)}
                      />
                      <span className="attachment-name">{rec.name ?? 'Untitled recording'}</span>
                      <span className="muted">
                        {[formatDuration(rec.durationMs), rec.size === null ? null : formatSpace(rec.size)].filter(Boolean).join(' · ')}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn" disabled={chosen.length === 0} onClick={add}>
                Add selected
              </button>
            </fieldset>
          )}
        </div>
      )}
    </div>
  )
}
