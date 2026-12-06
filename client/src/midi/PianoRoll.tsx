// A read-only piano roll: notes as bars on a bar-line grid. MIDI is shown,
// never played.
import { memo, useMemo } from 'react'
import type { ParsedMidi } from './parseMidi.ts'
import { pianoRollLayout, type PianoRollLayout } from './pianoRollLayout.ts'
import './pianoRoll.css'

export interface PianoRollProps {
  data: ParsedMidi
  fileName: string
}

function summaryText({ summary }: PianoRollLayout) {
  if (summary.noteCount === 0) return 'No notes'
  const { noteCount, barCount, lowest, highest } = summary
  const range = lowest === highest ? lowest : `${lowest}–${highest}`
  return `${noteCount} ${noteCount === 1 ? 'note' : 'notes'} · ${barCount} ${barCount === 1 ? 'bar' : 'bars'} · ${range}`
}

// Memoized: up to 10,000 rectangles, and the version card re-renders on every play and approve.
export default memo(function PianoRoll({ data, fileName }: PianoRollProps) {
  const layout = useMemo(() => pianoRollLayout(data), [data])
  const summary = summaryText(layout)

  return (
    <div className="piano-roll">
      <p className="piano-roll-summary" aria-hidden="true">
        {summary}
      </p>
      <div className="piano-roll-scroll" role="region" tabIndex={0} aria-label={`Piano roll of ${fileName}`}>
        <svg
          className="piano-roll-svg"
          role="img"
          aria-label={summary}
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
        >
          {layout.barLines.map((x) => (
            <line key={x} className="piano-roll-bar" x1={x} x2={x} y1={0} y2={layout.height} />
          ))}
          {layout.rects.map((r, i) => (
            <rect key={i} className="piano-roll-note" x={r.x} y={r.y} width={r.width} height={r.height} rx={1} />
          ))}
        </svg>
      </div>
      {layout.truncated && (
        <p className="piano-roll-truncated">
          Showing only the start of this file. Use Download for the whole file.
        </p>
      )}
    </div>
  )
})
