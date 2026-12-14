// Project and contribution request/response shapes for the
// /api/projects/* endpoints, agreed before the routes are built (see
// team-roles.md: both pairs agree on the model and vocabulary first).
import type { AttachmentKind } from './recordings.js'
import type { BaseStemChoice, NewStem, StemEdit, StemEditChoice, StemEntry, StemLevel } from './stems.js'
import type { AiLevel, EffectsLevel, PostProcessingLevel, Skill, SkillNotes } from './vocabulary.js'

export type ProjectStatus = 'open' | 'closed'

/** A project as the API returns it. Tags are null, or lists empty, when the owner left them out. */
export interface ProjectDto {
  id: string
  ownerId: string
  /** Present when the owner is available in detail and list responses. */
  ownerDisplayName?: string
  title: string
  description: string | null
  /** Whole beats per minute, e.g. 92. */
  bpm: number | null
  /** e.g. 'G major'. */
  musicalKey: string | null
  /** Every genre the owner picked, in vocabulary order when picked in the app. */
  genres: string[]
  /** The typed genre when the genres include 'Other', else null. */
  genreNote: string | null
  moods: string[]
  /** The typed mood when the moods include 'Other', else null. */
  moodNote: string | null
  /**
   * Everything any published version still needs, in vocabulary order: a
   * summary the server keeps from the versions' own needs. Each version's
   * needs are on its ContributionDto.
   */
  needs: Skill[]
  /** Typed descriptions of the summary's Other needs; empty when none. */
  needNotes: SkillNotes
  /**
   * Only on the matched feed (GET /api/projects?matched=true): the published
   * versions, ascending, whose needs fit the signed-in user's skills.
   */
  matchedVersions?: number[]
  /**
   * Only on project lists (GET /api/projects): the published versions,
   * ascending, that are Exquisite right now (see shared/src/exquisite.ts).
   */
  exquisiteVersions?: number[]
  status: ProjectStatus
  /**
   * True for projects started with stems; absent on projects made before
   * stems. It gates nothing: every project takes new versions, and a version
   * made before stems plays its full mix as its one stem.
   */
  stems?: boolean
  /** Highest published version number, not a canonical mix; 1 is the original. */
  currentVersion: number
  /** ISO 8601. */
  createdAt: string
  /** ISO 8601; the last contribution, so feeds can sort by activity. */
  updatedAt: string
}

/**
 * How a version was made, as its sender stated it. Each answer is optional and
 * fixed once the version is sent.
 */
export interface ContributionLevels {
  postProcessing?: PostProcessingLevel
  effects?: EffectsLevel
  ai?: AiLevel
}

/** One entry in a project's version history. */
export interface ContributionDto {
  id: string
  projectId: string
  contributorId: string
  /** Present in list responses. */
  contributorDisplayName?: string
  /** 1 is the owner's original track. */
  version: number
  /** Null for the original; otherwise the version this mix builds on. */
  parentVersion?: number | null
  /** Whether the project owner approved this version. */
  approved?: boolean
  /** Musical skills added by this version. */
  skillsAdded?: Skill[]
  /**
   * What this version still needs, set by its author. Present on a project's
   * version list and on create and needs-edit responses.
   */
  needs?: Skill[]
  /** Typed descriptions of this version's Other needs; each one is its own open slot. */
  needNotes?: SkillNotes
  /** How processed, how much effect and how much AI, as the sender stated; null when not stated. */
  postProcessing?: PostProcessingLevel | null
  effects?: EffectsLevel | null
  ai?: AiLevel | null
  /** What changed, e.g. 'Added brushed drums'. */
  note: string | null
  /**
   * The stored full mix of a version made before stems and not changed since
   * by its author; it is also the version's one stem. Null on every other version.
   */
  recordingId: string | null
  /**
   * Every stem this version plays, in order: kept from the version it built
   * on, edited, or new. A version made before stems plays its full mix as one
   * stem named "Full mix", labelled with the parts it lists (or Other
   * instrument), until its author changes it; one with no mix plays none.
   */
  stems?: StemDto[]
  /** The optional finished mix, played first when present; null or absent when there is none. */
  finishedMix?: FinishedMixDto | null
  /**
   * MIDI and text files sent with this version, in the order sent. Present on
   * a project's version list and on create responses; empty when there are none.
   */
  attachments?: AttachmentDto[]
  /**
   * Only on a project's version list: whether the recording's declared type is
   * lossless. False when there is no recording.
   */
  losslessAudio?: boolean
  /** ISO 8601. */
  createdAt: string
}

/** An edit to a stem, with the editor's name in list responses. */
export interface StemEditDto extends StemEdit {
  editorDisplayName?: string
}

