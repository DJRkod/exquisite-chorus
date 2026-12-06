// The optional description typed next to an Other entry, genre or mood
// ("cello", "Shoegaze"). It is a label only: matching ignores it.
import { clipText } from '@exquisite-chorus/shared/text'
import { SKILL_NOTE_MAX } from '@exquisite-chorus/shared/vocabulary'
import './noteInput.css'

interface Props {
  /** Prefix for element ids; must be unique on the page. */
  id: string
  /** What is being described, e.g. "Other Strings" or "genre". */
  entry: string
  value: string
  onChange: (value: string) => void
}

export default function NoteInput({ id, entry, value, onChange }: Props) {
  return (
    <div className="note-input">
      <label htmlFor={id}>Describe {entry}</label>
      <input
        id={id}
        type="text"
        value={value}
        aria-describedby={`${id}-hint`}
        // Not maxLength, which counts UTF-16 units: an emoji is one character here.
        onChange={(event) => onChange(clipText(event.target.value, SKILL_NOTE_MAX))}
      />
      <span id={`${id}-hint`} className="hint">
        Optional, up to {SKILL_NOTE_MAX} characters.
      </span>
    </div>
  )
}
