// Replay history: a few seconds from the start of each version, in version
// order, through the player, so a listener hears the song grow. Each snippet
// counts from when its version actually plays, not from when it was asked
// for, and a version shorter than a snippet moves on when it ends. The
// replay stops, and lights nothing, as soon as the player does something
// else: the listener pauses, something else plays, the player closes, or a
// version fails to play.
import type { PlayerEngine } from '../player/engine.ts'

/** How long each version plays. */
export const SNIPPET_MS = 5_000

/** A pause this close to a version's end is the version ending, not the listener pausing. */
const END_SLACK_MS = 300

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
  // When the current version started playing; a pause after its whole length is its end.
  let playingSince = 0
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
    const ranToItsEnd =
      state?.phase === 'paused' &&
      state.key === steps[index].key &&
      timer !== null &&
      state.length !== null &&
      Date.now() - playingSince >= state.length * 1000 - END_SLACK_MS
    if (ranToItsEnd) {
      clearTimeout(timer!)
      next()
    } else if (!state || state.key !== steps[index].key || state.phase === 'paused' || state.phase === 'error') end()
    else if (state.phase === 'playing' && !timer) {
      playingSince = Date.now()
      timer = setTimeout(next, SNIPPET_MS)
    }
  }

  unsubscribe = engine.subscribe(check)
  next()
  return end
}
