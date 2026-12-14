// One version of a project's mix. Version 1 is the owner's original track,
// created together with the project; every later version is a contribution
// someone submitted ("pass an amended track on to new contributors"). The
// version history the project page shows is these documents, newest first.
//
// A version made with stems lists every stem it plays (kept from the version
// it built on, edited, or new), so reading what it plays is one document read.
// A version made before stems has a single `recording` mix instead, which it
// plays as its one stem (playedStems) until its author changes it; a version
// that carries only MIDI or text files has neither.
import type { ContributionDto, ContributionLevels, FinishedMixDto, Skill, SkillNotes, StemDto, StemEntry } from '@exquisite-chorus/shared'
import { MIX_STEM_NAME, mixStemLabels } from '@exquisite-chorus/shared/stems'
import { LEVEL_SCALES, SKILLS } from '@exquisite-chorus/shared/vocabulary'
import { model, Schema, Types, type HydratedDocument } from 'mongoose'
import { NOTES_SCHEMA, type StoredNotes } from '../notes.js'
import { textLimit } from '../text.js'

export const NOTE_MAX = 500
/** Characters in a stem's optional name, e.g. '303'. */
export const STEM_NAME_MAX = 60
export const ORIGINAL_TRACK_NOTE = 'Original track'

/** One person's change to a stem, as stored. */
export interface StoredStemEdit {
  editor: Types.ObjectId
  tags: Skill[]
}

/** One stem a version plays, as stored (see StemEntry in shared/src/stems.ts). */
export interface StoredStem {
  recording: Types.ObjectId
  labels: Skill[]
  /** Absent when the sender gave the stem no name. */
  name?: string
  /** Who played it; an edit keeps the original player. */
  player: Types.ObjectId
  /** The version that uploaded this recording. */
  addedIn: number
  /** Edits from the first to the latest; empty for an original take. */
  edits: StoredStemEdit[]
  /** The recording this edit replaced; absent for an original take. */
  replaces?: Types.ObjectId
  volume: number
  muted: boolean
  /** True on a version's full mix from before stems (see StemEntry); absent otherwise. */
  fromMix?: boolean
}

/** A version's finished mix: one rendered file and the work it shows. */
export interface StoredFinishedMix {
  recording: Types.ObjectId
  tags: Skill[]
}

export interface ContributionFields extends ContributionLevels {
  project: Types.ObjectId
  contributor: Types.ObjectId
  /** 1 = the owner's original track; one document per version. */
  version: number
  /** Absent on legacy entries; null for the original, otherwise an older version. */
  parentVersion?: number | null
  approved?: boolean
  skillsAdded?: Skill[]
  /**
   * What this version still needs, controlled by its author. Absent on
   * versions saved before versions had their own needs; versionNeeds.ts
   * derives those.
   */
  needs?: Skill[]
  /** Typed descriptions of Other entries in `needs`, keyed by entry. */
  needNotes?: StoredNotes
  /** What changed in this version, e.g. 'Added brushed drums'. */
  note?: string
  /**
   * The full mix of a version made before stems; absent on stems versions and
   * on versions that carry only MIDI or text files. The first change its
   * author makes moves it into `stems`, so a version never has both.
   */
  recording?: Types.ObjectId
  /** Every stem this version plays, in order; absent on versions made before stems and not changed since. */
  stems?: StoredStem[]
  /**
   * The full mix a version played before a one-off conversion to stems, kept
   * claimed so the conversion can be undone; nothing plays it. Absent on every
   * other version, and once the conversion script releases the old mixes.
   * Deleting the version deletes it with its other files.
   */
  premix?: Types.ObjectId
  /** The optional finished mix, played first; absent when the version has none. */
  finishedMix?: StoredFinishedMix
  /** MIDI and text Recordings sent with this version, in the order sent; absent on older versions. */
  attachments?: Types.ObjectId[]
  /**
   * Set while its author's delete runs, so a send built on it at the same
   * moment refuses itself. Only the delete and the send read it.
   */
  removing?: boolean
  createdAt: Date
  updatedAt: Date
}

