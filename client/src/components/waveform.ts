// The geometry behind the Waveform component, kept free of React so it can
// be checked on its own: how many bars fit a width and how loud each is,
// where the playhead sits, what time a click asks for, and when a recording's
// first sound comes late enough to point out, and how several files that
// play together combine into one outline.
import { decodeOutline, encodeOutline, OUTLINE_FLOOR_DB, OUTLINE_POINTS, toLevel } from '@exquisite-chorus/shared/outline'
import type { TrackLevel } from '../recordings/mixer.ts'

/** Bars sit this far apart, centre to centre, until there is one per outline point. */
const BAR_PITCH = 4

/** A recording whose first sound comes at least this late gets a "quiet until" label. */
const QUIET_LABEL_MIN_MS = 3_000

/** The shortest bar drawn for any sound, in px, so faint passages stay visible. */
const MIN_BAR_H = 2

/**
 * One level (0-255) per bar that fits `width`: a bar every 4 px, at most one
 * per outline point, each the loudest point it covers.
 */
function barLevels(levels: Uint8Array, width: number): number[] {
  const count = Math.max(1, Math.min(OUTLINE_POINTS, Math.floor(width / BAR_PITCH)))
  return Array.from({ length: count }, (_, bar) => {
    const start = Math.floor((bar * levels.length) / count)
    const end = Math.max(start + 1, Math.floor(((bar + 1) * levels.length) / count))
    let max = 0
    for (let i = start; i < end; i++) if (levels[i] > max) max = levels[i]
    return max
  })
}

/** An outline level back to peak amplitude (0-1) from its dB scale; silence stays 0. */
function amplitude(level: number): number {
  return level === 0 ? 0 : 10 ** (((level / 255 - 1) * -OUTLINE_FLOOR_DB) / 20)
}

/** How loud a track plays at a level: 0 when muted, else its volume. */
export const gainOf = (level: TrackLevel): number => (level.muted ? 0 : level.volume)

/** The longest of these lengths in ms, 0 when none is known: the time axis files that play together share. */
export const longestMs = (parts: readonly { durationMs?: number | null }[]): number =>
  Math.max(0, ...parts.map((part) => part.durationMs ?? 0))

/** One file that plays in a mix: its outline, its length, and how loud it plays (0 when muted). */
export interface MixPart {
  outline?: string | null
  durationMs?: number | null
  gain: number
}

/**
 * One encoded outline for files that play together from the same start:
 * each audible part's peaks, scaled by its gain and summed point by point
 * over `lengthMs` (the longest part when left out), so a part that ends
 * early is silent after its end. Summing peaks overstates overlaps a little,
 * which drawing hides, as bars are scaled to the loudest. Null when there is
 * nothing to draw from: no parts, or an audible part without an outline or,
 * among several, without a length.
 */
export function mixOutline(parts: readonly MixPart[], lengthMs?: number | null): string | null {
  if (parts.length === 0) return null
  const audible = parts.filter((part) => part.gain > 0)
  const decoded = audible.map((part) => decodeOutline(part.outline))
  if (decoded.some((levels) => levels === null)) return null
  if (parts.length === 1) return audible.length ? (parts[0].outline as string) : encodeOutline(new Uint8Array(OUTLINE_POINTS))
  if (audible.some((part) => !part.durationMs || part.durationMs <= 0)) return null
  const length = lengthMs && lengthMs > 0 ? lengthMs : longestMs(parts)
  if (length <= 0) return null
  const mixed = new Uint8Array(OUTLINE_POINTS)
  for (let i = 0; i < OUTLINE_POINTS; i++) {
    const start = (i * length) / OUTLINE_POINTS
    const end = ((i + 1) * length) / OUTLINE_POINTS
    let sum = 0
    audible.forEach((part, p) => {
      const duration = part.durationMs as number
      if (start >= duration) return
      const levels = decoded[p] as Uint8Array
      const first = Math.floor((start / duration) * OUTLINE_POINTS)
      const last = Math.min(OUTLINE_POINTS, Math.max(first + 1, Math.ceil((end / duration) * OUTLINE_POINTS)))
      let peak = 0
      for (let j = first; j < last; j++) peak = Math.max(peak, amplitude(levels[j]))
      sum += part.gain * peak
    })
    mixed[i] = toLevel(sum)
  }
  return encodeOutline(mixed)
}

/**
 * Each bar's height in px, 0 for silence. Heights follow amplitude, not
 * decibels, scaled so the recording's loudest bar is `maxHeight`: the stored
 * dB scale would draw nearly every bar of a loud track at full height and
 * hide its shape.
 */
export function barHeights(levels: Uint8Array, width: number, maxHeight: number): number[] {
  const amps = barLevels(levels, width).map(amplitude)
  const loudest = Math.max(...amps)
  return amps.map((amp) => (amp === 0 ? 0 : Math.max(MIN_BAR_H, (amp / loudest) * maxHeight)))
}

/** When the first sound starts, in ms, if that is late enough to label; else null. */
export function quietUntilMs(levels: Uint8Array, durationMs: number | null): number | null {
  if (!durationMs || durationMs <= 0) return null
  const first = levels.findIndex((level) => level > 0)
  if (first < 0) return null
  const ms = (first / levels.length) * durationMs
  return ms >= QUIET_LABEL_MIN_MS ? ms : null
}

/** The playhead's x across `width`, kept inside it; 0 without a usable length. */
export function playheadX(positionMs: number, durationMs: number | null, width: number): number {
  if (!durationMs || durationMs <= 0) return 0
  return clamp(positionMs / durationMs, 0, 1) * width
}

/** The time a click at `fraction` of the width asks for, kept within the recording. */
export function seekTime(fraction: number, durationMs: number): number {
  return clamp(fraction, 0, 1) * durationMs
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
