// Turns parsed MIDI into plain rectangles. Time is ticks scaled by a fixed
// width per beat, so tempo never changes the picture.
import type { ParsedMidi } from './parseMidi.ts'

export const MAX_DRAWN_NOTES = 10_000

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const MIN_NOTE_WIDTH = 2

export function noteName(pitch: number) {
  return `${NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`
}

export interface PianoRollOptions {
  /** Pixels per quarter note. */
  pixelsPerBeat?: number
  rowHeight?: number
}

export interface NoteRect {
  x: number
  y: number
  width: number
  height: number
  pitch: number
  track: number
}

export interface PianoRollLayout {
  rects: NoteRect[]
  /** x of every bar line, from the start to the end of the last bar. */
  barLines: number[]
  width: number
  height: number
  summary: { noteCount: number; barCount: number; lowest: string | null; highest: string | null }
  /** More notes than MAX_DRAWN_NOTES, so only the first ones are in rects. */
  truncated: boolean
}

export function pianoRollLayout(midi: ParsedMidi, options: PianoRollOptions = {}): PianoRollLayout {
  const { pixelsPerBeat = 48, rowHeight = 8 } = options
  const { notes, ticksPerQuarter } = midi
  const px = pixelsPerBeat / ticksPerQuarter

  if (notes.length === 0) {
    return {
      rects: [],
      barLines: [],
      width: 0,
      height: 0,
      summary: { noteCount: 0, barCount: 0, lowest: null, highest: null },
      truncated: false,
    }
  }

  let low = 127
  let high = 0
  let end = 0
  for (const n of notes) {
    low = Math.min(low, n.pitch)
    high = Math.max(high, n.pitch)
    end = Math.max(end, n.start + n.length)
  }

  const { numerator, denominator } = midi.timeSignature ?? { numerator: 4, denominator: 4 }
  const ticksPerBar = (numerator * ticksPerQuarter * 4) / denominator
  const barCount = Math.max(1, Math.ceil(end / ticksPerBar))
  const barLines = Array.from({ length: barCount + 1 }, (_, i) => i * ticksPerBar * px)

  const rects = notes.slice(0, MAX_DRAWN_NOTES).map((n) => ({
    x: n.start * px,
    y: (high - n.pitch) * rowHeight,
    width: Math.max(MIN_NOTE_WIDTH, n.length * px),
    height: rowHeight,
    pitch: n.pitch,
    track: n.track,
  }))

  return {
    rects,
    barLines,
    width: barLines[barCount],
    height: (high - low + 1) * rowHeight,
    summary: { noteCount: notes.length, barCount, lowest: noteName(low), highest: noteName(high) },
    truncated: notes.length > MAX_DRAWN_NOTES,
  }
}
