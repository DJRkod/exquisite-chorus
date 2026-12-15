import { encodeOutline } from '@exquisite-chorus/shared/outline'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerEngine, PlayerState } from '../player/engine.ts'
import { PlayerContext } from '../player/usePlayer.ts'
import { beatTarget } from './beatTargets.ts'
import MusicMotion from './MusicMotion.tsx'

/** A player engine that plays whatever state the test sets, at the position it sets. */
function fakeEngine() {
  let state: PlayerState | null = null
  let at = 0
  const listeners = new Set<() => void>()
  const engine = {
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => state,
    position: () => at,
  } as unknown as PlayerEngine
  return {
    engine,
    set(next: PlayerState | null) {
      state = next
      for (const listener of listeners) listener()
    },
    seek(seconds: number) {
      at = seconds
    },
  }
}

const LOUD = encodeOutline(new Uint8Array(256).fill(250))

function playing(phase: PlayerState['phase'] = 'playing', bpm: number | null = 124): PlayerState {
  return {
    key: 'version:p1:4:mix',
    details: { title: 'Dm87', name: 'Dm87 v4', detail: 'v4 · mix · RAB', href: '/projects/p1?v=4', bpm },
    kind: 'file',
    trackIds: [],
    parts: [{ outline: LOUD, durationMs: 111_000 }],
    phase,
    length: 111,
    error: null,
    levels: {},
    soloed: [],
    turnedDown: null,
  }
}

/** Runs the queued animation frame callbacks. */
let frames: FrameRequestCallback[] = []
function nextFrame() {
  const run = frames
  frames = []
  act(() => run.forEach((cb) => cb(0)))
}

function setup() {
  const fake = fakeEngine()
  render(
    <PlayerContext value={fake.engine}>
      <MusicMotion />
      <span data-testid="dot" ref={beatTarget} />
    </PlayerContext>,
  )
  const dot = document.querySelector<HTMLElement>('[data-testid="dot"]')!
  const vars = () => ({ beat: Number(dot.style.getPropertyValue('--beat')), loud: Number(dot.style.getPropertyValue('--loud')) })
  return { ...fake, vars }
}

function reduceMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    addEventListener() {},
    removeEventListener() {},
  }))
}

beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
  reduceMotion(false)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('MusicMotion', () => {
  it('pulses on the beat and follows the loudness while playing, then rests when paused', () => {
    const player = setup()
    act(() => player.set(playing()))
    player.seek(0)
    nextFrame()
    const onBeat = player.vars()
    expect(onBeat.beat).toBeCloseTo(0.875, 2)
    expect(onBeat.loud).toBeGreaterThan(0)

    // Just before the next beat the glow has faded.
    player.seek((60 / 124) * 0.97)
    nextFrame()
    expect(player.vars().beat).toBeLessThan(0.01)

    act(() => player.set(playing('paused')))
    expect(player.vars()).toEqual({ beat: 0, loud: 0 })
    expect(frames).toHaveLength(0)
  })

  it('follows a seek at once, as each frame reads the position', () => {
    const player = setup()
    act(() => player.set(playing()))
    // 44 beats in at 124 BPM is a bar's first beat.
    player.seek(44 * (60 / 124) + 1e-6)
    nextFrame()
    expect(player.vars().beat).toBeCloseTo(0.875, 2)
  })

  it('does not pulse a project without a tempo, but still follows the loudness', () => {
    const player = setup()
    act(() => player.set(playing('playing', null)))
    nextFrame()
    expect(player.vars().beat).toBe(0)
    expect(player.vars().loud).toBeGreaterThan(0)
  })

  it('runs nothing when the system asks for reduced motion', () => {
    reduceMotion(true)
    const player = setup()
    act(() => player.set(playing()))
    expect(frames).toHaveLength(0)
    expect(player.vars()).toEqual({ beat: 0, loud: 0 })
  })
})
