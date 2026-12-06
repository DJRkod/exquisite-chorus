import { describe, expect, it } from 'vitest'
import type { MidiNote, ParsedMidi } from './parseMidi.ts'
import { MAX_DRAWN_BARS, MAX_DRAWN_NOTES, pianoRollLayout } from './pianoRollLayout.ts'

function note(pitch: number, start: number, length: number): MidiNote {
  return { pitch, start, length, velocity: 90, track: 0 }
}

function midi(notes: MidiNote[], timeSignature: ParsedMidi['timeSignature'] = null): ParsedMidi {
  return { ticksPerQuarter: 100, notes, timeSignature }
}

describe('pianoRollLayout', () => {
  const options = { pixelsPerBeat: 40, rowHeight: 10 }

  it('spans only the pitches used, one row per semitone, highest on top', () => {
    const layout = pianoRollLayout(midi([note(60, 0, 100), note(64, 100, 100), note(62, 200, 100)]), options)
    const byPitch = new Map(layout.rects.map((r) => [r.pitch, r]))
    expect(byPitch.get(64)!.y).toBe(0)
    expect(byPitch.get(62)!.y).toBe(20)
    expect(byPitch.get(60)!.y).toBe(40)
    expect(layout.height).toBe(50)
    expect(layout.summary.lowest).toBe('C4')
    expect(layout.summary.highest).toBe('E4')
  })

  it('scales x and width with ticks at a fixed pixels per beat', () => {
    const layout = pianoRollLayout(midi([note(60, 0, 100), note(60, 150, 50)]), options)
    expect(layout.rects.map((r) => [r.x, r.width])).toEqual([
      [0, 40],
      [60, 20],
    ])
  })

  it('draws bar lines every four beats by default', () => {
    const layout = pianoRollLayout(midi([note(60, 0, 100), note(60, 700, 100)]), options)
    expect(layout.barLines).toEqual([0, 160, 320])
    expect(layout.summary.barCount).toBe(2)
    expect(layout.width).toBe(320)
  })

  it('follows a 3/4 time signature', () => {
    const layout = pianoRollLayout(midi([note(60, 0, 100), note(60, 500, 100)], { numerator: 3, denominator: 4 }), options)
    expect(layout.barLines).toEqual([0, 120, 240])
    expect(layout.summary.barCount).toBe(2)
  })

  it('counts beats by the denominator in 6/8', () => {
    const layout = pianoRollLayout(midi([note(60, 0, 100)], { numerator: 6, denominator: 8 }), options)
    // A bar is six eighth notes = three quarter notes = 300 ticks.
    expect(layout.barLines).toEqual([0, 120])
  })

  it('counts at least one bar when there are notes', () => {
    expect(pianoRollLayout(midi([note(60, 0, 1)]), options).summary.barCount).toBe(1)
  })

  it('gives a lone narrow note a visible width', () => {
    const layout = pianoRollLayout(midi([note(60, 0, 1)]), options)
    expect(layout.rects[0].width).toBeGreaterThanOrEqual(2)
  })

  it('draws the first 10,000 of 12,000 notes and flags it', () => {
    const notes = Array.from({ length: 12_000 }, (_, i) => note(40 + (i % 30), i * 10, 10))
    const layout = pianoRollLayout(midi(notes), options)
    expect(MAX_DRAWN_NOTES).toBe(10_000)
    expect(layout.rects).toHaveLength(10_000)
    expect(layout.truncated).toBe(true)
    expect(layout.summary.noteCount).toBe(12_000)
  })

  it('is not truncated at the cap', () => {
    const notes = Array.from({ length: 10_000 }, (_, i) => note(60, i, 1))
    expect(pianoRollLayout(midi(notes), options).truncated).toBe(false)
  })

  it('names the range with sharps and octaves, middle C as C4', () => {
    expect(pianoRollLayout(midi([note(61, 0, 1)])).summary).toMatchObject({ lowest: 'C#4', highest: 'C#4' })
    expect(pianoRollLayout(midi([note(21, 0, 1), note(127, 0, 1)])).summary).toMatchObject({ lowest: 'A0', highest: 'G9' })
  })

  it('draws at most a fixed number of bars, however late a note starts', () => {
    // 400 ticks a bar in 4/4; the second note starts a million bars in.
    const layout = pianoRollLayout(midi([note(60, 0, 100), note(62, 400_000_000, 100)]), options)
    expect(layout.summary.barCount).toBe(1_000_001)
    expect(layout.rects.map((r) => r.pitch)).toEqual([60])
    expect(layout.barLines).toHaveLength(2)
    expect(layout.width).toBe(160)
    expect(layout.truncated).toBe(true)
  })

  it('keeps a note that runs past the drawn bars inside the drawing', () => {
    const layout = pianoRollLayout(midi([note(60, 0, 400 * (MAX_DRAWN_BARS + 50))]), options)
    expect(layout.barLines).toHaveLength(MAX_DRAWN_BARS + 1)
    expect(layout.rects[0].width).toBe(layout.width)
  })

  it('falls back to 4/4 for a time signature with no beats', () => {
    const layout = pianoRollLayout(midi([note(60, 0, 800)], { numerator: 0, denominator: 4 }), options)
    expect(layout.summary.barCount).toBe(2)
  })

  it('handles a file with no notes', () => {
    const layout = pianoRollLayout(midi([]), options)
    expect(layout.rects).toEqual([])
    expect(layout.summary).toEqual({ noteCount: 0, barCount: 0, lowest: null, highest: null })
    expect(layout.truncated).toBe(false)
  })
})
