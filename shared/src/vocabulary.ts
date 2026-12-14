// The tag and skill vocabulary, first drafted by the clickable prototype's demo
// content (prototype/README.md). Single source of truth for client pickers,
// server-side validation, and the Mongoose model enums.
//
// This file is a LEAF: it imports nothing. That constraint is what lets it be
// both the runtime list and the type source without a build step:
//
// - Consumers import values from '@exquisite-chorus/shared/vocabulary'. The
//   package has no compiled output, so the exports map points at this source
//   file. tsx (server dev), vitest, and Vite (client) compile TypeScript
//   directly, and the compiled server on Node 24 loads it through native type
//   stripping: the workspace symlink resolves to a real path outside
//   node_modules, and everything here is erasable syntax (`as const`, types).
//   Leaf-ness matters because Node does not rewrite specifiers, so the file
//   must never import another module.
// - The package root ('.') stays types-only: vocabulary VALUES always come
//   through the './vocabulary' subpath, which keeps the two contracts distinct.
//
// Keep every declaration erasable (no enums, no parameter properties).
//
// It also holds the two rules for when skills match: who a need fits
// (fitsNeed, matchingSkills) and what fills a need (skillsMatch). Plain
// functions are erasable too.

/**
 * The groups the skill picker shows, in order. They are only for display: a
 * group like "Folk" is not a family, and matching follows SKILL_FAMILIES.
 */
export const SKILL_CATEGORIES = {
  Voice: ['Vocals', 'Choir', 'Other voice'],
  'Guitar & bass': ['Guitar', 'Electric guitar', 'Bass', 'Other Guitar'],
  Folk: ['Banjo', 'Mandolin', 'Harmonica', 'Sitar', 'Other folk'],
  'Drums & percussion': ['Percussion', 'Drums', 'Tambourine', 'Maracas', 'Xylophone', 'Other Percussion'],
  Keys: ['Keys', 'Piano', 'Organ', 'Accordion', 'Other Keys'],
  Electronic: ['Synth', 'Turntables', 'Samples', 'MIDI', 'Modular', 'Other electronic'],
  Strings: ['Strings', 'Violin', 'Cello', 'Harp', 'Other Strings'],
  Brass: ['Brass', 'Trumpet', 'French horn', 'Other Brass'],
  Woodwinds: ['Woodwinds', 'Saxophone', 'Clarinet', 'Flute', 'Recorder', 'Bagpipes', 'Other Woodwinds'],
  Other: ['Other instrument'],
  Studio: ['Production', 'Mixing', 'Mastering', 'Lyrics', 'Other studio skill'],
} as const

/** Every skill, in picker order. */
export const SKILLS = Object.values(SKILL_CATEGORIES).flat() as readonly Skill[]

/** What a user can play or do, and what a project can ask for. */
export type Skill = (typeof SKILL_CATEGORIES)[keyof typeof SKILL_CATEGORIES][number]

/**
 * Families and their members. Two members of one family never match each other.
 *
 * - Who a need fits (fitsNeed): a family player fits a need for any member,
 *   but a named member's player does not fit a need for the family, since a
 *   family request often wants more than one instrument can give. A player of
 *   the family's Other entry ("Other strings") still fits it, since Other is
 *   vague.
 * - What fills a need (skillsMatch): a family and each of its members match
 *   both ways, so a Xylophone part fills a Percussion need.
 */
export const SKILL_FAMILIES: Readonly<Partial<Record<Skill, readonly Skill[]>>> = {
  Strings: ['Violin', 'Cello', 'Harp', 'Other Strings'],
  Brass: ['Trumpet', 'French horn', 'Other Brass'],
  Woodwinds: ['Saxophone', 'Clarinet', 'Flute', 'Recorder', 'Bagpipes', 'Other Woodwinds'],
  Percussion: ['Drums', 'Tambourine', 'Maracas', 'Xylophone', 'Other Percussion'],
  Keys: ['Piano', 'Organ', 'Accordion', 'Other Keys'],
  Guitar: ['Electric guitar', 'Other Guitar'],
  Vocals: ['Other voice'],
}

