// Typed descriptions ("cello", "Shoegaze") on Other skills, needs, genres and
// moods. They are labels only: matching never reads them. Skill and need
// descriptions are stored as a Map from entry to a short list, so this module
// is the one place that validates them on the way in and flattens them on the
// way out.
//
// Entries saved before an entry could carry several descriptions hold a single
// string. plainNotes reads one as a one-item list, and no route saves a loaded
// document with doc.save(): Mongoose wraps such a string in memory but marks
// the Map's wildcard path as changed, so the save would lose it. Every write
// stores lists, so ordinary saves convert old documents with no script to run.
import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { fitsChars, visibleText } from '@exquisite-chorus/shared/text'
import { OTHER, OTHER_SKILLS, SKILL_NOTE_MAX, SKILL_NOTES_PER_ENTRY } from '@exquisite-chorus/shared/vocabulary'
import { HttpError, isRecord } from './http.js'
import { textLimit } from './text.js'

/** The stored shape: a Mongoose Map on a document, a plain object from `.lean()`. */
export type StoredNotes =
  | Map<string, readonly string[] | string>
  | Record<string, readonly string[] | string>
  | null
  | undefined

/** The schema type of a skillNotes or needNotes field. */
export const NOTES_SCHEMA = {
  type: Map,
  of: {
    type: [{ type: String, trim: true, validate: textLimit(SKILL_NOTE_MAX) }],
    validate: {
      validator: (list: unknown) => !Array.isArray(list) || list.length <= SKILL_NOTES_PER_ENTRY,
      message: `At most ${SKILL_NOTES_PER_ENTRY} descriptions per entry`,
    },
  },
}

function noteText(raw: unknown, label: string): string {
  const text = typeof raw === 'string' ? visibleText(raw) : ''
  if (typeof raw !== 'string' || !fitsChars(text, SKILL_NOTE_MAX)) {
    throw new HttpError(400, `${label} must be text of at most ${SKILL_NOTE_MAX} characters`)
  }
  return text
}

/**
 * Descriptions for the chosen Other entries, or undefined when the field was
 * not sent. Each entry takes a list; empty descriptions are dropped, repeats
 * (ignoring case) are kept once, and an entry left with none is omitted.
 */
export function parseSkillNotes(raw: unknown, chosen: readonly Skill[], label: string): SkillNotes | undefined {
  if (raw === undefined) return undefined
  if (!isRecord(raw) || Array.isArray(raw)) throw new HttpError(400, `${label} must map Other entries to descriptions`)
  const notes: SkillNotes = {}
  for (const [entry, value] of Object.entries(raw)) {
    if (!(OTHER_SKILLS as readonly string[]).includes(entry) || !chosen.includes(entry as Skill)) {
      throw new HttpError(400, `${label} can only describe Other entries you chose`)
    }
    if (!Array.isArray(value)) throw new HttpError(400, `${label} must list each entry's descriptions`)
    const list: string[] = []
    for (const item of value) {
      const text = noteText(item, label)
      if (text && !list.some((kept) => kept.toLowerCase() === text.toLowerCase())) list.push(text)
    }
    if (list.length > SKILL_NOTES_PER_ENTRY) {
      throw new HttpError(400, `${label} can hold at most ${SKILL_NOTES_PER_ENTRY} descriptions per entry`)
    }
    if (list.length) notes[entry as Skill] = list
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

/** Plain description lists from either stored shape; a legacy single string reads as a one-item list. */
export function plainNotes(stored: StoredNotes): SkillNotes {
  if (!stored) return {}
  const entries = stored instanceof Map ? [...stored.entries()] : Object.entries(stored)
  return Object.fromEntries(entries.map(([entry, value]) => [entry, typeof value === 'string' ? [value] : [...value]])) as SkillNotes
}

/** The descriptions whose entries are still chosen. */
export function keptNotes(stored: StoredNotes, chosen: readonly Skill[]): SkillNotes {
  return Object.fromEntries(Object.entries(plainNotes(stored)).filter(([entry]) => chosen.includes(entry as Skill))) as SkillNotes
}
