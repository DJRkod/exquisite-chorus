import { describe, expect, it } from 'vitest'
import { barLevels, playheadX, quietUntilMs, seekTime } from './waveform.ts'

/** 256 levels: silence for the first `silentPoints`, then `level`. */
function lateStart(silentPoints: number, level = 200): Uint8Array {
  return Uint8Array.from({ length: 256 }, (_, i) => (i < silentPoints ? 0 : level))
}

describe('barLevels', () => {
  const ramp = Uint8Array.from({ length: 256 }, (_, i) => i)

  it('draws one bar per 4 px, up to one per point', () => {
    expect(barLevels(ramp, 640)).toHaveLength(160)
    expect(barLevels(ramp, 300)).toHaveLength(75)
    expect(barLevels(ramp, 2000)).toHaveLength(256)
  })

  it('gives each bar the loudest point it covers', () => {
    const bars = barLevels(ramp, 640)
    // 160 bars over 256 points: bar 0 covers point 0, bar 1 points 1 and 2, bar 2 point 3.
    expect(bars.slice(0, 3)).toEqual([0, 2, 3])
    expect(bars.at(-1)).toBe(255)
    const spike = new Uint8Array(256)
    spike[100] = 180
    expect(Math.max(...barLevels(spike, 300))).toBe(180)
  })

  it('never draws fewer than one bar', () => {
    expect(barLevels(ramp, 0)).toHaveLength(1)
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
