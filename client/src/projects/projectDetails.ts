// A project's describable details (title, BPM, key, genres, moods and the note
// to contributors) as form fields: the limits, the checks, and the conversions
// to and from the API. New Project and Edit project both use these, so the two
// forms keep the same rules.
import type { ProjectDto, UpdateProjectRequest } from '@exquisite-chorus/shared'
import { charCount, visibleText } from '@exquisite-chorus/shared/text'
import { KEY_MODES, OTHER } from '@exquisite-chorus/shared/vocabulary'

// Mirror the server's project limits (server/src/models/project.model.ts);
// the server still decides.
export const TITLE_MAX = 140
export const DESCRIPTION_MAX = 2000
export const BPM_MIN = 20
export const BPM_MAX = 400

export const TITLE_REQUIRED = 'Give your project a title.'
export const BPM_INVALID = `BPM must be a whole number from ${BPM_MIN} to ${BPM_MAX}.`

export type KeyMode = (typeof KEY_MODES)[number]

/** The fields as typed: every value is the form's text, not yet trimmed. */
export interface ProjectDetails {
  title: string
  bpm: string
  keyNote: string
  keyMode: KeyMode
  genres: string[]
  /** Typed genre, kept only while the genres include 'Other'. */
  genreNote: string
  moods: string[]
  moodNote: string
  description: string
}

export const EMPTY_PROJECT_DETAILS: ProjectDetails = {
  title: '',
  bpm: '',
  keyNote: '',
  keyMode: 'major',
  genres: [],
  genreNote: '',
  moods: [],
  moodNote: '',
  description: '',
}

export interface ProjectDetailErrors {
  title?: string
  bpm?: string
}

/**
 * The BPM as it will be saved: undefined when left blank, NaN when the text is
 * not a number (`1e`, `-`), so validation reports it instead of dropping it.
 */
export function bpmOf(d: ProjectDetails): number | undefined {
  const text = d.bpm.trim()
  return text ? Number(text) : undefined
}

export function validateDetails(d: ProjectDetails): ProjectDetailErrors {
  const errors: ProjectDetailErrors = {}
  const title = visibleText(d.title)
  if (!title) errors.title = TITLE_REQUIRED
  else if (charCount(title) > TITLE_MAX) errors.title = `Keep the title under ${TITLE_MAX + 1} characters.`
  const bpm = bpmOf(d)
  if (bpm !== undefined && (!Number.isInteger(bpm) || bpm < BPM_MIN || bpm > BPM_MAX)) errors.bpm = BPM_INVALID
  return errors
}

/** The key as the API stores it, e.g. 'G major', or null when not set. */
export function musicalKey(d: ProjectDetails): string | null {
  return d.keyNote ? `${d.keyNote} ${d.keyMode}` : null
}

/** The typed Other description, trimmed; empty unless the tags include Other and it shows something. */
export function otherNote(tags: readonly string[], note: string): string {
  return tags.includes(OTHER) ? visibleText(note) : ''
}

export function detailsFromProject(p: ProjectDto): ProjectDetails {
  // Split on the last space: 'C♯ minor' is note 'C♯', mode 'minor'.
  const key = p.musicalKey ?? ''
  const space = key.lastIndexOf(' ')
  const mode = key.slice(space + 1)
  const hasKey = space > 0
  return {
    title: p.title,
    bpm: p.bpm === null ? '' : String(p.bpm),
    keyNote: hasKey ? key.slice(0, space) : '',
    keyMode: hasKey && (KEY_MODES as readonly string[]).includes(mode) ? (mode as KeyMode) : 'major',
    genres: [...p.genres],
    genreNote: p.genreNote ?? '',
    moods: [...p.moods],
    moodNote: p.moodNote ?? '',
    description: p.description ?? '',
  }
}

/**
 * The PATCH body for an edit. Every detail is sent, with null clearing a blank
 * one, so the saved project matches the form exactly.
 */
export function updateFromDetails(d: ProjectDetails): UpdateProjectRequest {
  return {
    title: visibleText(d.title),
    description: visibleText(d.description) || null,
    bpm: bpmOf(d) ?? null,
    musicalKey: musicalKey(d),
    genres: d.genres,
    genreNote: otherNote(d.genres, d.genreNote) || null,
    moods: d.moods,
    moodNote: otherNote(d.moods, d.moodNote) || null,
  }
}
