// The descriptions typed under one ticked Other entry ("viola", "contrabass").
// One box per description, then an empty box for another until there are
// SKILL_NOTES_PER_ENTRY. Text typed into the empty box counts at once, so a
// form sent without leaving the box still sends it; the next empty box only
// appears once the description is confirmed, by leaving the box or by Enter.
// Like NoteInput, the text is a label only: matching ignores it.
import { limitText } from '@exquisite-chorus/shared/text'
import { SKILL_NOTE_MAX, SKILL_NOTES_PER_ENTRY } from '@exquisite-chorus/shared/vocabulary'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import './noteInput.css'

interface Props {
  /** Prefix for element ids; must be unique on the page. */
  id: string
  /** What is being described, e.g. "Other strings". */
  entry: string
  value: readonly string[]
  onChange: (value: string[]) => void
}

/**
 * Whether the latest press was on a button, such as the form's submit or a
 * Remove. It holds until the next press or key: on touch, the blur a tap
 * causes comes after the finger lifts, well after the press began.
 */
let pressingButton = false
function notePress(event: PointerEvent) {
  pressingButton = event.target instanceof Element && event.target.closest('button') !== null
}
function noteKey() {
  pressingButton = false
}

// Every list shares one listener, kept while any list is on the page: the
// same function added twice is one registration, so the first list to go
// would otherwise remove it for the rest.
let lists = 0
function watchPresses() {
  if (lists++ === 0) {
    document.addEventListener('pointerdown', notePress, true)
    document.addEventListener('keydown', noteKey, true)
  }
  return () => {
    if (--lists > 0) return
    document.removeEventListener('pointerdown', notePress, true)
    document.removeEventListener('keydown', noteKey, true)
  }
}

export default function NoteList({ id, entry, value, onChange }: Props) {
  // Whether the last description is still being typed into the empty box.
  const [typing, setTyping] = useState(false)
  // The box to focus once the list has re-rendered, after Enter or a Remove.
  const focusNext = useRef<number | null>(null)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const showEmpty = value.length < SKILL_NOTES_PER_ENTRY && !typing
  const count = value.length + (showEmpty ? 1 : 0)

  useEffect(watchPresses, [])

  useEffect(() => {
    const index = focusNext.current
    if (index === null) return
    focusNext.current = null
    boxes.current[Math.min(index, count - 1)]?.focus()
  })

  function type(index: number, raw: string) {
    const text = limitText(raw, value[index] ?? '', SKILL_NOTE_MAX)
    if (index === value.length) {
      // The empty box: its text joins the list as soon as there is some.
      if (!text) return
      setTyping(true)
      onChange([...value, text])
    } else if (typing && index === value.length - 1 && !text) {
      // Cleared before it was confirmed: it is the empty box again.
      setTyping(false)
      onChange(value.slice(0, -1))
    } else {
      onChange(value.map((note, i) => (i === index ? text : note)))
    }
  }

  function remove(index: number) {
    if (typing && index === value.length - 1) setTyping(false)
    focusNext.current = index
    onChange(value.filter((_, i) => i !== index))
  }

  function leave() {
    // A box added while a button is pressed would move the button down before
    // its release, and the click would be lost. Tabbing away still confirms.
    if (typing && !pressingButton) setTyping(false)
  }

  function key(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key !== 'Enter' || !event.currentTarget.value.trim()) return
    // Confirms the description instead of sending the form.
    event.preventDefault()
    if (typing) {
      focusNext.current = index + 1
      setTyping(false)
    } else {
      boxes.current[Math.min(index + 1, count - 1)]?.focus()
    }
  }

  const boxId = (index: number) => `${id}-${index}`
  return (
    <div className="note-input note-list" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="note-list-label">
        Describe {entry}
      </span>
      {Array.from({ length: count }, (_, index) => (
        // Positions key the boxes, so the box being typed in keeps its focus
        // when its text joins the list.
        <div key={index} className="note-list-row">
          <input
            ref={(box) => {
              boxes.current[index] = box
            }}
            id={boxId(index)}
            type="text"
            value={value[index] ?? ''}
            aria-label={index === 0 ? `Describe ${entry}` : `Describe ${entry}, ${index + 1} of ${SKILL_NOTES_PER_ENTRY}`}
            aria-describedby={`${id}-hint`}
            onChange={(event) => type(index, event.target.value)}
            onBlur={leave}
            onKeyDown={(event) => key(event, index)}
          />
          {index < value.length && (
            <button type="button" className="btn" aria-label={`Remove ${value[index] || 'this description'}`} onClick={() => remove(index)}>
              Remove
            </button>
          )}
        </div>
      ))}
      <span id={`${id}-hint`} className="hint">
        Optional, up to {SKILL_NOTE_MAX} characters each. Add up to {SKILL_NOTES_PER_ENTRY}.
      </span>
    </div>
  )
}
