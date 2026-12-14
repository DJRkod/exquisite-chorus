// The waveform of something the player may hold: a mixer lane, or what a
// version card's Play plays. Its playhead follows playback while the player
// holds it. It is its own component, so only the waveform redraws as the
// playhead moves, not the mixer or card around it.
import type { CSSProperties } from 'react'
import { usePlayer } from '../player/usePlayer.ts'
import { usePlayerPosition } from '../player/usePlayerPosition.ts'
import Waveform from './Waveform.tsx'

export interface HeldWaveformProps {
  outline: string
  durationMs: number
  /** What the slider is named, e.g. "Position in Porch Song v2". */
  name: string
  /** Whether the player holds what this draws, so its playhead follows playback. */
  held: boolean
  /** Moves or starts playback at this time, in ms. */
  onSeek: (ms: number) => void
}

interface Props extends HeldWaveformProps {
  /** The wrapper's class, which places the lane. */
  className: string
  style?: CSSProperties
  /** A shorter lane without the "quiet until" label, as version cards use. */
  compact?: boolean
}

export default function HeldWaveform({ outline, durationMs, name, held, onSeek, className, style, compact = false }: Props) {
  const position = usePlayerPosition(held)
  const { state } = usePlayer()
  return (
    <div className={className} style={style}>
      <Waveform
        outline={outline}
        durationMs={durationMs}
        positionMs={position * 1000}
        name={name}
        onSeek={onSeek}
        showQuietLabel={!compact}
        compact={compact}
        playing={held && state?.phase === 'playing'}
        pulse={held && !!state?.details.bpm}
      />
    </div>
  )
}
