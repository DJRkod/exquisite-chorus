import { decodeOutline, encodeOutline } from '@exquisite-chorus/shared/outline'
import { describe, expect, it } from 'vitest'
import { beatAt, loudnessAt, type LoudPart } from './beat.ts'

const BEAT_124 = 60 / 124

/** A part whose outline is `level` everywhere after `silent` points. */
function part(level: number, { silent = 0, durationMs = 100_000, gain = 1 } = {}): LoudPart {
  const levels = decodeOutline(encodeOutline(Uint8Array.from({ length: 256 }, (_, i) => (i < silent ? 0 : level))))
  return { levels, durationMs, gain }
}

describe('beatAt', () => {
  it('peaks on the downbeat, is softer on the other beats, and fades before the next beat', () => {
    expect(beatAt(0, 124).pulse).toBeCloseTo(0.875, 3)
    expect(beatAt(BEAT_124 + 1e-6, 124).pulse).toBeCloseTo(0.56, 3)
    expect(beatAt(BEAT_124 * 0.98, 124).pulse).toBeLessThan(0.001)
  })

  it('makes every 4th beat the strong one, counted from the start, also mid-song', () => {
    // 20 s at 124 BPM is beat 41.33; beat 44 is the next downbeat.
    const strong = beatAt(44 * BEAT_124 + 1e-6, 124).pulse
    const weak = beatAt(42 * BEAT_124 + 1e-6, 124).pulse
    expect(strong).toBeCloseTo(0.875, 3)
    expect(weak).toBeCloseTo(0.56, 3)
    expect(beatAt(44 * BEAT_124 + 1e-6, 124).logo).toBeGreaterThan(beatAt(45 * BEAT_124 + 1e-6, 124).logo)
  })

  it('pulses the logo by at most a fifth of its size, at rest between beats', () => {
    expect(beatAt(0, 124).logo).toBeCloseTo(0.286, 3)
    expect(beatAt(BEAT_124 * 0.9, 124).logo).toBeLessThan(0.001)
  })

  it('stays at rest without a tempo', () => {
    expect(beatAt(3, null)).toEqual({ pulse: 0, logo: 0 })
    expect(beatAt(3, 0)).toEqual({ pulse: 0, logo: 0 })
  })

  it('still pulses every beat at a fast tempo, but more softly', () => {
    const beat = 60 / 248
    expect(beatAt(0, 248).pulse).toBeCloseTo(0.875 / 2, 3)
    expect(beatAt(beat + 1e-6, 248).pulse).toBeCloseTo(0.56 / 2, 3)
  })
})

describe('loudnessAt', () => {
  it('is 0 for silence and grows with the level', () => {
    const quiet = part(0)
    expect(loudnessAt([quiet], 10)).toBe(0)
    expect(loudnessAt([part(150)], 10)).toBeLessThan(loudnessAt([part(250)], 10))
    expect(loudnessAt([part(255)], 10)).toBeCloseTo(1, 5)
  })

  it('follows the loudest part that can be heard, leaving out muted ones', () => {
    const loud = part(250)
    const soft = part(150)
    expect(loudnessAt([soft, loud], 10)).toBe(loudnessAt([loud], 10))
    expect(loudnessAt([soft, { ...loud, gain: 0 }], 10)).toBe(loudnessAt([soft], 10))
  })

  it('reads silence before a part comes in and after it ends', () => {
    // 64 silent points of 256 over 100 s: quiet until 25 s.
    const late = part(250, { silent: 64 })
    expect(loudnessAt([late], 10)).toBe(0)
    expect(loudnessAt([late], 50)).toBeGreaterThan(0.5)
    expect(loudnessAt([late], 120)).toBe(0)
  })

  it('moves smoothly between outline points', () => {
    const steps = decodeOutline(encodeOutline(Uint8Array.from({ length: 256 }, (_, i) => (i % 2 ? 255 : 200))))
    const at = (seconds: number) => loudnessAt([{ levels: steps, durationMs: 256_000, gain: 1 }], seconds)
    // Point i covers [i, i+1) s; halfway between two centres reads between their levels.
    expect(at(1.0)).toBeGreaterThan(at(0.5))
    expect(at(1.0)).toBeLessThan(at(1.5))
  })

  it('ignores a part without an outline or a length', () => {
    expect(loudnessAt([{ levels: null, durationMs: 1000, gain: 1 }], 0.5)).toBe(0)
    expect(loudnessAt([{ ...part(250), durationMs: null }], 0.5)).toBe(0)
  })
})
