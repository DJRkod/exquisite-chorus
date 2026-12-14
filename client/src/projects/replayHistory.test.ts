import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerEngine, PlayerPhase, PlayerState } from '../player/engine.ts'
import { SNIPPET_MS, startReplay, type ReplayStep } from './replayHistory.ts'

/** An engine that holds whatever the test plays, starting in the loading phase. */
function fakeEngine() {
  let state: PlayerState | null = null
  const listeners = new Set<() => void>()
  const set = (next: PlayerState | null) => {
    state = next
    for (const listener of listeners) listener()
  }
  const phase = (next: PlayerPhase) => state && set({ ...state, phase: next })
  const engine = {
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => state,
    pause: vi.fn(() => phase('paused')),
    close: () => set(null),
  } as unknown as PlayerEngine & { pause: ReturnType<typeof vi.fn> }
  const hold = (key: string) =>
    set({
      key,
      details: { title: 'Dm87', name: key, detail: key, href: '/' },
      kind: 'file',
      trackIds: [],
      parts: [],
      phase: 'loading',
      length: 60,
      error: null,
      levels: {},
      turnedDown: null,
    })
  return { engine, hold, phase, listeners }
}

function setup(versions = [1, 2, 4, 5]) {
  const player = fakeEngine()
  const played: number[] = []
  const steps: ReplayStep[] = versions.map((version) => ({
    version,
    key: `version:p1:${version}:mix`,
    play: () => {
      played.push(version)
      player.hold(`version:p1:${version}:mix`)
    },
  }))
  const lit: (number | null)[] = []
  const stop = startReplay(player.engine, steps, (version) => lit.push(version))
  return { ...player, played, lit, stop, steps }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('startReplay', () => {
  it('plays each version in order for 5 seconds once it plays, lighting it, then pauses and clears the light', () => {
    const replay = setup()
    expect(replay.played).toEqual([1])
    expect(replay.lit).toEqual([1])
    // Loading time does not count towards the snippet.
    vi.advanceTimersByTime(3_000)
    expect(replay.played).toEqual([1])
    for (const next of [2, 4, 5]) {
      replay.phase('playing')
      vi.advanceTimersByTime(SNIPPET_MS)
      expect(replay.played.at(-1)).toBe(next)
    }
    replay.phase('playing')
    vi.advanceTimersByTime(SNIPPET_MS)
    expect(replay.played).toEqual([1, 2, 4, 5])
    expect(replay.lit).toEqual([1, 2, 4, 5, null])
    expect(replay.engine.pause).toHaveBeenCalledTimes(1)
    expect(replay.listeners.size).toBe(0)
  })

  it('stops, with no version lit, when the listener pauses a snippet', () => {
    const replay = setup()
    replay.phase('playing')
    vi.advanceTimersByTime(SNIPPET_MS)
    replay.phase('playing')
    expect(replay.lit.at(-1)).toBe(2)
    vi.advanceTimersByTime(2_000)
    replay.phase('paused')
    expect(replay.lit.at(-1)).toBeNull()
    vi.advanceTimersByTime(SNIPPET_MS * 4)
    expect(replay.played).toEqual([1, 2])
  })

  it('stops when something else plays, the player closes, or a snippet fails', () => {
    const other = setup()
    other.phase('playing')
    other.hold('recording:r9')
    vi.advanceTimersByTime(SNIPPET_MS)
    expect(other.played).toEqual([1])
    expect(other.lit.at(-1)).toBeNull()

    const closed = setup()
    closed.engine.close()
    vi.advanceTimersByTime(SNIPPET_MS)
    expect(closed.played).toEqual([1])
    expect(closed.lit.at(-1)).toBeNull()

    const failed = setup()
    failed.phase('error')
    vi.advanceTimersByTime(SNIPPET_MS)
    expect(failed.played).toEqual([1])
    expect(failed.lit.at(-1)).toBeNull()
  })

  it('stops when asked, playing nothing more', () => {
    const replay = setup()
    replay.phase('playing')
    replay.stop()
    vi.advanceTimersByTime(SNIPPET_MS * 4)
    expect(replay.played).toEqual([1])
    expect(replay.lit).toEqual([1, null])
    expect(replay.listeners.size).toBe(0)
  })

  it('moves on when a version shorter than the snippet ends by itself', () => {
    const replay = setup([1, 2])
    // v1 lasts 2 s: it plays to its end, and the player lands paused.
    Object.assign(replay.engine.getSnapshot()!, { length: 2 })
    replay.phase('playing')
    vi.advanceTimersByTime(2_000)
    replay.phase('paused')
    expect(replay.played).toEqual([1, 2])
    expect(replay.lit.at(-1)).toBe(2)
  })

  it('still stops when the listener pauses a short version before its end', () => {
    const replay = setup([1, 2])
    Object.assign(replay.engine.getSnapshot()!, { length: 2 })
    replay.phase('playing')
    vi.advanceTimersByTime(1_000)
    replay.phase('paused')
    expect(replay.played).toEqual([1])
    expect(replay.lit.at(-1)).toBeNull()
  })
})
