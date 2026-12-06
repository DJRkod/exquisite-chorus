// The one rule for when a version earns the "Exquisite" badge: lossless audio,
// all three how-it-was-made answers stated with AI "None", and a project with a
// key, a BPM, a genre and a mood. The server runs it for the feed and the
// project page runs it against live project state, so both use this file.
//
// The badge is never stored: callers work it out from current facts each time.
//
// Like vocabulary.ts this is a LEAF loaded through Node's type stripping, so it
// imports types only and every declaration stays erasable.
import type { AiLevel, EffectsLevel, PostProcessingLevel } from './vocabulary.js'

/** Lossless by their base type alone: WAV, FLAC and AIFF. */
const LOSSLESS_TYPES = new Set([
  'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave',
  'audio/flac', 'audio/x-flac',
  'audio/aiff', 'audio/x-aiff',
])

/**
 * MP4 audio types. ALAC and AAC both use them, so one counts as lossless only
 * when the uploader declared `;codecs=alac` after reading the file.
 */
export const MP4_AUDIO_TYPES: readonly string[] = ['audio/mp4', 'audio/x-m4a']

/**
 * Whether a declared content type is lossless audio. Case, spaces and quoted
 * parameter values don't matter. The type is the sender's word; the file's
 * contents are not inspected.
 */
export function isLosslessType(contentType: string): boolean {
  const [base, ...params] = contentType.toLowerCase().split(';').map((part) => part.trim())
  if (LOSSLESS_TYPES.has(base)) return true
  if (!MP4_AUDIO_TYPES.includes(base)) return false
  return params.some((param) => {
    const [name, value = ''] = param.split('=').map((part) => part.trim())
    return name === 'codecs' && value.replace(/^"(.*)"$/, '$1') === 'alac'
  })
}

/** The facts about one version the rule needs. */
export interface ExquisiteVersion {
  /** Whether the version's recording has a lossless type; false with no recording. */
  losslessAudio: boolean
  postProcessing?: PostProcessingLevel | null
  effects?: EffectsLevel | null
  ai?: AiLevel | null
}

/** The project tags the rule needs, as the API returns them. */
export interface ExquisiteProject {
  musicalKey: string | null
  bpm: number | null
  genres: readonly string[]
  moods: readonly string[]
}

/** Whether the project has the key, BPM, genre and mood every Exquisite version needs. */
export function hasExquisiteTags(project: ExquisiteProject): boolean {
  return project.musicalKey != null && project.bpm != null && project.genres.length > 0 && project.moods.length > 0
}

/** Whether a version is Exquisite on its project right now. */
export function isExquisite(version: ExquisiteVersion, project: ExquisiteProject): boolean {
  return (
    version.losslessAudio &&
    version.postProcessing != null &&
    version.effects != null &&
    version.ai === 'None' &&
    hasExquisiteTags(project)
  )
}