const stemEditSchema = new Schema<StoredStemEdit>(
  {
    editor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tags: { type: [String], enum: [...SKILLS], required: true },
  },
  { _id: false },
)

const stemSchema = new Schema<StoredStem>(
  {
    recording: { type: Schema.Types.ObjectId, ref: 'Recording', required: true },
    labels: { type: [String], enum: [...SKILLS], required: true },
    name: { type: String, trim: true, validate: textLimit(STEM_NAME_MAX) },
    player: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    addedIn: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    edits: { type: [stemEditSchema], default: [] },
    replaces: { type: Schema.Types.ObjectId, ref: 'Recording' },
    volume: { type: Number, required: true, min: 0, max: 1 },
    muted: { type: Boolean, required: true },
    fromMix: { type: Boolean },
  },
  { _id: false },
)

const finishedMixSchema = new Schema<StoredFinishedMix>(
  {
    recording: { type: Schema.Types.ObjectId, ref: 'Recording', required: true },
    tags: { type: [String], enum: [...SKILLS], required: true },
  },
  { _id: false },
)

const contributionSchema = new Schema<ContributionFields>(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    contributor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    parentVersion: {
      type: Number,
      validate: {
        validator(this: ContributionFields, parent: number | null) {
          return this.version === 1
            ? parent === null
            : parent !== null && Number.isSafeInteger(parent) && parent >= 1 && parent < this.version
        },
        message: 'Parent must be null for the original or an earlier version',
      },
    },
    approved: { type: Boolean, default: false },
    skillsAdded: { type: [String], enum: [...SKILLS], default: [] },
    // No default: an absent list marks a version saved before this field.
    needs: { type: [String], enum: [...SKILLS], default: undefined },
    needNotes: NOTES_SCHEMA,
    // How the version was made, as its sender stated; absent when not stated.
    postProcessing: { type: String, enum: [...LEVEL_SCALES.postProcessing] },
    effects: { type: String, enum: [...LEVEL_SCALES.effects] },
    ai: { type: String, enum: [...LEVEL_SCALES.ai] },
    note: { type: String, trim: true, validate: textLimit(NOTE_MAX) },
    recording: { type: Schema.Types.ObjectId, ref: 'Recording' },
    attachments: { type: [{ type: Schema.Types.ObjectId, ref: 'Recording' }], default: undefined },
    // No default: an absent list marks a version saved before stems.
    stems: { type: [stemSchema], default: undefined },
    premix: { type: Schema.Types.ObjectId, ref: 'Recording' },
    finishedMix: { type: finishedMixSchema },
    removing: { type: Boolean },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform: (_doc, ret): ContributionDto =>
        toContributionDto(ret as unknown as ContributionFields & { _id: unknown }),
    },
  },
)

// A real unique index (KTD13): a project can hold each version number once,
// so concurrent submissions cannot create two v2s.
contributionSchema.index({ project: 1, version: 1 }, { unique: true })

// Backs the My projects list of a user's versions on other projects.
contributionSchema.index({ contributor: 1, createdAt: -1 })

// Finds the version that links an attachment, to decide who may open it.
contributionSchema.index({ attachments: 1 }, { sparse: true })

// Finds the versions that play a stem or a finished mix, for the same reason.
contributionSchema.index({ 'stems.recording': 1 }, { sparse: true })
contributionSchema.index({ 'finishedMix.recording': 1 }, { sparse: true })

export const Contribution = model<ContributionFields>('Contribution', contributionSchema)

export type ContributionDocument = HydratedDocument<ContributionFields>

/**
 * Every stem a version plays: its stored stems, or, for a version made before
 * stems, its full mix as one stem named as the full mix, labelled with the
 * parts the version lists and credited to its author. Worked out on read, so
 * nothing is stored until the author changes the version.
 */
