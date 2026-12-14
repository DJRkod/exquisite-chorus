// The numbers behind the music-driven effects, kept free of the DOM so they
// can be checked on their own: how strongly the played waveform glows and
// the logo dot grows at a moment of a song with a stated tempo, and how loud
// what plays is at that moment, read from the saved outlines.
import { amplitude } from '../components/waveform.ts'

/** Every 4th beat, counted from the start, is a bar's first beat. */
const BEATS_PER_BAR = 4

/** How strong the waveform's beat glow is at its peak. */
const PULSE_STRENGTH = 0.7

/** How much the logo dot grows on a beat, as a share of its size. */
const LOGO_GROWTH = 0.22

/** Above this tempo the pulse softens in proportion, so fast songs glow rather than flash. */
const SOFTEN_ABOVE_BPM = 124

/** Raises loudness to this power, so quiet passages stay dim and loud ones stand out. */
const LOUDNESS_CURVE = 2.2

export interface Beat {
  /** The played waveform's extra glow, 0 at rest. */
  pulse: number
  /** What the logo dot's scale adds to 1, 0 at rest. */
  logo: number
}

const REST: Beat = { pulse: 0, logo: 0 }

/** The beat effects `seconds` into a song at `bpm`; at rest without a tempo. */
export function beatAt(seconds: number, bpm: number | null | undefined): Beat {
  if (!bpm || bpm <= 0 || !Number.isFinite(seconds) || seconds < 0) return REST
  const beats = (seconds * bpm) / 60
  const index = Math.floor(beats)
  const fade = 1 - (beats - index)
  const downbeat = index % BEATS_PER_BAR === 0
  const soften = Math.min(1, SOFTEN_ABOVE_BPM / bpm)
  return {
    pulse: PULSE_STRENGTH * fade ** 3 * (downbeat ? 1.25 : 0.8) * soften,
    logo: LOGO_GROWTH * fade ** 4 * (downbeat ? 1.3 : 1) * soften,
  }
}

/** One file that plays: its decoded outline, its length, and how loud it plays (0 when muted). */
export interface LoudPart {
  levels: Uint8Array | null
  durationMs: number | null
  gain: number
}

/** A part's amplitude (0-1) `seconds` in, between the two nearest outline points; 0 outside it. */
function partAmplitude({ levels, durationMs }: LoudPart, seconds: number): number {
  if (!levels || !durationMs || durationMs <= 0) return 0
  const fraction = (seconds * 1000) / durationMs
  if (fraction < 0 || fraction >= 1) return 0
  // Each point stands for its slice's centre.
  const at = Math.max(0, fraction * levels.length - 0.5)
  const first = Math.min(levels.length - 1, Math.floor(at))
  const second = Math.min(levels.length - 1, first + 1)
  const mix = at - first
  return amplitude(levels[first]) * (1 - mix) + amplitude(levels[second]) * mix
}

/**
 * How loud what plays is `seconds` in, 0 (silent) to 1: the loudest part
 * that can be heard there, at its level. The loudest part rather than their
 * sum, as summing several loud stems saturates and would never vary.
 */
export function loudnessAt(parts: readonly LoudPart[], seconds: number): number {
  let loudest = 0
  for (const part of parts) {
    if (part.gain <= 0) continue
    loudest = Math.max(loudest, partAmplitude(part, seconds) * part.gain)
  }
  return Math.min(1, loudest) ** LOUDNESS_CURVE
}
