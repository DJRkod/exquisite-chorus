// A recording's loudness outline: the small summary a waveform draws. The
// browser measures it when a file is picked and the backfill script measures
// it with ffmpeg, both through the accumulator below, so the two agree. The
// server only checks its shape.
//
// An outline is 256 levels, one byte each: the peak of its slice of the
// recording on a fixed scale from -60 dBFS (0, drawn as silence) to 0 dBFS
// (255). It travels and is stored as base64, 344 characters. The fixed length
// doubles as the format's version.
//
// Like recordings.ts this is a LEAF loaded through Node's type stripping: no
// imports, and every declaration stays erasable.

/** How many levels an outline holds. */
export const OUTLINE_POINTS = 256

/** The quietest level drawn as sound, in dBFS; anything at or below it is 0. */
export const OUTLINE_FLOOR_DB = -60

/** An encoded outline's length in base64 characters: 344. */
export const OUTLINE_LENGTH = 4 * Math.ceil(OUTLINE_POINTS / 3)

/**
 * Frames per block. Peaks are kept per block as samples stream in, so a long
 * file never has to be held whole; the blocks are reduced to 256 points at
 * the end.
 */
const BLOCK_FRAMES = 64

/** Frames mixed to mono at a time, so a long recording is never copied whole. */
const MIX_FRAMES = 65_536

export interface OutlineAccumulator {
  /** Adds the next mono samples, in order. Chunk sizes do not matter. */
  push(samples: Float32Array): void
  /**
   * Adds the next frames of every channel, averaged to mono. The browser and
   * the backfill both mix through here, so a mono or stereo 44.1 kHz file
   * gives the same outline either way; the browser resamples other rates.
   */
  pushChannels(channels: readonly Float32Array[]): void
  /** The 256 levels of everything pushed so far. */
  finish(): Uint8Array
}

/** Streams mono samples into an outline. */
export function createOutlineAccumulator(): OutlineAccumulator {
  const blocks: number[] = []
  let frames = 0
  let peak = 0
  const push = (samples: Float32Array) => {
    for (let i = 0; i < samples.length; i++) {
      const level = Math.abs(samples[i])
      if (level > peak) peak = level
      frames++
      if (frames % BLOCK_FRAMES === 0) {
        blocks.push(peak)
        peak = 0
      }
    }
  }
  return {
    push,
    pushChannels(channels) {
      const length = channels[0]?.length ?? 0
      const mono = new Float32Array(Math.min(length, MIX_FRAMES))
      for (let start = 0; start < length; start += MIX_FRAMES) {
        const chunk = mono.subarray(0, Math.min(MIX_FRAMES, length - start))
        chunk.fill(0)
        for (const channel of channels) {
          for (let i = 0; i < chunk.length; i++) chunk[i] += channel[start + i] / channels.length
        }
        push(chunk)
      }
    },
    finish() {
      const all = frames % BLOCK_FRAMES === 0 ? blocks : [...blocks, peak]
      const levels = new Uint8Array(OUTLINE_POINTS)
      if (all.length === 0) return levels
      for (let i = 0; i < OUTLINE_POINTS; i++) {
        const start = Math.floor((i * frames) / OUTLINE_POINTS)
        const end = Math.floor(((i + 1) * frames) / OUTLINE_POINTS)
        const first = Math.min(Math.floor(start / BLOCK_FRAMES), all.length - 1)
        const last = Math.min(Math.max(first + 1, Math.ceil(end / BLOCK_FRAMES)), all.length)
        let max = 0
        for (let b = first; b < last; b++) if (all[b] > max) max = all[b]
        levels[i] = toLevel(max)
      }
      return levels
    },
  }
}

/** A peak amplitude (0-1) as a byte on the outline's dB scale; louder than 1 stays 255. */
export function toLevel(peak: number): number {
  if (!(peak > 0)) return 0
  const db = 20 * Math.log10(peak)
  const level = Math.round(((db - OUTLINE_FLOOR_DB) / -OUTLINE_FLOOR_DB) * 255)
  return Math.min(255, Math.max(0, level))
}

/** The outline of decoded audio, its channels averaged to mono. */
export function outlineFromChannels(channels: readonly Float32Array[]): Uint8Array {
  const accumulator = createOutlineAccumulator()
  accumulator.pushChannels(channels)
  return accumulator.finish()
}

/** The 256 levels as the 344-character string the API carries. */
export function encodeOutline(levels: Uint8Array): string {
  let binary = ''
  for (const level of levels) binary += String.fromCharCode(level)
  return btoa(binary)
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** The levels of an encoded outline, or null when it is not one. */
export function decodeOutline(value: unknown): Uint8Array | null {
  if (typeof value !== 'string' || value.length !== OUTLINE_LENGTH || !BASE64.test(value)) return null
  let binary: string
  try {
    binary = atob(value)
  } catch {
    return null
  }
  if (binary.length !== OUTLINE_POINTS) return null
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0))
}

/** Whether a value is an encoded outline: 344 base64 characters holding 256 levels. */
export function isOutline(value: unknown): value is string {
  return decodeOutline(value) !== null
}
