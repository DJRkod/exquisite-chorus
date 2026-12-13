// The geometry behind the Waveform component, kept free of React so it can
// be checked on its own: how many bars fit a width and how loud each is,
// where the playhead sits, what time a click asks for, and when a recording's
// first sound comes late enough to point out.
import { OUTLINE_FLOOR_DB, OUTLINE_POINTS } from '@exquisite-chorus/shared/outline'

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
