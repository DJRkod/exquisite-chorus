// Like vocabulary.ts this is a LEAF loaded through Node's type stripping, so it
// imports types only and every declaration stays erasable.
import type { AiLevel, EffectsLevel, PostProcessingLevel } from './vocabulary.js'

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

export interface ExquisiteProject {
  musicalKey: string | null
  bpm: number | null
  genres: readonly string[]
  moods: readonly string[]
}

export function hasExquisiteTags(project: ExquisiteProject): boolean {
  return project.musicalKey != null && project.bpm != null && project.genres.length > 0 && project.moods.length > 0
}

export function isExquisite(version: ExquisiteVersion, project: ExquisiteProject): boolean {
  return (
    version.losslessAudio &&
    version.postProcessing != null &&
    version.effects != null &&
    version.ai === 'None' &&
    hasExquisiteTags(project)
  )
}
