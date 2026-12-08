// One version of a project's mix. Version 1 is the owner's original track,
// created together with the project; every later version is a contribution
// someone submitted ("pass an amended track on to new contributors"). The
// version history the project page shows is these documents, newest first.
//
// `recording` stays optional: the recording endpoints (upload/confirm) already
// exist, and a contribution links to one once that wiring is built; a lyrics
// contribution may carry only a note.
import type { ContributionDto, ContributionLevels, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { LEVEL_SCALES, SKILL_NOTE_MAX, SKILLS } from '@exquisite-chorus/shared/vocabulary'
import { model, Schema, type HydratedDocument, type Types } from 'mongoose'
import type { StoredNotes } from '../notes.js'
import { textLimit } from '../text.js'

export const NOTE_MAX = 500
export const ORIGINAL_TRACK_NOTE = 'Original track'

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
  /** The audio mix behind this version; absent on versions that carry only MIDI or text files. */
  recording?: Types.ObjectId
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
    needNotes: { type: Map, of: { type: String, trim: true, validate: textLimit(SKILL_NOTE_MAX) } },
    // How the version was made, as its sender stated; absent when not stated.
    postProcessing: { type: String, enum: [...LEVEL_SCALES.postProcessing] },
    effects: { type: String, enum: [...LEVEL_SCALES.effects] },
    ai: { type: String, enum: [...LEVEL_SCALES.ai] },
    note: { type: String, trim: true, validate: textLimit(NOTE_MAX) },
    recording: { type: Schema.Types.ObjectId, ref: 'Recording' },
    attachments: { type: [{ type: Schema.Types.ObjectId, ref: 'Recording' }], default: undefined },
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

export const Contribution = model<ContributionFields>('Contribution', contributionSchema)

export type ContributionDocument = HydratedDocument<ContributionFields>

/**
 * The client-facing shape, from a document or a lean object. A version's needs
 * are included only when given, already resolved (versionNeeds.ts), because
 * not every response shows them.
 */
export function toContributionDto(
  contribution: Pick<ContributionFields, 'project' | 'contributor' | 'version' | 'note' | 'recording' | 'createdAt' | 'parentVersion' | 'approved' | 'skillsAdded' | keyof ContributionLevels> & {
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
    createdAt: new Date(contribution.createdAt).toISOString(),
  }
}
