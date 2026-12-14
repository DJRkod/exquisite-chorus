// Picks audio files to upload: stems, an edited stem or a finished mix. Each
// file is checked, measured and typed (see pickAudio) before it is handed to
// the page; refused files are named with the reason. Inside a saved-recordings
// provider it also offers "Choose from your recordings", which hands the page
// saved recordings instead of files. The page lists the accepted files itself,
// since what it asks about each one differs.
import { formatSpace } from '@exquisite-chorus/shared/recordings'
import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { formatDuration } from '../projects/format.ts'
import { useSavedRecordings } from '../recordings/savedRecordings.ts'
import { pickAudio, pickSaved, type PickedAudio } from '../recordings/upload.ts'
import './attachmentPicker.css'

interface Props {
  /** The file input's id and the prefix for other element ids; must be unique on the page. */
  id: string
  /** What the drop area says, e.g. "Choose stem files"; also the input's name. */
  label: string
  hint?: ReactNode
  multiple?: boolean
  /** Locks picking, e.g. while the files upload. */
  disabled?: boolean
  /** Called with the accepted files, in the order picked, when at least one is accepted. */
  onPick: (picked: PickedAudio[]) => void
}

export default function AudioPicker({ id, label, hint, multiple, disabled, onPick }: Props) {
  const [notices, setNotices] = useState<{ name: string; message: string }[]>([])
  const [reading, setReading] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? [])
    // Cleared so picking the same file again still fires a change.
    event.target.value = ''
    if (picked.length === 0) return
    setReading(true)
    const checks = await Promise.all(picked.map((file) => pickAudio(file)))
    if (!mounted.current) return
    setReading(false)
    const accepted: PickedAudio[] = []
    const refused: { name: string; message: string }[] = []
    checks.forEach((check, i) => {
      if ('error' in check) refused.push({ name: picked[i].name, message: check.error })
      else accepted.push(check)
    })
    setNotices(refused)
    if (accepted.length > 0) onPick(accepted)
  }

  return (
    <div className="audio-picker">
      <label className="attachment-drop">
        <strong>{label}</strong>
        <input
          id={id}
          type="file"
          accept="audio/*"
          multiple={multiple}
          className="visually-hidden"
          disabled={disabled || reading}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={handlePick}
        />
      </label>
      {hint && (
        <span id={`${id}-hint`} className="hint">
          {hint}
        </span>
      )}
      <SavedChoice multiple={multiple} disabled={disabled || reading} onPick={onPick} />
      {reading && <p role="status">Reading the {multiple ? 'files' : 'file'}…</p>}
      {notices.length > 0 && (
        <div className="form-error" role="alert">
          {notices.map(({ name, message }, i) => (
            <p key={i}>
              {name}: {message}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * "Choose from your recordings": an inline list of the saved recordings the
 * page hasn't picked, one choice each (several where the picker takes several
 * files), and "Add selected". Hidden outside a provider, and once the list has
 * loaded with nothing to offer.
 */
function SavedChoice({ multiple, disabled, onPick }: Pick<Props, 'multiple' | 'disabled' | 'onPick'>) {
  const saved = useSavedRecordings()
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<string[]>([])
  const toggle = useRef<HTMLButtonElement>(null)
  const listId = useId()
  if (!saved) return null
  const { state, retry } = saved
  if (state.status === 'ready' && state.recordings.length === 0) return null

  function add() {
    if (state.status !== 'ready') return
    const picked = state.recordings.filter((rec) => chosen.includes(rec.id)).map(pickSaved)
    setChosen([])
    setOpen(false)
    toggle.current?.focus()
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
                        onChange={(e) =>
                          setChosen((cur) =>
                            multiple ? (e.target.checked ? [...cur, rec.id] : cur.filter((id) => id !== rec.id)) : [rec.id],
                          )
                        }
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
