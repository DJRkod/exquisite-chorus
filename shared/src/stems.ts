// Stems: how a version's list of separate tracks is built from the version it
// builds on, what the version adds, and the checks on a send. The server
// stores what these functions return and the contribute page previews the
// same result, so both sides agree on every rule.
//
// Like vocabulary.ts this is a LEAF loaded through Node's type stripping: it
// imports types only and every declaration stays erasable. Anything it needs
// from another module (whether a file is lossless, which part a MIDI or text
// file stands for) is worked out by the caller and passed in.
import type { Skill } from './vocabulary.js'

/**
 * Parts that describe work done on other stems rather than what a stem plays.
 * They tag edits and finished mixes and never label a stem.
 */
export const STUDIO_WORK = ['Production', 'Mixing', 'Mastering'] as const satisfies readonly Skill[]

export function isStudioWork(part: string): boolean {
  return (STUDIO_WORK as readonly string[]).includes(part)
}

/** One person's change to a stem: who re-uploaded it and what they did. */
export interface StemEdit {
  editorId: string
  tags: Skill[]
}

/** One stem a version plays. */
export interface StemEntry {
  recordingId: string
  /** What the stem plays, e.g. ['Bass']. */
  labels: Skill[]
  name: string | null
  /** Who played it. An edit keeps the original player. */
  playerId: string
  /** The version that uploaded this recording. */
  addedIn: number
  /** Edits from the first to the latest; empty for an original take. */
  edits: StemEdit[]
  /** The recording this edit replaced; null for an original take. */
  replaces: string | null
  /** 0 to 1. */
  volume: number
  muted: boolean
  /**
   * True on the one stem of a version made before stems: its full mix, which
   * holds every part added along its line. Kept wherever the stem is kept or
   * relabelled; absent on every other stem, whatever it is named.
   */
  fromMix?: true
}

/** What the sender does with one stem the base version plays. */
export type BaseStemChoice =
  | { recordingId: string; action: 'keep' }
  | { recordingId: string; action: 'leaveOut' }
  | { recordingId: string; action: 'replace'; with: string; tags: Skill[] }

export interface NewStem {
  recordingId: string
  labels: Skill[]
  name?: string
}

export interface StemLevel {
  recordingId: string
  volume: number
  muted: boolean
}

export type StemPlanError =
  | 'base-stem-missing'
  | 'unknown-base-stem'
  | 'duplicate-stem'
  | 'stem-needs-part'
  | 'studio-label'
  | 'edit-needs-tag'
  | 'replace-needs-file'

export interface StemPlanInput {
  base: readonly StemEntry[]
  /** Exactly one choice for every stem the base plays. */
  choices: readonly BaseStemChoice[]
  newStems: readonly NewStem[]
  /** The sender's user id. */
  sender: string
  /** The number the new version will get. */
  version: number
}

export type StemPlan = { ok: true; stems: StemEntry[] } | { ok: false; error: StemPlanError }

/**
 * The stems a new version plays: the base's stems in their order, kept or
 * swapped for an edit, minus the ones left out, then the new stems. Kept stems
 * and edits keep the base's level; new stems start at full volume.
 */
export function planStems({ base, choices, newStems, sender, version }: StemPlanInput): StemPlan {
  const baseIds = new Set(base.map((s) => s.recordingId))
  const chosen = new Map<string, BaseStemChoice>()
  for (const choice of choices) {
    if (!baseIds.has(choice.recordingId)) return { ok: false, error: 'unknown-base-stem' }
    if (chosen.has(choice.recordingId)) return { ok: false, error: 'duplicate-stem' }
    chosen.set(choice.recordingId, choice)
  }
  if (chosen.size !== baseIds.size) return { ok: false, error: 'base-stem-missing' }

  const stems: StemEntry[] = []
  for (const entry of base) {
    const choice = chosen.get(entry.recordingId)!
    if (choice.action === 'keep') stems.push(entry)
    else if (choice.action === 'replace') {
      if (choice.tags.length === 0) return { ok: false, error: 'edit-needs-tag' }
      stems.push({
        ...entry,
        recordingId: choice.with,
        addedIn: version,
        edits: [...entry.edits, { editorId: sender, tags: [...choice.tags] }],
        replaces: entry.recordingId,
      })
    }
  }
  for (const added of newStems) {
    const error = labelError(added.labels)
    if (error) return { ok: false, error }
    stems.push(newStemEntry(added, sender, version))
  }

  const ids = stems.map((s) => s.recordingId)
  if (new Set(ids).size !== ids.length) return { ok: false, error: 'duplicate-stem' }
  return { ok: true, stems }
}

