import { useEffect, useState } from 'react'
import { usePlayer } from './usePlayer.ts'

/** How often the position is read while playing, so a playhead moves smoothly. */
const TICK_MS = 250

/**
 * Seconds into what the player holds, read again every quarter second while
 * it plays. Pass `active` false when the caller's item isn't the one held:
 * the position is then 0 and nothing ticks. A seek shows at once, as the
 * engine publishes a new snapshot for it.
 */
export function usePlayerPosition(active = true): number {
  const { state, engine } = usePlayer()
  const [, setTick] = useState(0)
  const playing = active && state?.phase === 'playing'
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setTick((n) => n + 1), TICK_MS)
    return () => clearInterval(timer)
  }, [playing])
  return active ? engine.position() : 0
}
