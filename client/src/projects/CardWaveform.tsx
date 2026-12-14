// The waveform of what a version card's Play plays. It is its own component,
// so only the waveform redraws as the playhead moves, not the whole card.
import Waveform from '../components/Waveform.tsx'
import { usePlayerPosition } from '../player/usePlayerPosition.ts'

/** The waveform of what the card's Play plays. */
export interface CardWaveformProps {
  outline: string
  durationMs: number
  /** What the slider is named, e.g. "Position in Porch Song v2". */
  name: string
  /** Whether the player holds what the card plays, so its playhead follows playback. */
  held: boolean
  /** Moves or starts playback at this time, in ms. */
  onSeek: (ms: number) => void
}

export default function CardWaveform({ outline, durationMs, name, held, onSeek }: CardWaveformProps) {
  const position = usePlayerPosition(held)
  return (
    <div className="vc-wave">
      <Waveform outline={outline} durationMs={durationMs} positionMs={position * 1000} name={name} onSeek={onSeek} showQuietLabel={false} compact />
    </div>
  )
}
