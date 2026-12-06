// MIDI parts and lyrics attached to a version beside its mix. Checks each
// picked file and lists the accepted ones; the page that holds the files
// uploads them and reports progress.
import { UPLOAD_LIMITS } from '@exquisite-chorus/shared/recordings'
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { checkAttachmentFile, type PickedAttachment } from '../recordings/upload.ts'
import './attachmentPicker.css'

interface Props {
  /** The file input's id and the prefix for other element ids; must be unique on the page. */
  id: string
  /** Names the field, e.g. "MIDI and text files". */
  label: ReactNode
  files: readonly PickedAttachment[]
  onChange: (files: PickedAttachment[]) => void
  /** Locks picking and removing, e.g. while the files upload. */
  disabled?: boolean
}

const KIND_LABEL = { midi: 'MIDI', text: 'Text' } as const

export default function AttachmentPicker({ id, label, files, onChange, disabled }: Props) {
  const [notices, setNotices] = useState<{ name: string; message: string }[]>([])
  // The check is async, so new files join the list as it is then, not as it was when picked.
  const current = useRef(files)
  useEffect(() => {
    current.current = files
  }, [files])

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? [])
    // Cleared so picking the same file again still fires a change.
    event.target.value = ''
    if (picked.length === 0) return
    const checks = await Promise.all(picked.map((file) => checkAttachmentFile(file)))
    const accepted: PickedAttachment[] = []
    const refused: { name: string; message: string }[] = []
    checks.forEach((check, i) => {
      if ('kind' in check) accepted.push({ file: picked[i], kind: check.kind })
      else refused.push({ name: picked[i].name, message: check.error })
    })
    setNotices(refused)
    if (accepted.length > 0) onChange([...current.current, ...accepted])
  }

  function remove(index: number) {
    onChange(files.filter((_, i) => i !== index))
  }

  return (
    <div className="attachment-picker" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="attachment-picker-label">
        {label}
      </span>
      <label className="attachment-drop">
        <strong>Choose MIDI or text files</strong>
        <input
          id={id}
          type="file"
          multiple
          accept=".mid,.midi,.txt"
          className="visually-hidden"
          disabled={disabled}
          aria-describedby={`${id}-hint`}
          onChange={handlePick}
        />
      </label>
      <span id={`${id}-hint`} className="hint">
        MIDI files up to {UPLOAD_LIMITS.midi.label} and plain text files, such as lyrics, up to {UPLOAD_LIMITS.text.label}
      </span>
      {files.length > 0 && (
        <ul className="attachment-list">
          {files.map(({ file, kind }, index) => (
            // Two picked files may share a name, so the position keys them.
            <li key={index} className="attachment-item">
              <span className="attachment-kind">{KIND_LABEL[kind]}</span>
              <span className="attachment-name">{file.name}</span>
              <button type="button" className="btn" disabled={disabled} aria-label={`Remove ${file.name}`} onClick={() => remove(index)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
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
