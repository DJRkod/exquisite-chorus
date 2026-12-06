// Typed descriptions ("cello", "Shoegaze") on Other skills, needs, genres and
// moods. They are labels only: matching never reads them. Skill and need
// descriptions are stored as a Map keyed by entry, so this module is the one
// place that validates them on the way in and flattens them on the way out.
import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { charCount, visibleText } from '@exquisite-chorus/shared/text'
import { OTHER, OTHER_SKILLS, SKILL_NOTE_MAX } from '@exquisite-chorus/shared/vocabulary'
import { HttpError, isRecord } from './http.js'

/** The stored shape: a Mongoose Map on a document, a plain object from `.lean()`. */
export type StoredNotes = Map<string, string> | Record<string, string> | null | undefined

/** The trimmed description, '' when nothing in it is visible. */
function noteText(raw: unknown, label: string): string {
  const text = typeof raw === 'string' ? visibleText(raw) : ''
  if (typeof raw !== 'string' || charCount(text) > SKILL_NOTE_MAX) {
    throw new HttpError(400, `${label} must be text of at most ${SKILL_NOTE_MAX} characters`)
  }
  return text
}

/**
 * Descriptions for the chosen Other entries, or undefined when the field was
 * not sent. Empty descriptions are dropped rather than stored.
 */
export function parseSkillNotes(raw: unknown, chosen: readonly Skill[], label: string): SkillNotes | undefined {
  if (raw === undefined) return undefined
  if (!isRecord(raw) || Array.isArray(raw)) throw new HttpError(400, `${label} must map Other entries to descriptions`)
  const notes: SkillNotes = {}
  for (const [entry, value] of Object.entries(raw)) {
    if (!(OTHER_SKILLS as readonly string[]).includes(entry) || !chosen.includes(entry as Skill)) {
      throw new HttpError(400, `${label} can only describe Other entries you chose`)
    }
    const text = noteText(value, label)
    if (text) notes[entry as Skill] = text
  }
  return notes
}

/** A genre or mood description, or undefined when not sent; '' or null clears it. */
export function parseTagNote(raw: unknown, label: string): string | null | undefined {
  if (raw === undefined) return undefined
  if (raw === null) return null
  return noteText(raw, label) || null
}

/** A genre or mood description is only allowed while that list includes Other. */
export function checkTagNote(note: string | null | undefined, tags: readonly string[], name: string): void {
  if (note && !tags.includes(OTHER)) throw new HttpError(400, `Choose Other among the ${name} to describe it`)
}

/** Plain descriptions from either stored shape. */
export function plainNotes(stored: StoredNotes): SkillNotes {
  if (!stored) return {}
  const entries = stored instanceof Map ? [...stored.entries()] : Object.entries(stored)
  return Object.fromEntries(entries) as SkillNotes
}

/** The descriptions whose entries are still chosen. */
export function keptNotes(stored: StoredNotes, chosen: readonly Skill[]): SkillNotes {
  return Object.fromEntries(Object.entries(plainNotes(stored)).filter(([entry]) => chosen.includes(entry as Skill))) as SkillNotes
}