/**
 * The entries that can carry a short typed description ("cello"). The text is
 * only a label: matching still goes by the entry.
 */
export const OTHER_SKILLS: readonly Skill[] = [
  'Other Strings', 'Other Brass', 'Other Woodwinds', 'Other Percussion', 'Other Keys', 'Other Guitar',
  'Other voice', 'Other folk', 'Other electronic', 'Other instrument', 'Other studio skill',
]

/**
 * A skill as people read it. The stored names of six Other entries are
 * capitalised ("Other Strings"); they show in sentence case like the rest
 * ("Other strings", "Other voice"). The stored names never change, so saved
 * skills and needs keep matching. Any other text comes back unchanged.
 */
export function skillLabel(skill: string): string {
  return (OTHER_SKILLS as readonly string[]).includes(skill) ? `Other ${skill.slice('Other '.length).toLowerCase()}` : skill
}

/** The longest description an Other entry, genre or mood can carry. */
export const SKILL_NOTE_MAX = 40

/** The most descriptions one Other entry can carry. */
export const SKILL_NOTES_PER_ENTRY = 5

/**
 * Typed descriptions, by Other entry, in the order they were typed:
 * { 'Other Strings': ['viola', 'contrabass'] }. On a need, each description is
 * its own open slot.
 */
export type SkillNotes = Partial<Record<Skill, readonly string[]>>

const familyOf = (skill: Skill): Skill | undefined =>
  (Object.keys(SKILL_FAMILIES) as Skill[]).find((family) => SKILL_FAMILIES[family]!.includes(skill))

/**
 * Whether a part for `a` fills a need for `b` (or the reverse): the rule for
 * filling needs, used by remainingNeeds.
 */
export function skillsMatch(a: Skill, b: Skill): boolean {
  return a === b || familyOf(a) === b || familyOf(b) === a
}

/**
 * Whether someone who plays `plays` fits a need for `need`: the same skill, a
 * member of the family they play, or the family of the Other entry they play.
 */
export function fitsNeed(plays: Skill, need: Skill): boolean {
  return plays === need || familyOf(need) === plays || (OTHER_SKILLS.includes(plays) && familyOf(plays) === need)
}

/** Every need a player of one of `skills` fits, each once. */
export function matchingSkills(skills: readonly Skill[]): Skill[] {
  return SKILLS.filter((candidate) => skills.some((skill) => fitsNeed(skill, candidate)))
}

/**
 * The needs a new version still has after the parts it added: each part fills
 * at most one need and each need is filled at most once. Exact matches are
 * taken first across every part, then family matches (skillsMatch), each time
 * the first unfilled need in list order. So Saxophone added to
 * [Woodwinds, Saxophone] fills Saxophone and leaves Woodwinds.
 */
export function remainingNeeds(needs: readonly Skill[], added: readonly Skill[]): Skill[] {
  const open = [...needs]
  const unplaced: Skill[] = []
  for (const part of added) {
    const exact = open.indexOf(part)
    if (exact >= 0) open.splice(exact, 1)
    else unplaced.push(part)
  }
  for (const part of unplaced) {
    const family = open.findIndex((need) => skillsMatch(part, need))
    if (family >= 0) open.splice(family, 1)
  }
  return open
}

/**
 * The needs, with their descriptions, that a new version still has after the
 * parts it added. A described need has one slot per description, and one when
 * it has none; remainingNeeds fills the slots, so the earlier descriptions of
 * an entry are filled first. Descriptions are never compared with anything.
 */
