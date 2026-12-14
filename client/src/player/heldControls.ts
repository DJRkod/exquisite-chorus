// What a page's own controls do to the item it plays, given that item's
// phase in the player (null when the player holds something else, or
// nothing). Play/Pause and a click on a waveform share these, so the mixer,
// a version card and its waveform behave the same in every phase.
import type { PlayerEngine, PlayerPhase } from './engine.ts'

/** Pauses it while playing, resumes it while paused, waits while it loads, and otherwise starts it. */
export function togglePlayback(engine: PlayerEngine, phase: PlayerPhase | null, start: () => void): void {
  if (phase === 'playing') engine.pause()
  else if (phase === 'paused') engine.resume()
  else if (phase !== 'loading') start()
}

/** Moves it to `at` seconds while playing or paused, waits while it loads, and otherwise starts it there. */
export function seekOrStart(engine: PlayerEngine, phase: PlayerPhase | null, at: number, start: (at: number) => void): void {
  if (phase === 'playing' || phase === 'paused') engine.seek(at)
  else if (phase !== 'loading') start(at)
}