/** The part a stem plays when nothing more is known about it. */
const OTHER_INSTRUMENT: Skill = 'Other instrument'

/** What a version made before stems calls its one stem, its full mix: every part is in it. */
export const MIX_STEM_NAME = 'Full mix'

/**
 * What the one stem of a version made before stems plays: the parts the
 * version lists, leaving out studio work, or Other instrument when none remain.
 */
export function mixStemLabels(skillsAdded: readonly Skill[]): Skill[] {
  const labels = skillsAdded.filter((part) => !isStudioWork(part))
  return labels.length > 0 ? [...labels] : [OTHER_INSTRUMENT]
}

/** What the author does with one of their version's own stems when editing its stems. */
export type StemEditChoice =
  | { recordingId: string; action: 'keep'; labels: Skill[]; name?: string }
  | { recordingId: string; action: 'replace'; with: NewStem[] }

export interface StemEditInput {
  /** Every stem the version plays now. */
  current: readonly StemEntry[]
  /** Exactly one choice for every stem the version itself uploaded; stems it kept from earlier versions are not named. */
  choices: readonly StemEditChoice[]
  newStems: readonly NewStem[]
  /** The version's author. */
  author: string
  version: number
}

export type StemEditPlan = { ok: true; stems: StemEntry[]; replaced: string[] } | { ok: false; error: StemPlanError }

function labelError(labels: readonly Skill[]): StemPlanError | null {
  if (labels.length === 0) return 'stem-needs-part'
  return labels.some(isStudioWork) ? 'studio-label' : null
}

/** A stem `player` uploads in `version`: an original take, at the given level. */
function newStemEntry(added: NewStem, player: string, version: number, volume = 1, muted = false): StemEntry {
  return {
    recordingId: added.recordingId,
    labels: [...added.labels],
    name: added.name ?? null,
    playerId: player,
    addedIn: version,
    edits: [],
    replaces: null,
    volume,
    muted,
  }
}

/**
 * A version's stems after its author edits them: each of its own stems
 * relabelled or replaced in place by one or more files, then new stems.
 * Stems it kept from earlier versions belong to those versions and stay as
 * they are. A replacement plays at the replaced stem's level and is the
 * author's own take, except one file replacing an edit, which is a new copy of
 * that edit and keeps its player and edit chain.
 */
export function planStemEdit({ current, choices, newStems, author, version }: StemEditInput): StemEditPlan {
  const own = new Set(current.filter((s) => isOwnStem(s, version)).map((s) => s.recordingId))
  const chosen = new Map<string, StemEditChoice>()
  for (const choice of choices) {
    if (!own.has(choice.recordingId)) return { ok: false, error: 'unknown-base-stem' }
    if (chosen.has(choice.recordingId)) return { ok: false, error: 'duplicate-stem' }
    chosen.set(choice.recordingId, choice)
  }
  if (chosen.size !== own.size) return { ok: false, error: 'base-stem-missing' }
  // Every file an edit brings in is new to the version: reusing one it plays
  // (replacing a stem with itself, swapping two) would let that file go while
  // the version still plays it.
  const playing = new Set(current.map((s) => s.recordingId))
  const incoming = [...choices.flatMap((c) => (c.action === 'replace' ? c.with : [])), ...newStems]
  if (incoming.some((added) => playing.has(added.recordingId))) return { ok: false, error: 'duplicate-stem' }

  const stems: StemEntry[] = []
  const replaced: string[] = []
  for (const entry of current) {
    const choice = chosen.get(entry.recordingId)
    if (!choice) stems.push(entry)
    else if (choice.action === 'keep') {
      const error = labelError(choice.labels)
      if (error) return { ok: false, error }
      stems.push({ ...entry, labels: [...choice.labels], name: choice.name ?? null })
    } else {
      if (choice.with.length === 0) return { ok: false, error: 'replace-needs-file' }
      for (const added of choice.with) {
        const error = labelError(added.labels)
        if (error) return { ok: false, error }
      }
      replaced.push(entry.recordingId)
      if (choice.with.length === 1 && entry.edits.length > 0) {
        const [copy] = choice.with
        stems.push({ ...entry, recordingId: copy.recordingId, labels: [...copy.labels], name: copy.name ?? null })
      } else stems.push(...choice.with.map((added) => newStemEntry(added, author, version, entry.volume, entry.muted)))
    }
  }
  for (const added of newStems) {
    const error = labelError(added.labels)
    if (error) return { ok: false, error }
    stems.push(newStemEntry(added, author, version))
  }

  const ids = stems.map((s) => s.recordingId)
  if (new Set(ids).size !== ids.length) return { ok: false, error: 'duplicate-stem' }
  return { ok: true, stems, replaced }
}