export function playedStems(
  version: Pick<ContributionFields, 'stems' | 'recording' | 'contributor' | 'version' | 'skillsAdded'>,
): StoredStem[] {
  if (version.stems) return version.stems
  if (!version.recording) return []
  return [{
    recording: version.recording,
    labels: mixStemLabels(version.skillsAdded ?? []),
    name: MIX_STEM_NAME,
    player: version.contributor,
    addedIn: version.version,
    edits: [],
    volume: 1,
    muted: false,
    fromMix: true,
  }]
}

/** A stored stem in the shared shape the stems rules work on. */
export function toStemEntry(stem: StoredStem): StemEntry {
  return {
    recordingId: String(stem.recording),
    labels: [...stem.labels],
    name: stem.name ?? null,
    playerId: String(stem.player),
    addedIn: stem.addedIn,
    edits: stem.edits.map((edit) => ({ editorId: String(edit.editor), tags: [...edit.tags] })),
    replaces: stem.replaces ? String(stem.replaces) : null,
    volume: stem.volume,
    muted: stem.muted,
    ...(stem.fromMix ? { fromMix: true as const } : {}),
  }
}

/** A stem from the shared shape, ready to store. */
export function toStoredStem(stem: StemEntry): StoredStem {
  return {
    recording: new Types.ObjectId(stem.recordingId),
    labels: [...stem.labels],
    ...(stem.name ? { name: stem.name } : {}),
    player: new Types.ObjectId(stem.playerId),
    addedIn: stem.addedIn,
    edits: stem.edits.map((edit) => ({ editor: new Types.ObjectId(edit.editorId), tags: [...edit.tags] })),
    ...(stem.replaces ? { replaces: new Types.ObjectId(stem.replaces) } : {}),
    volume: stem.volume,
    muted: stem.muted,
    ...(stem.fromMix ? { fromMix: true } : {}),
  }
}

function finishedMixDto(mix: StoredFinishedMix | undefined): FinishedMixDto | null {
  return mix ? { recordingId: String(mix.recording), tags: [...mix.tags] } : null
}

/**
 * The client-facing shape, from a document or a lean object. A version's needs
 * are included only when given, already resolved (versionNeeds.ts), because
 * not every response shows them.
 */
export function toContributionDto(
  contribution: Pick<ContributionFields, 'project' | 'contributor' | 'version' | 'note' | 'recording' | 'stems' | 'finishedMix' | 'createdAt' | 'parentVersion' | 'approved' | 'skillsAdded' | keyof ContributionLevels> & {
    _id: unknown
  },
  contributorDisplayName?: string,
  needs?: { needs: Skill[]; needNotes: SkillNotes },
): ContributionDto {
  return {
    id: String(contribution._id),
    projectId: String(contribution.project),
    contributorId: String(contribution.contributor),
    ...(contributorDisplayName === undefined ? {} : { contributorDisplayName }),
    version: contribution.version,
    // Legacy seed data had only consecutive version numbers. Do not require a migration.
    parentVersion: contribution.version === 1 ? null : (contribution.parentVersion ?? contribution.version - 1),
    approved: contribution.approved ?? false,
    skillsAdded: contribution.skillsAdded ?? [],
    ...(needs ? { needs: needs.needs, needNotes: needs.needNotes } : {}),
    // Absent on versions saved before the levels existed, and when not stated.
    postProcessing: contribution.postProcessing ?? null,
    effects: contribution.effects ?? null,
    ai: contribution.ai ?? null,
    note: contribution.note ?? null,
    recordingId: contribution.recording ? String(contribution.recording) : null,
    stems: playedStems(contribution).map((stem): StemDto => toStemEntry(stem)),
    finishedMix: finishedMixDto(contribution.finishedMix),
    createdAt: new Date(contribution.createdAt).toISOString(),
  }
}
