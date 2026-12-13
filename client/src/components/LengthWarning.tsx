// The notice that stems differ markedly in length, a sign they weren't bounced
// from the first beat. It never blocks: Dismiss hides it until the notes change.
// The new project page and the contribute page share it.
import { useState } from 'react'

interface Props {
  /** One sentence per mismatched stem, from lengthNotes. Nothing shows when empty. */
  notes: readonly string[]
  /** What the person can still do as it is, e.g. "send it" or "go on". */
  action: string
  className: string
  /**
   * The dismissed notes, for a page that keeps them while this notice is
   * unmounted (as between steps); left out, the notice keeps them itself.
   */
  dismissed?: string | null
  onDismiss?: (dismissed: string) => void
}

export default function LengthWarning({ notes, action, className, dismissed: kept, onDismiss }: Props) {
  const [own, setOwn] = useState<string | null>(null)
  const dismissed = onDismiss ? kept : own
  const key = notes.join('\n')
  if (notes.length === 0 || key === dismissed) return null
  return (
    <div className={className} role="status">
      {notes.map((text) => (
        <p key={text}>{text}</p>
      ))}
      <p>Bounce every stem from the song’s first beat to its end so the parts line up. You can still {action} as it is.</p>
      <button type="button" className="btn" onClick={() => (onDismiss ?? setOwn)(key)}>
        Dismiss
      </button>
    </div>
  )
}
