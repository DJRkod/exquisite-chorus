import { describe, expect, it } from 'vitest'
import { MidiParseError, parseMidi } from './parseMidi.ts'

function vlq(n: number): number[] {
  const out = [n & 0x7f]
  while ((n >>= 7) > 0) out.unshift((n & 0x7f) | 0x80)
  return out
}

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const u16 = (n: number) => [(n >> 8) & 255, n & 255]

function header(format: number, tracks: number, division = 96) {
  return [...ascii('MThd'), ...u32(6), ...u16(format), ...u16(tracks), ...u16(division)]
}

function track(...events: number[][]) {
  const body = [...events.flat(), ...vlq(0), 0xff, 0x2f, 0x00]
  return [...ascii('MTrk'), ...u32(body.length), ...body]
}

const on = (delta: number, pitch: number, vel = 90, ch = 0) => [...vlq(delta), 0x90 | ch, pitch, vel]
const off = (delta: number, pitch: number, ch = 0) => [...vlq(delta), 0x80 | ch, pitch, 0]
const file = (...parts: number[][]) => new Uint8Array(parts.flat())

describe('parseMidi', () => {
  it('reads three notes from a format-0 file', () => {
    const bytes = file(
      header(0, 1, 480),
      track(on(0, 60), off(480, 60), on(0, 64, 100), off(240, 64), on(240, 67, 50), off(960, 67)),
    )
    const midi = parseMidi(bytes)
    expect(midi.ticksPerQuarter).toBe(480)
    expect(midi.timeSignature).toBeNull()
    expect(midi.notes).toEqual([
      { pitch: 60, start: 0, length: 480, velocity: 90, track: 0 },
      { pitch: 64, start: 480, length: 240, velocity: 100, track: 0 },
      { pitch: 67, start: 960, length: 960, velocity: 50, track: 0 },
    ])
  })

  it('accepts an ArrayBuffer', () => {
    const bytes = file(header(0, 1), track(on(0, 60), off(10, 60)))
    const midi = parseMidi(bytes.buffer)
    expect(midi.notes).toHaveLength(1)
  })

  it('parses running status like explicit status', () => {
    const explicit = file(header(0, 1), track(on(0, 60), on(10, 62), off(10, 60), off(10, 62)))
    const running = file(
      header(0, 1),
      track([0, 0x90, 60, 90], [10, 62, 90], [10, 0x80, 60, 0], [10, 62, 0]),
    )
    const expected = parseMidi(explicit).notes
    expect(parseMidi(running).notes).toEqual(expected)
    expect(expected.map((n) => [n.pitch, n.start, n.length])).toEqual([
      [60, 0, 20],
      [62, 10, 20],
    ])
  })

  it('keeps running status across a meta event, as many sequencers write it', () => {
    const midi = parseMidi(
      file(header(0, 1), track([0, 0x90, 60, 90], [0, 0xff, 0x01, 0x01, 0x41], [10, 60, 0])),
    )
    expect(midi.notes).toEqual([{ pitch: 60, start: 0, length: 10, velocity: 90, track: 0 }])
  })

  it('treats note-on with velocity 0 as a note-off', () => {
    const midi = parseMidi(file(header(0, 1), track(on(0, 60), on(100, 60, 0))))
    expect(midi.notes).toEqual([{ pitch: 60, start: 0, length: 100, velocity: 90, track: 0 }])
  })

  it('skips sysex and meta events without shifting timing, and captures the time signature', () => {
    const bytes = file(
      header(0, 1, 96),
      track(
        [0, 0xff, 0x58, 0x04, 6, 3, 24, 8],
        [0, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20],
        on(0, 60),
        [48, 0xf0, 0x03, 1, 2, 0xf7],
        [48, 0xff, 0x01, 0x03, ...ascii('abc')],
        off(0, 60),
        [10, 0xf7, 0x02, 9, 9],
        on(0, 62),
        off(20, 62),
      ),
    )
    const midi = parseMidi(bytes)
    expect(midi.timeSignature).toEqual({ numerator: 6, denominator: 8 })
    expect(midi.notes.map((n) => [n.pitch, n.start, n.length])).toEqual([
      [60, 0, 96],
      [62, 106, 20],
    ])
  })

  it('skips program and channel-pressure events that have one data byte', () => {
    const bytes = file(header(0, 1), track([0, 0xc0, 5], [0, 0xd0, 40], on(0, 60), off(30, 60)))
    expect(parseMidi(bytes).notes).toHaveLength(1)
  })

  it('merges format-1 tracks and keeps their track index', () => {
    const bytes = file(
      header(1, 3),
      track([0, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20]),
      track(on(0, 72), off(100, 72)),
      track(on(50, 48, 80, 1), off(100, 48, 1)),
    )
    const midi = parseMidi(bytes)
    expect(midi.notes).toEqual([
      { pitch: 72, start: 0, length: 100, velocity: 90, track: 1 },
      { pitch: 48, start: 50, length: 100, velocity: 80, track: 2 },
    ])
  })

  it('closes a note with no note-off at the end of its track', () => {
    const bytes = file(header(0, 1), track(on(0, 60), [...vlq(200), 0xff, 0x01, 0x00]))
    const midi = parseMidi(bytes)
    expect(midi.notes).toEqual([{ pitch: 60, start: 0, length: 200, velocity: 90, track: 0 }])
  })

  it('sorts notes by start then pitch', () => {
    const bytes = file(header(0, 1), track(on(0, 67), on(0, 60), off(10, 67), off(0, 60)))
    expect(parseMidi(bytes).notes.map((n) => n.pitch)).toEqual([60, 67])
  })

  it('ignores a few padding bytes after the last track', () => {
    const midi = parseMidi(file(header(0, 1), track(on(0, 60), off(5, 60)), [0, 0, 0]))
    expect(midi.notes).toHaveLength(1)
  })

  it('skips unknown chunks', () => {
    const unknown = [...ascii('XXXX'), ...u32(3), 1, 2, 3]
    const midi = parseMidi(file(header(0, 1), unknown, track(on(0, 60), off(5, 60))))
    expect(midi.notes).toHaveLength(1)
  })

  it('throws a typed error for a truncated track', () => {
    const whole = file(header(0, 1), track(on(0, 60), off(100, 60)))
    const cut = whole.slice(0, whole.length - 6)
    expect(() => parseMidi(cut)).toThrow(MidiParseError)
  })

  it('throws a typed error for format 2', () => {
    expect(() => parseMidi(file(header(2, 1), track(on(0, 60), off(5, 60))))).toThrow(MidiParseError)
  })

  it('throws a typed error for SMPTE timing', () => {
    expect(() => parseMidi(file(header(0, 1, 0xe728), track(on(0, 60), off(5, 60))))).toThrow(MidiParseError)
  })

  it('throws a typed error when the file is not MIDI', () => {
    expect(() => parseMidi(new Uint8Array(ascii('hello world, not midi')))).toThrow(MidiParseError)
  })
})
