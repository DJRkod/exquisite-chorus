// Replay history: a few seconds from the start of each version, in version
// order, through the player, so a listener hears the song grow. Each snippet
// counts from when its version actually plays, not from when it was asked
// for. The replay stops, and lights nothing, as soon as the player does
// something else: the listener pauses, something else plays, the player
// closes, or a version fails to play.
import type { PlayerEngine } from '../player/engine.ts'

/** How long each version plays. */
export const SNIPPET_MS = 5_000

export interface ReplayStep {
  version: number
  /** What the player calls this version's audio once it plays. */
  key: string
  /** Starts playing the version from its start. */
  play: () => void
}

/**
 * Replays `steps` in order, telling `light` which version plays (null once
 * the replay is over, however it ended). Returns a function that stops it.
 */
export function startReplay(engine: PlayerEngine, steps: readonly ReplayStep[], light: (version: number | null) => void): () => void {
  let index = -1
  let timer: ReturnType<typeof setTimeout> | null = null
  let ended = false
  let unsubscribe = () => {}

  function end() {
    if (ended) return
    ended = true
    if (timer) clearTimeout(timer)
    unsubscribe()
    light(null)
  }

  function next() {
    index++
    timer = null
    if (index >= steps.length) {
      end()
      engine.pause()
      return
    }
    light(steps[index].version)
    steps[index].play()
    check()
  }

  function check() {
    if (ended) return
    const state = engine.getSnapshot()
    if (!state || state.key !== steps[index].key || state.phase === 'paused' || state.phase === 'error') end()
    else if (state.phase === 'playing' && !timer) timer = setTimeout(next, SNIPPET_MS)
  }

  unsubscribe = engine.subscribe(check)
  next()
  return end
}
