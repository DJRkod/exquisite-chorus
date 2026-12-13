// The shared outline module lives in `shared`, which has no test runner, so
// it is checked here. Signals are synthesized tones and silence.
import {
  OUTLINE_LENGTH,
  OUTLINE_POINTS,
  createOutlineAccumulator,
  decodeOutline,
  encodeOutline,
  isOutline,
  outlineFromChannels,
} from '@exquisite-chorus/shared/outline'
import { describe, expect, it } from 'vitest'

const RATE = 8000

/** A sine of the given peak amplitude, `seconds` long. */
function tone(seconds: number, amplitude = 1, hz = 441): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE))
  for (let i = 0; i < out.length; i++) out[i] = amplitude * Math.sin((2 * Math.PI * hz * i) / RATE)
  return out
}

function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

describe('outline levels', () => {
  it('gives 256 points', () => {
    expect(outlineFromChannels([tone(2)])).toHaveLength(OUTLINE_POINTS)
    expect(OUTLINE_POINTS).toBe(256)
  })

  it('maps a full-scale sine to the top and digital silence to 0', () => {
    for (const level of outlineFromChannels([tone(2)])) expect(level).toBeGreaterThanOrEqual(250)
    expect([...outlineFromChannels([new Float32Array(RATE * 2)])].every((l) => l === 0)).toBe(true)
  })

  it('maps -30 dBFS to about the middle and -60 dBFS or below to 0', () => {
    const half = outlineFromChannels([tone(2, 10 ** (-30 / 20))])
    for (const level of half) expect(Math.abs(level - 128)).toBeLessThanOrEqual(2)
    expect([...outlineFromChannels([tone(2, 10 ** (-60 / 20))])].every((l) => l === 0)).toBe(true)
    expect([...outlineFromChannels([tone(2, 10 ** (-70 / 20))])].every((l) => l === 0)).toBe(true)
  })

  it('puts the first sound of a late-starting take within one slice of where it starts', () => {
    const levels = outlineFromChannels([concat(new Float32Array(45 * RATE), tone(66))])
    const first = levels.findIndex((l) => l > 0)
    const slice = 111 / OUTLINE_POINTS
    expect(Math.abs(first * slice - 45)).toBeLessThanOrEqual(slice)
  })

  it('gives the same outline however the samples are chunked', () => {
    const samples = concat(new Float32Array(3 * RATE), tone(4, 0.5), tone(2, 0.05))
    const whole = createOutlineAccumulator()
    whole.push(samples)
    const chunked = createOutlineAccumulator()
    let at = 0
    for (const size of [1, 7, 1000, 4095, 333, 12345]) {
      chunked.push(samples.subarray(at, at + size))
      at += size
    }
    chunked.push(samples.subarray(at))
    expect(chunked.finish()).toEqual(whole.finish())
  })

  it('still gives 256 finite points for a recording shorter than 256 frames', () => {
    const levels = outlineFromChannels([tone(100 / RATE)])
    expect(levels).toHaveLength(OUTLINE_POINTS)
    for (const level of levels) expect(Number.isFinite(level)).toBe(true)
    expect(outlineFromChannels([new Float32Array(0)])).toHaveLength(OUTLINE_POINTS)
  })

  it('averages channels: a left-only tone equals a mono tone at half amplitude', () => {
    const left = tone(2, 0.8)
    const stereo = outlineFromChannels([left, new Float32Array(left.length)])
    expect(stereo).toEqual(outlineFromChannels([tone(2, 0.4)]))
  })
})

describe('outline encoding', () => {
  const every = Uint8Array.from({ length: 256 }, (_, i) => i)

  it('round-trips every byte value in 344 characters', () => {
    const text = encodeOutline(every)
    expect(text).toHaveLength(OUTLINE_LENGTH)
    expect(OUTLINE_LENGTH).toBe(344)
    expect(decodeOutline(text)).toEqual(every)
  })

  it('accepts a valid outline', () => {
    expect(isOutline(encodeOutline(every))).toBe(true)
  })

  it.each([
    ['a number', 5],
    ['an array', [...every]],
    ['a 343-character string', encodeOutline(every).slice(1)],
    ['a 345-character string', `${encodeOutline(every)}A`],
    ['invalid characters', `${'*'.repeat(342)}==`],
    ['a string that decodes to the wrong byte count', `${'A'.repeat(343)}=`],
  ])('rejects %s', (_label, value) => {
    expect(isOutline(value)).toBe(false)
  })

  it('decodes an invalid outline to null', () => {
    expect(decodeOutline('AAAA')).toBeNull()
  })
})