/** Whether this stem was uploaded by `version` (a new stem or an edit), not kept from an earlier one. */
export function isOwnStem(stem: StemEntry, version: number): boolean {
  return stem.addedIn === version
}

/** What one of a version's own stems adds: the latest edit's tags, or its labels when it is not an edit. */
function ownParts(stem: StemEntry): readonly Skill[] {
  return stem.edits.length > 0 ? stem.edits[stem.edits.length - 1].tags : stem.labels
}

export interface AddedPartsInput {
  stems: readonly StemEntry[]
  version: number
  /** The finished mix's tags, or null when the version has none. */
  finishedMixTags: readonly Skill[] | null
  /** The part each attached MIDI or text file stands for (MIDI, Lyrics). */
  attachmentParts: readonly Skill[]
}

/**
 * What a version adds: its new stems' labels, the latest tags on its edits and
 * its finished mix's tags. Attached MIDI or text files count only when the
 * version uploads no audio. In first-seen order, each once.
 */
export function addedParts({ stems, version, finishedMixTags, attachmentParts }: AddedPartsInput): Skill[] {
  const parts: Skill[] = []
  const add = (part: Skill) => {
    if (!parts.includes(part)) parts.push(part)
  }
  let uploadsAudio = finishedMixTags !== null
  for (const stem of stems) {
    if (!isOwnStem(stem, version)) continue
    uploadsAudio = true
    ownParts(stem).forEach(add)
  }
  finishedMixTags?.forEach(add)
  if (!uploadsAudio) attachmentParts.forEach(add)
  return parts
}

/**
 * What a version adds, counted for filling needs: one part per label of each
 * of its own stems (two stems labelled Other Strings count twice), then the
 * finished mix's tags and attached files' parts that no stem already supplies,
 * each once. Attached files count only when addedParts would count them.
 */
export function countedParts(input: AddedPartsInput): Skill[] {
  const parts: Skill[] = []
  for (const stem of input.stems) {
    if (isOwnStem(stem, input.version)) parts.push(...ownParts(stem))
  }
  const fromStems = new Set(parts)
  for (const part of addedParts(input)) if (!fromStems.has(part)) parts.push(part)
  return parts
}

/** Whether a version uploads at least one file: a new stem, an edit, a finished mix, or a MIDI or text file. */
export function uploadsAFile(input: {
  stems: readonly StemEntry[]
  version: number
  finishedMix: boolean
  attachments: number
}): boolean {
  return input.finishedMix || input.attachments > 0 || input.stems.some((s) => isOwnStem(s, input.version))
}

/** How far a stem's length may differ from the longest stem before the sender is warned. */
export const LENGTH_TOLERANCE_MS = 2000

/**
 * For each stem, whether its length differs from the longest stem's by more
 * than the tolerance, a sign it wasn't bounced from the song's first beat to
 * its end. Unknown lengths never warn.
 */
export function lengthWarnings(durationsMs: readonly (number | null | undefined)[]): boolean[] {
  const known = durationsMs.filter((d): d is number => typeof d === 'number')
  if (known.length < 2) return durationsMs.map(() => false)
  const longest = Math.max(...known)
  return durationsMs.map((d) => typeof d === 'number' && longest - d > LENGTH_TOLERANCE_MS)
}

/**
 * Whether a stems version's audio is all lossless: every stem it plays, and
 * its finished mix when it has one (null when it has none).
 */
export function stemsLossless(stemFlags: readonly boolean[], finishedMixLossless: boolean | null): boolean {
  return stemFlags.length > 0 && stemFlags.every(Boolean) && finishedMixLossless !== false
}

/** The stems with the given levels applied; refused when a level names another stem or is out of range. */
export function applyBalance(
  stems: readonly StemEntry[],
  levels: readonly StemLevel[],
): { ok: true; stems: StemEntry[] } | { ok: false } {
  const byId = new Map<string, StemLevel>()
  for (const level of levels) {
    const valid =
      typeof level.volume === 'number' &&
      Number.isFinite(level.volume) &&
      level.volume >= 0 &&
      level.volume <= 1 &&
      typeof level.muted === 'boolean'
    if (!valid || byId.has(level.recordingId)) return { ok: false }
    byId.set(level.recordingId, level)
  }
  if (![...byId.keys()].every((id) => stems.some((s) => s.recordingId === id))) return { ok: false }
  return {
    ok: true,
    stems: stems.map((s) => {
      const level = byId.get(s.recordingId)
      return level ? { ...s, volume: level.volume, muted: level.muted } : s
    }),
  }
}
