import { decodeOutline, encodeOutline } from '@exquisite-chorus/shared/outline'
import { describe, expect, it } from 'vitest'
import { barHeights, mixOutline, playheadX, quietUntilMs, seekTime } from './waveform.ts'

/** 256 levels: silence for the first `silentPoints`, then `level`. */
function lateStart(silentPoints: number, level = 200): Uint8Array {
  return Uint8Array.from({ length: 256 }, (_, i) => (i < silentPoints ? 0 : level))
}

describe('barHeights', () => {
  const ramp = Uint8Array.from({ length: 256 }, (_, i) => i)

  it('draws one bar per 4 px, up to one per point', () => {
    expect(barHeights(ramp, 640, 48)).toHaveLength(160)
    expect(barHeights(ramp, 300, 48)).toHaveLength(75)
    expect(barHeights(ramp, 2000, 48)).toHaveLength(256)
    expect(barHeights(ramp, 0, 48)).toHaveLength(1)
  })

  it('gives each bar the loudest point it covers, and silence no height', () => {
    // 160 bars over 256 points: bar 0 covers only point 0 (silence), the last bar point 255.
    const heights = barHeights(ramp, 640, 48)
    expect(heights[0]).toBe(0)
    expect(heights[150]).toBeGreaterThan(heights[100])
    expect(heights.at(-1)).toBe(48)
    const spike = new Uint8Array(256)
    spike[100] = 180
    expect(barHeights(spike, 300, 48).filter((h) => h > 0)).toEqual([48])
  })

  it('draws height in proportion to loudness, scaled to the recording’s loudest bar', () => {
    // 230 is about 6 dB below 255: half the amplitude, so half the height.
    const halves = Uint8Array.from({ length: 256 }, (_, i) => (i < 128 ? 255 : 230))
    const heights = barHeights(halves, 1024, 48)
    expect(heights[0]).toBe(48)
    expect(heights.at(-1)! / 48).toBeCloseTo(0.5, 1)
    // A quiet recording still fills the lane at its loudest.
    expect(new Set(barHeights(new Uint8Array(256).fill(128), 640, 48))).toEqual(new Set([48]))
  })

  it('keeps the faintest sound visible', () => {
    const faint = Uint8Array.from({ length: 256 }, (_, i) => (i < 128 ? 255 : 1))
    expect(barHeights(faint, 1024, 48).at(-1)).toBe(2)
  })
})

describe('quietUntilMs', () => {
  it('gives the start of the first sound when it comes at least 3 s in', () => {
    // 45 s of 111 s is point 103.7; point 104 starts at 45.09 s.
    const ms = quietUntilMs(lateStart(104), 111_000)
    expect(ms).toBeCloseTo((104 / 256) * 111_000)
  })

  it('gives nothing when sound starts sooner, never starts, or the length is unknown', () => {
    expect(quietUntilMs(lateStart(5), 111_000)).toBeNull() // about 2.2 s in
    expect(quietUntilMs(new Uint8Array(256), 111_000)).toBeNull()
    expect(quietUntilMs(lateStart(104), null)).toBeNull()
  })
})

describe('playheadX', () => {
  it('places the playhead along the width and keeps it inside', () => {
    expect(playheadX(44_000, 111_000, 640)).toBeCloseTo(253.7, 1)
    expect(playheadX(-5, 111_000, 640)).toBe(0)
    expect(playheadX(200_000, 111_000, 640)).toBe(640)
    expect(playheadX(5_000, null, 640)).toBe(0)
  })
})

describe('seekTime', () => {
  it('turns a fraction of the width into a time within the recording', () => {
    expect(seekTime(0.75, 111_000)).toBe(83_250)
    expect(seekTime(-0.2, 111_000)).toBe(0)
    expect(seekTime(1.3, 111_000)).toBe(111_000)
  })
})

describe('mixOutline', () => {
  const flat = (level: number) => encodeOutline(new Uint8Array(256).fill(level))
  const levels = (outline: string | null) => Array.from(decodeOutline(outline)!)

  it('gives one audible part’s outline back unchanged', () => {
    const solo = encodeOutline(lateStart(128))
    expect(mixOutline([{ outline: solo, durationMs: 111_000, gain: 0.5 }])).toBe(solo)
  })

  it('draws one muted part as silence, whether or not it has an outline', () => {
    const silence = Array(256).fill(0)
    expect(levels(mixOutline([{ outline: flat(200), durationMs: 111_000, gain: 0 }]))).toEqual(silence)
    expect(levels(mixOutline([{ outline: null, durationMs: null, gain: 0 }]))).toEqual(silence)
  })

  it('makes two parts together at least as loud as the louder one at every point', () => {
    const mixed = levels(mixOutline([
      { outline: flat(200), durationMs: 60_000, gain: 1 },
      { outline: flat(150), durationMs: 60_000, gain: 1 },
    ]))
    expect(mixed.every((level) => level >= 200)).toBe(true)
  })

  it('leaves a muted part out, so the shape is the other part’s', () => {
    const late = encodeOutline(lateStart(128))
    const mixed = levels(mixOutline([
      { outline: flat(250), durationMs: 60_000, gain: 0 },
      { outline: late, durationMs: 60_000, gain: 1 },
    ]))
    expect(mixed.slice(0, 128).every((level) => level === 0)).toBe(true)
    expect(mixed.slice(128).every((level) => level === 200)).toBe(true)
  })

  it('keeps a part silent for its first half quiet there, under the parts that play', () => {
    const mixed = levels(mixOutline([
      { outline: flat(100), durationMs: 60_000, gain: 1 },
      { outline: encodeOutline(lateStart(128, 220)), durationMs: 60_000, gain: 1 },
    ]))
    expect(mixed[10]).toBe(100)
    expect(mixed[200]).toBeGreaterThanOrEqual(220)
  })

  it('lays parts on one time axis, so a part half as long is silent for the second half', () => {
    const mixed = levels(mixOutline([
      { outline: flat(0), durationMs: 120_000, gain: 1 },
      { outline: flat(200), durationMs: 60_000, gain: 1 },
    ]))
    expect(mixed.slice(0, 128).every((level) => level === 200)).toBe(true)
    expect(mixed.slice(128).every((level) => level === 0)).toBe(true)
  })

  it('gives nothing without parts, or when an audible part has no outline or length', () => {
    expect(mixOutline([])).toBeNull()
    expect(mixOutline([{ outline: flat(200), durationMs: 60_000, gain: 1 }, { outline: null, durationMs: 60_000, gain: 1 }])).toBeNull()
    expect(mixOutline([{ outline: flat(200), durationMs: 60_000, gain: 1 }, { outline: flat(200), durationMs: null, gain: 1 }])).toBeNull()
    expect(mixOutline([{ outline: 'not an outline', durationMs: 60_000, gain: 1 }])).toBeNull()
  })

  it('ignores a muted part that has no outline', () => {
    const solo = flat(180)
    const mixed = mixOutline([{ outline: solo, durationMs: 60_000, gain: 1 }, { outline: null, durationMs: null, gain: 0 }])
    expect(levels(mixed).every((level) => level === 180)).toBe(true)
  })
})