export function remainingDescribedNeeds(
  { needs, needNotes }: { needs: readonly Skill[]; needNotes: SkillNotes },
  added: readonly Skill[],
): { needs: Skill[]; needNotes: SkillNotes } {
  const slots = needs.flatMap((need) => Array<Skill>(Math.max(1, needNotes[need]?.length ?? 0)).fill(need))
  const open = remainingNeeds(slots, added)
  const remaining: { needs: Skill[]; needNotes: SkillNotes } = { needs: [], needNotes: {} }
  for (const need of needs) {
    const left = open.filter((slot) => slot === need).length
    if (left === 0) continue
    remaining.needs.push(need)
    const notes = needNotes[need] ?? []
    if (notes.length) remaining.needNotes[need] = notes.slice(notes.length - left)
  }
  return remaining
}

/** The last genre and the last mood: the owner can type what it means. */
export const OTHER = 'Other'

/** Project genres. */
export const GENRES = [
  'Indie', 'Folk', 'Lo-fi', 'Hip-hop', 'R&B', 'Jazz', 'Electronic', 'Rock',
  'Pop', 'Soul', 'Funk', 'Blues', 'Country', 'Metal', 'Punk', 'Classical', 'Ambient', 'Reggae',
  OTHER,
] as const

export type Genre = (typeof GENRES)[number]

/** Project moods. */
export const MOODS = [
  'Mellow', 'Dreamy', 'Upbeat', 'Dark', 'Driving',
  'Melancholy', 'Romantic', 'Epic', 'Playful', 'Tense', 'Hopeful', 'Aggressive',
  OTHER,
] as const

export type Mood = (typeof MOODS)[number]

/** The 12 note names, spellings as in the prototype (mixed sharps and flats). */
export const KEY_NOTE_NAMES = [
  'C',
  'C♯',
  'D',
  'E♭',
  'E',
  'F',
  'F♯',
  'G',
  'A♭',
  'A',
  'B♭',
  'B',
] as const

/** The two modes a key can be in. */
export const KEY_MODES = ['major', 'minor'] as const

/** All 24 keys as the app displays them: note + mode, e.g. 'G major'. */
export const MUSICAL_KEYS = [
  'C major',
  'C minor',
  'C♯ major',
  'C♯ minor',
  'D major',
  'D minor',
  'E♭ major',
  'E♭ minor',
  'E major',
  'E minor',
  'F major',
  'F minor',
  'F♯ major',
  'F♯ minor',
  'G major',
  'G minor',
  'A♭ major',
  'A♭ minor',
  'A major',
  'A minor',
  'B♭ major',
  'B♭ minor',
  'B major',
  'B minor',
] as const

export type MusicalKey = (typeof MUSICAL_KEYS)[number]

/** How much a track was cleaned up: noise reduction, pitch and time correction and the like. */
export const POST_PROCESSING_LEVELS = [
  'Raw', 'Minimal', 'Lightly Corrected', 'Heavily Corrected', 'Fully Processed',
] as const

/** How much traditional effect a track carries: delay, distortion, chorus and the like. */
export const EFFECTS_LEVELS = ['Raw', 'Light', 'Heavy', 'Full'] as const

/** How much of a track was made with AI. */
export const AI_LEVELS = ['None', 'Minimal', 'Medium', 'Full'] as const

export type PostProcessingLevel = (typeof POST_PROCESSING_LEVELS)[number]
export type EffectsLevel = (typeof EFFECTS_LEVELS)[number]
export type AiLevel = (typeof AI_LEVELS)[number]

/**
 * The three optional answers a sender gives about how a version was made, by
 * field name, each with its steps from least to most. Stored as step names.
 */
export const LEVEL_SCALES = {
  postProcessing: POST_PROCESSING_LEVELS,
  effects: EFFECTS_LEVELS,
  ai: AI_LEVELS,
} as const

export type LevelField = keyof typeof LEVEL_SCALES

/** The fields of LEVEL_SCALES, in the order forms and cards show them. */
export const LEVEL_FIELDS = Object.keys(LEVEL_SCALES) as LevelField[]
