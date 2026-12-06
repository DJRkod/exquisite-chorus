// Turns parsed MIDI into plain rectangles. Time is ticks scaled by a fixed
// width per beat, so tempo never changes the picture.
import type { ParsedMidi } from './parseMidi.ts'

export const MAX_DRAWN_NOTES = 10_000
/**
 * The drawing stops after this many bars. A note can start any number of
 * ticks in, so without a limit one late note in a small file could make a
 * drawing millions of pixels wide.
 */
export const MAX_DRAWN_BARS = 500

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const MIN_NOTE_WIDTH = 2

function noteName(pitch: number) {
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
}

export interface PianoRollLayout {
  rects: NoteRect[]
  /** x of every drawn bar line, from the start to the end of the last drawn bar. */
  barLines: number[]
  width: number
  height: number
  summary: { noteCount: number; barCount: number; lowest: string | null; highest: string | null }
  /** Some notes are left out: past MAX_DRAWN_NOTES, or after MAX_DRAWN_BARS. */
  truncated: boolean
}

/** The file's time signature, or 4/4 when it has none or one that can't be counted. */
function barShape(midi: ParsedMidi) {
  const sig = midi.timeSignature
  return sig && sig.numerator >= 1 && sig.denominator >= 1 && sig.denominator <= 64 ? sig : { numerator: 4, denominator: 4 }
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

  const { numerator, denominator } = barShape(midi)
  const ticksPerBar = (numerator * ticksPerQuarter * 4) / denominator
  const barCount = Math.max(1, Math.ceil(end / ticksPerBar))

  // Notes are sorted by start, so the drawn ones are a prefix.
  const limit = MAX_DRAWN_BARS * ticksPerBar
  const drawn = notes.filter((n) => n.start < limit).slice(0, MAX_DRAWN_NOTES)
  let drawnEnd = 0
  for (const n of drawn) drawnEnd = Math.max(drawnEnd, Math.min(n.start + n.length, limit))
  const drawnBars = Math.min(MAX_DRAWN_BARS, Math.max(1, Math.ceil(drawnEnd / ticksPerBar)))
  const barLines = Array.from({ length: drawnBars + 1 }, (_, i) => i * ticksPerBar * px)
  const width = barLines[drawnBars]

  const rects = drawn.map((n) => ({
    x: n.start * px,
    y: (high - n.pitch) * rowHeight,
    width: Math.min(width - n.start * px, Math.max(MIN_NOTE_WIDTH, n.length * px)),
    height: rowHeight,
    pitch: n.pitch,
  }))

  return {
    rects,
    barLines,
    width,
    height: (high - low + 1) * rowHeight,
    summary: { noteCount: notes.length, barCount, lowest: noteName(low), highest: noteName(high) },
    truncated: drawn.length < notes.length,
  }
}
