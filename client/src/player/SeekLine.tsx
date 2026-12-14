import { formatClock } from './clock.ts'

export interface SeekLineProps {
  /** Seconds into what plays. */
  position: number
  /** Seconds, or null while unknown (the line is then disabled). */
  length: number | null
  /** What plays, for the slider's name, e.g. "Dm87 v4". */
  label: string
  disabled?: boolean
  onSeek: (seconds: number) => void
}

/**
 * The player's seek line: a slider over the whole length that reads
 * "0:44 of 1:51". The bar shows it in place of the waveform when what plays
 * has no outline.
 */
export default function SeekLine({ position, length, label, disabled, onSeek }: SeekLineProps) {
  const at = Math.floor(position)
  return (
    <input
      type="range"
      className="seek-line"
      min={0}
      max={length !== null ? Math.max(1, Math.floor(length)) : 1}
      step={1}
      value={length !== null ? at : 0}
      aria-label={`Position in ${label}`}
      aria-valuetext={length !== null ? `${formatClock(at)} of ${formatClock(length)}` : formatClock(at)}
      disabled={disabled || length === null}
      onChange={(event) => onSeek(Number(event.target.value))}
    />
  )
}
