// Checkboxes for a project's genres or moods on New Project. Any number can be
// picked, but picking a fifth or later one asks first, since a long list can
// read as spam rather than accuracy. Ticking Other reveals one optional
// description box; unticking it discards the description.
import { OTHER } from '@exquisite-chorus/shared/vocabulary'
import NoteInput from './NoteInput.tsx'
import './skillPicker.css'

/** Picking an entry that would make this many or more asks first. */
const WARN_AT = 5

interface Props {
  /** Prefix for element ids; must be unique on the page. */
  id: string
  legend: string
  /** What one entry is called, e.g. "genre"; used in the warning and the description label. */
  noun: 'genre' | 'mood'
  options: readonly string[]
  value: readonly string[]
  onChange: (tags: string[]) => void
  /** The typed description for Other. */
  note: string
  onNoteChange: (note: string) => void
}

export default function TagPicker({ id, legend, noun, options, value, onChange, note, onNoteChange }: Props) {
  const chosen = new Set(value)

  function toggle(tag: string) {
    const next = new Set(chosen)
    if (next.has(tag)) {
      next.delete(tag)
      // An unticked Other loses its description, so a re-tick starts empty.
      if (tag === OTHER && note) onNoteChange('')
    } else {
      if (next.size + 1 >= WARN_AT && !window.confirm(`Users may see a large number of ${noun}s as spam rather than accuracy. Pick anyway?`)) return
      next.add(tag)
    }
    // Keep vocabulary order so the request body is stable.
    onChange(options.filter((option) => next.has(option)))
  }

  return (
    <fieldset className="skill-picker tag-chips">
      <legend>{legend}</legend>
      <div className="skill-choices">
        {options.map((tag) => (
          <label key={tag} className="skill-choice">
            <input type="checkbox" checked={chosen.has(tag)} onChange={() => toggle(tag)} />
            {tag}
          </label>
        ))}
      </div>
      {chosen.has(OTHER) && <NoteInput id={`${id}-note`} entry={noun} value={note} onChange={onNoteChange} />}
    </fieldset>
  )
}
