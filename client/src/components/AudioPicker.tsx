// Picks audio files to upload: stems, an edited stem or a finished mix. Each
// file is checked, measured and typed (see pickAudio) before it is handed to
// the page; refused files are named with the reason. Inside a saved-recordings
// provider it also offers "Choose from your recordings", which hands the page
// saved recordings instead of files. The page lists the accepted files itself,
// since what it asks about each one differs.
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { pickAudio, type PickedAudio } from '../recordings/upload.ts'
import SavedChoice from './SavedChoice.tsx'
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
      <SavedChoice inputId={id} multiple={multiple} disabled={disabled || reading} onPick={onPick} />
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