/** One stem a version plays, with names and file details filled in on list responses. */
export interface StemDto extends Omit<StemEntry, 'edits'> {
  edits: StemEditDto[]
  playerDisplayName?: string
  contentType?: string | null
  durationMs?: number | null
  /** The file's loudness outline, or null when it has none. */
  outline?: string | null
}

/** A version's finished mix: one rendered file, tagged with the work it shows (e.g. Mastering). */
export interface FinishedMixDto {
  recordingId: string
  tags: Skill[]
  contentType?: string | null
  durationMs?: number | null
  /** The file's loudness outline, or null when it has none. */
  outline?: string | null
}

/** A finished mix to attach: a confirmed audio recording of the sender's and what it shows. */
export interface FinishedMixRequest {
  recordingId: string
  tags: Skill[]
}

/** A MIDI or text file on a version. Its name is shown to everyone, unlike an audio mix's. */
export interface AttachmentDto {
  /** A recording id: fetch the file through GET /api/recordings/:id/playback-url. */
  id: string
  kind: AttachmentKind
  name: string | null
  /** Bytes. */
  size: number | null
}

/** A version the signed-in user added to someone else's project (GET /api/contributions?mine=true). */
export interface MyContributionDto extends ContributionDto {
  projectTitle: string
  projectOwnerDisplayName: string
}

/**
 * POST /api/projects body. Every tag is optional (README: "all optional").
 * The contribution levels describe version 1, the owner's original track.
 */
export interface CreateProjectRequest extends ContributionLevels {
  title: string
  /** Version 1's stems: confirmed audio recordings, each labelled with what it plays. */
  stems: NewStem[]
  /** Starting levels for those stems; omitted stems play at full volume. */
  balance?: StemLevel[]
  finishedMix?: FinishedMixRequest
  /** MIDI and text recordings to attach to version 1. */
  attachmentIds?: string[]
  description?: string
  bpm?: number
  musicalKey?: string
  genres?: string[]
  /** Only when the genres include 'Other'. */
  genreNote?: string
  moods?: string[]
  /** Only when the moods include 'Other'. */
  moodNote?: string
  /** At least one: the project must say what it needs. */
  needs: Skill[]
  /** Descriptions for chosen Other needs; omit when there are none. */
  needNotes?: SkillNotes
}

/** POST /api/projects/:id/contributions body. Omit a level to leave it not stated. */
export interface CreateContributionRequest extends ContributionLevels {
  note?: string
  /** Exactly one choice for every stem the base version plays: keep, leave out, or replace with an edit. */
  baseStems: BaseStemChoice[]
  /** New stems, each labelled with what it plays. */
  newStems?: NewStem[]
  /** Levels for the new version's stems; kept stems and edits otherwise keep the base's level. */
  balance?: StemLevel[]
  finishedMix?: FinishedMixRequest
  /** MIDI and text recordings to attach, in display order. */
  attachmentIds?: string[]
  /** Existing version to branch from; omit to use the highest published version. */
  baseVersion?: number
  /**
   * What the new version will need; [] for nothing. Omit to start from the
   * base version's needs minus the ones the added skills fill. Never changes
   * any other version.
   */
  needs?: Skill[]
  /** Descriptions for the new version's Other needs; omit to keep the ones its parts leave open. */
  needNotes?: SkillNotes
}

/** PUT /api/projects/:id/contributions/:version/needs: only the version's author may send it. */
export interface UpdateVersionNeedsRequest {
  /** Replaces the version's needs; [] for nothing. */
  needs: Skill[]
  /** When sent, replaces every description; when omitted, descriptions of kept needs stay. */
  needNotes?: SkillNotes
}

/** PUT /api/projects/:id/contributions/:version/balance: only the version's author may send it. */
export interface UpdateBalanceRequest {
  balance: StemLevel[]
}

/**
 * PUT /api/projects/:id/contributions/:version/stems: only the version's author
 * may send it. Stems the version kept from earlier versions are not named and
 * stay as they are.
 */
export interface EditStemsRequest {
  /** Exactly one choice for every stem the version itself uploaded: keep (relabelled as given) or replace with one or more files. */
  stems: StemEditChoice[]
  /** New stems, each labelled with what it plays. */
  newStems?: NewStem[]
}

/** PATCH /api/projects/:id: omit unchanged fields; null clears optional tags. */
export interface UpdateProjectRequest {
  title?: string
  description?: string | null
  bpm?: number | null
  musicalKey?: string | null
  /** Replaces the whole list; [] or null clears it. */
  genres?: string[] | null
  moods?: string[] | null
  /** Judged against the genres the project has after the update; null or '' clears it. */
  genreNote?: string | null
  moodNote?: string | null
  status?: ProjectStatus
}

/** GET /api/tags: choices from the same vocabulary used by the models. */
export interface TagOptionsDto {
  skills: Skill[]
  genres: string[]
  moods: string[]
  musicalKeys: string[]
  bpmMin: number
  bpmMax: number
}
