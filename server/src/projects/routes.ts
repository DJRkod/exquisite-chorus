// /api/projects: create and browse musical projects and retrieve details.
// Every route requires a signed-in user. Recordings are uploaded and confirmed
// through /api/recordings before they can be attached to a version.
import type { AttachmentDto, AttachmentKind, BaseStemChoice, ContributionDto, StemEditChoice, ContributionLevels, FinishedMixRequest, MyContributionDto, CreateContributionRequest, CreateProjectRequest, NewStem, ProjectDto, Skill, StemDto, StemEntry, StemLevel, TagOptionsDto, UpdateProjectRequest } from '@exquisite-chorus/shared'
import { hasExquisiteTags, isExquisite, isLosslessType } from '@exquisite-chorus/shared/exquisite'
import {
  BASE_VERSION_DELETED,
  BUILT_ON_VERSION,
  EDIT_NEEDS_TAG,
  INVALID_PROJECT_ID,
  NEEDS_A_FILE,
  REPLACE_NEEDS_FILE,
  SENT_AT_SAME_MOMENT,
  STEM_NEEDS_PART,
  STEM_STUDIO_LABEL,
  STEMS_OUT_OF_DATE,
} from '@exquisite-chorus/shared/messages'
import { PART_FOR_KIND } from '@exquisite-chorus/shared/recordings'
import { addedParts, applyBalance, countedParts, isOwnStem, planStemEdit, planStems, stemsLossless, uploadsAFile, type StemPlanError } from '@exquisite-chorus/shared/stems'
import { fitsChars, visibleText } from '@exquisite-chorus/shared/text'
import { GENRES, LEVEL_FIELDS, LEVEL_SCALES, MOODS, MUSICAL_KEYS, OTHER, SKILLS, matchingSkills, remainingDescribedNeeds } from '@exquisite-chorus/shared/vocabulary'
import { Router } from 'express'
import { Types, type QueryFilter } from 'mongoose'
import { requireAuth } from '../auth/guards.js'
import { User } from '../auth/user.model.js'
import { field, flag, HttpError, isRecord, respond } from '../http.js'
import { releaseDaily, reserveDaily } from '../limits/dailyLimit.js'
import {
  Contribution,
  NOTE_MAX,
  ORIGINAL_TRACK_NOTE,
  playedStems,
  STEM_NAME_MAX,
  toContributionDto,
  toStemEntry,
  toStoredStem,
  type ContributionFields,
} from '../models/contribution.model.js'
import {
  BPM_MAX,
  BPM_MIN,
  DESCRIPTION_MAX,
  Project,
  type ProjectFields,
  TITLE_MAX,
  tagList,
  toProjectDto,
} from '../models/project.model.js'
import { ATTACHMENT_KIND, AUDIO_KIND, Recording } from '../recordings/recording.model.js'
import { removeRecording } from '../recordings/removal.js'
import { sweepIn, SWEEP_UNUSED_MS } from '../recordings/sweep.js'
import type { Storage } from '../storage/s3.js'
import { checkTagNote, keptNotes, parseSkillNotes, parseTagNote } from '../notes.js'
import { effectiveNeeds, materializeVersionNeeds, refreshNeedsSummary, type VersionNeeds } from '../versionNeeds.js'

const LIST_LIMIT = 50

/** Trimmed text, '' when nothing in it is visible, or undefined when not sent. */
function optionalText(body: unknown, name: string, max: number): string | undefined {
  const value = field(body, name)
  if (value === undefined) return undefined
  const text = typeof value === 'string' ? visibleText(value) : ''
  if (typeof value !== 'string' || !fitsChars(text, max)) {
    throw new HttpError(400, `${name} must be text of at most ${max} characters`)
  }
  return text
}

/** A title with something visible, of at most TITLE_MAX characters. */
function parseTitle(raw: unknown): string {
  const title = typeof raw === 'string' ? visibleText(raw) : ''
  if (!title || !fitsChars(title, TITLE_MAX)) throw new HttpError(400, `Title must be 1 to ${TITLE_MAX} characters`)
  return title
}

function optionalTag(body: unknown, name: string, allowed: readonly string[]): string | undefined {
  const value = field(body, name)
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw new HttpError(400, `${name} must be selected from the available options`)
  }
  return value
}

/** The contribution levels the sender stated; a field left out stays not stated. */
function parseLevels(body: unknown): ContributionLevels {
  const levels: Record<string, string> = {}
  for (const name of LEVEL_FIELDS) {
    const level = optionalTag(body, name, LEVEL_SCALES[name])
    if (level !== undefined) levels[name] = level
  }
  return levels as ContributionLevels
}

/** A list of vocabulary entries, each kept once in the order sent; undefined when not sent. */
function optionalTagList(body: unknown, name: string, allowed: readonly string[]): string[] | undefined {
  const value = field(body, name)
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.some((tag) => typeof tag !== 'string' || !allowed.includes(tag))) {
    throw new HttpError(400, `${name} must be selected from the available options`)
  }
  return [...new Set(value as string[])]
}

type ProjectInput = Omit<CreateProjectRequest, 'stems' | 'balance' | 'finishedMix' | 'attachmentIds'>

function parseCreateProject(body: unknown): { project: ProjectInput; audio: VersionAudioInput } {
  const title = parseTitle(field(body, 'title'))

  const needs = parseNeeds(field(body, 'needs'))
  // A page from before stems sends one recordingId instead.
  if (field(body, 'stems') === undefined) throw new HttpError(400, STEMS_OUT_OF_DATE)
  const audio = parseVersionAudio(body, 'stems')
  if (audio.newStems.length === 0) throw new HttpError(400, 'A new project needs its original track: upload it first')
  const description = optionalText(body, 'description', DESCRIPTION_MAX)
  const musicalKey = optionalTag(body, 'musicalKey', MUSICAL_KEYS)
  const genres = optionalTagList(body, 'genres', GENRES) ?? []
  const moods = optionalTagList(body, 'moods', MOODS) ?? []
  const needNotes = parseSkillNotes(field(body, 'needNotes'), needs, 'needNotes')
  const genreNote = parseTagNote(field(body, 'genreNote'), 'genreNote')
  const moodNote = parseTagNote(field(body, 'moodNote'), 'moodNote')
  checkTagNote(genreNote, genres, 'genres')
  checkTagNote(moodNote, moods, 'moods')

  const bpm = field(body, 'bpm')
  if (bpm !== undefined && (typeof bpm !== 'number' || !Number.isInteger(bpm) || bpm < BPM_MIN || bpm > BPM_MAX)) {
    throw new HttpError(400, `BPM must be a whole number between ${BPM_MIN} and ${BPM_MAX}`)
  }
  const project: ProjectInput = {
    title,
    needs,
    ...(description ? { description } : {}),
    ...(bpm === undefined ? {} : { bpm: bpm as number }),
    ...(musicalKey === undefined ? {} : { musicalKey }),
    ...(genres.length ? { genres } : {}),
    ...(moods.length ? { moods } : {}),
    ...(needNotes && Object.keys(needNotes).length ? { needNotes } : {}),
    ...(genreNote ? { genreNote } : {}),
    ...(moodNote ? { moodNote } : {}),
  }
  return { project, audio }
}

function parseNeeds(value: unknown): Skill[] {
  const needs = parseNeedList(value)
  if (needs.length === 0) throw new HttpError(400, 'Needs must contain at least one skill from the skill picker')
  return needs
}

/** A version's needs, each once in the order sent; an empty list means it needs nothing. */
function parseNeedList(value: unknown): Skill[] {
  if (!Array.isArray(value) || value.some((need) => typeof need !== 'string' || !(SKILLS as readonly string[]).includes(need))) {
    throw new HttpError(400, 'Needs must be skills from the skill picker')
  }
  return [...new Set(value)] as Skill[]
}

const isRecordingId = (value: unknown): value is string => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value)

/** Parts from the skill picker, each once in the order sent. */
function parseParts(value: unknown, what: string): Skill[] {
  if (!Array.isArray(value) || value.some((part) => typeof part !== 'string' || !(SKILLS as readonly string[]).includes(part))) {
    throw new HttpError(400, `${what} must be skills from the skill picker`)
  }
  return [...new Set(value)] as Skill[]
}

/** New stems, each a recording id with what it plays and an optional name. */
function parseNewStems(value: unknown, name: string): NewStem[] {
  if (value === undefined) return []
  const malformed = () => new HttpError(400, `${name} must be a list of recordings, each with what it plays`)
  if (!Array.isArray(value)) throw malformed()
  return value.map((stem: unknown): NewStem => {
    if (!isRecord(stem) || !isRecordingId(stem.recordingId)) throw malformed()
    const labels = parseParts(stem.labels, 'Stem parts')
    const stemName = optionalText(stem, 'name', STEM_NAME_MAX)
    return { recordingId: stem.recordingId.toLowerCase(), labels, ...(stemName ? { name: stemName } : {}) }
  })
}

/** What the sender does with each stem the base version plays; undefined when not sent. */
function parseBaseStems(value: unknown): BaseStemChoice[] | undefined {
  if (value === undefined) return undefined
  const malformed = () => new HttpError(400, 'baseStems must say, for each stem, whether to keep it, leave it out or replace it')
  if (!Array.isArray(value)) throw malformed()
  return value.map((choice: unknown): BaseStemChoice => {
    if (!isRecord(choice) || !isRecordingId(choice.recordingId)) throw malformed()
    const recordingId = choice.recordingId.toLowerCase()
    if (choice.action === 'keep' || choice.action === 'leaveOut') return { recordingId, action: choice.action }
    if (choice.action !== 'replace' || !isRecordingId(choice.with)) throw malformed()
    return { recordingId, action: 'replace', with: choice.with.toLowerCase(), tags: parseParts(choice.tags, 'Edit tags') }
  })
}

/** What the author does with each of their version's own stems in Edit stems. */
function parseStemEdits(value: unknown): StemEditChoice[] {
  const malformed = () => new HttpError(400, 'stems must say, for each of the version’s own stems, whether to keep it with its parts or replace it with files')
  if (!Array.isArray(value)) throw malformed()
  return value.map((choice: unknown): StemEditChoice => {
    if (!isRecord(choice) || !isRecordingId(choice.recordingId)) throw malformed()
    const recordingId = choice.recordingId.toLowerCase()
    if (choice.action === 'keep') {
      const name = optionalText(choice, 'name', STEM_NAME_MAX)
      return { recordingId, action: 'keep', labels: parseParts(choice.labels, 'Stem parts'), ...(name ? { name } : {}) }
    }
    if (choice.action !== 'replace' || !Array.isArray(choice.with)) throw malformed()
    return { recordingId, action: 'replace', with: parseNewStems(choice.with, 'with') }
  })
}

/** Stem levels: a volume from 0 to 1 and whether it is muted, for stems named by recording id. */
function parseBalance(value: unknown): StemLevel[] {
  if (value === undefined) return []
  const malformed = () => new HttpError(400, 'balance must give each stem a volume from 0 to 1 and whether it is muted')
  if (!Array.isArray(value)) throw malformed()
  return value.map((level: unknown): StemLevel => {
    const valid = isRecord(level) && isRecordingId(level.recordingId) &&
      typeof level.volume === 'number' && Number.isFinite(level.volume) && level.volume >= 0 && level.volume <= 1 &&
      typeof level.muted === 'boolean'
    if (!valid) throw malformed()
    return { recordingId: (level.recordingId as string).toLowerCase(), volume: level.volume as number, muted: level.muted as boolean }
  })
}

function parseFinishedMix(value: unknown): FinishedMixRequest | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value) || !isRecordingId(value.recordingId)) throw new HttpError(400, 'finishedMix must name a recording and what it shows')
  const tags = parseParts(value.tags, 'Finished mix tags')
  if (tags.length === 0) throw new HttpError(400, EDIT_NEEDS_TAG)
  return { recordingId: value.recordingId.toLowerCase(), tags }
}

/** The files a version sends, as both POST /projects and POST /projects/:id/contributions take them. */
interface VersionAudioInput {
  newStems: NewStem[]
  balance: StemLevel[]
  finishedMix?: FinishedMixRequest
  attachmentIds: string[]
}

/** The new stems (under `stemsField`), balance, finished mix and attachments of a send. */
function parseVersionAudio(body: unknown, stemsField: string): VersionAudioInput {
  const finishedMix = parseFinishedMix(field(body, 'finishedMix'))
  return {
    newStems: parseNewStems(field(body, stemsField), stemsField),
    balance: parseBalance(field(body, 'balance')),
    ...(finishedMix ? { finishedMix } : {}),
    attachmentIds: parseAttachmentIds(body),
  }
}

const STEM_PLAN_MESSAGES: Record<StemPlanError, string> = {
  'base-stem-missing': STEMS_OUT_OF_DATE,
  'unknown-base-stem': STEMS_OUT_OF_DATE,
  'duplicate-stem': STEMS_OUT_OF_DATE,
  'stem-needs-part': STEM_NEEDS_PART,
  'studio-label': STEM_STUDIO_LABEL,
  'edit-needs-tag': EDIT_NEEDS_TAG,
  'replace-needs-file': REPLACE_NEEDS_FILE,
}

/** What a version will store and claim, worked out from its send before anything is claimed. */
interface VersionAudio {
  stems: StemEntry[]
  finishedMix?: FinishedMixRequest
  skillsAdded: Skill[]
  /** What it adds counted once per stem, for filling needs: two Other Strings stems fill two slots. */
  partsFilling: Skill[]
  /** The audio this version uploads (its new stems, edits and finished mix), to claim in this order. */
  newAudio: string[]
}

/**
 * Builds a version's stems from its base and its send, refusing a send that
 * doesn't match the base or uploads nothing, and works out what it adds.
 */
async function planVersionAudio(
  input: VersionAudioInput & { base: StemEntry[]; choices: BaseStemChoice[] },
  sender: Types.ObjectId,
  version: number,
): Promise<VersionAudio> {
  const plan = planStems({ base: input.base, choices: input.choices, newStems: input.newStems, sender: String(sender), version })
  if (!plan.ok) throw new HttpError(400, STEM_PLAN_MESSAGES[plan.error])
  const balanced = applyBalance(plan.stems, input.balance)
  if (!balanced.ok) throw new HttpError(400, STEMS_OUT_OF_DATE)
  const stems = balanced.stems
  if (!uploadsAFile({ stems, version, finishedMix: input.finishedMix !== undefined, attachments: input.attachmentIds.length })) {
    throw new HttpError(400, NEEDS_A_FILE)
  }
  const kinds = await attachmentKinds(input.attachmentIds, sender)
  const parts = { stems, version, finishedMixTags: input.finishedMix?.tags ?? null, attachmentParts: partsOfKinds(kinds) }
  const skillsAdded = addedParts(parts)
  const newAudio = [
    ...stems.filter((stem) => isOwnStem(stem, version)).map((stem) => stem.recordingId),
    ...(input.finishedMix ? [input.finishedMix.recordingId] : []),
  ]
  return { stems, ...(input.finishedMix ? { finishedMix: input.finishedMix } : {}), skillsAdded, partsFilling: countedParts(parts), newAudio }
}

/** The stems and finished mix to store on a version. */
function audioFields(audio: VersionAudio): Pick<ContributionFields, 'stems' | 'finishedMix'> {
  return {
    stems: audio.stems.map(toStoredStem),
    ...(audio.finishedMix
      ? { finishedMix: { recording: new Types.ObjectId(audio.finishedMix.recordingId), tags: audio.finishedMix.tags } }
      : {}),
  }
}

/**
 * MIDI and text recording ids, each once, in the order sent. No count limit of
 * its own: each must be the caller's own unused upload, which the daily upload
 * limit already bounds.
 */
function parseAttachmentIds(body: unknown): string[] {
  const value = field(body, 'attachmentIds')
  if (value === undefined) return []
  if (!Array.isArray(value) || !value.every(isRecordingId)) {
    throw new HttpError(400, 'attachmentIds must be a list of recording ids')
  }
  return [...new Set(value.map((id) => id.toLowerCase()))]
}

type ContributionInput = Pick<CreateContributionRequest, 'note' | 'baseVersion' | 'needs'> & {
  /** Absent when an old page sent a single mix instead. */
  baseStems?: BaseStemChoice[]
  audio: VersionAudioInput
}

function parseContribution(body: unknown): ContributionInput {
  const note = optionalText(body, 'note', NOTE_MAX)
  const baseStems = parseBaseStems(field(body, 'baseStems'))
  const audio = parseVersionAudio(body, 'newStems')
  const baseVersion = field(body, 'baseVersion')
  if (baseVersion !== undefined && (typeof baseVersion !== 'number' || !Number.isSafeInteger(baseVersion) || baseVersion < 1)) {
    throw new HttpError(400, 'baseVersion must be a positive whole number')
  }
  const rawNeeds = field(body, 'needs')
  return {
    ...(note ? { note } : {}),
    ...(baseStems === undefined ? {} : { baseStems }),
    audio,
    ...(baseVersion === undefined ? {} : { baseVersion: baseVersion as number }),
    ...(rawNeeds === undefined ? {} : { needs: parseNeedList(rawNeeds) }),
  }
}

// Atomically claim a ready recording. A user can only attach their own
// confirmed files, and a recording can belong to only one submitted version.
// `as` says which slot it fills: a stem or finished mix (audio), or a MIDI or
// text attachment.
async function claimRecording(id: string, owner: Types.ObjectId, project: Types.ObjectId, as: 'audio' | 'attachment'): Promise<Types.ObjectId> {
  const owned = await Recording.findOne({ _id: id, owner }).lean()
  if (!owned) throw new HttpError(404, 'Recording not found')
  const isAudio = (owned.kind ?? 'audio') === 'audio'
  if (as === 'audio' && !isAudio) throw new HttpError(409, 'Stems and finished mixes must be audio recordings; send MIDI and text files as attachments')
  if (as === 'attachment' && isAudio) throw new HttpError(409, 'Only MIDI and text files can be attached; send audio as a stem')
  if (owned.status !== 'ready' || !owned.key) throw new HttpError(409, 'Confirm the upload before submitting it')
  const claimed = await Recording.findOneAndUpdate(
    { _id: id, owner, status: 'ready', project: { $exists: false }, kind: as === 'audio' ? AUDIO_KIND : ATTACHMENT_KIND },
    { $set: { project } },
    { returnDocument: 'after' },
  )
  if (!claimed) throw new HttpError(409, 'Recording already attached to a project')
  return claimed._id
}

/**
 * Claims each new audio file (stems, edits, finished mix), then each
 * attachment, in order, into `claimed` as it goes, so a failure part way
 * leaves exactly what this request holds for the caller to release. Never a
 * blanket release by project: another version of the same project holds its
 * own files, and the stems it keeps, under the same project.
 */
async function claimFiles(
  input: { audioIds: string[]; attachmentIds: string[] },
  owner: Types.ObjectId,
  project: Types.ObjectId,
  claimed: Types.ObjectId[],
): Promise<{ attachments: Types.ObjectId[] }> {
  for (const id of input.audioIds) claimed.push(await claimRecording(id, owner, project, 'audio'))
  const attachments: Types.ObjectId[] = []
  for (const id of input.attachmentIds) {
    const attachment = await claimRecording(id, owner, project, 'attachment')
    claimed.push(attachment)
    attachments.push(attachment)
  }
  return { attachments }
}

/** The part each MIDI or text file stands for (MIDI, Lyrics). */
function partsOfKinds(kinds: string[]): Skill[] {
  return kinds.filter((kind): kind is AttachmentKind => Object.hasOwn(PART_FOR_KIND, kind)).map((kind) => PART_FOR_KIND[kind])
}

/**
 * The kinds of the caller's own attachments, for the parts they add; 404 when
 * one is not theirs. Claiming checks the rest (ready, unused, right kind).
 */
async function attachmentKinds(ids: string[], owner: Types.ObjectId): Promise<string[]> {
  if (ids.length === 0) return []
  const found = await Recording.find({ _id: { $in: ids }, owner }, { kind: 1 }).lean()
  if (found.length !== ids.length) throw new HttpError(404, 'Recording not found')
  return found.map((rec) => rec.kind ?? 'audio')
}

/** Each version's attachments in the order sent, from one query. */
async function attachmentsByVersion(versions: Pick<ContributionFields, 'attachments'>[]): Promise<(version: Pick<ContributionFields, 'attachments'>) => AttachmentDto[]> {
  const ids = versions.flatMap((version) => version.attachments ?? [])
  const recs = ids.length ? await Recording.find({ _id: { $in: ids } }, { kind: 1, name: 1, size: 1 }).lean() : []
  const byId = new Map(recs.map((rec) => [String(rec._id), rec]))
  return (version) =>
    (version.attachments ?? []).flatMap((id) => {
      const rec = byId.get(String(id))
      if (!rec || (rec.kind !== 'midi' && rec.kind !== 'text')) return []
      return [{ id: String(rec._id), kind: rec.kind, name: rec.name ?? null, size: rec.size ?? null }]
    })
}

type StemSource = Pick<ContributionFields, 'stems' | 'finishedMix' | 'recording' | 'contributor' | 'version' | 'skillsAdded'>

/**
 * Each version's stems and finished mix with names and file details filled
 * in, from one query for the files and one for the people. A version made
 * before stems lists its full mix as its one stem.
 */
async function stemsByVersion(
  versions: StemSource[],
): Promise<(version: StemSource) => Pick<ContributionDto, 'stems' | 'finishedMix'>> {
  const stems = versions.flatMap(playedStems)
  const fileIds = distinctIds([...stems.map((stem) => stem.recording), ...versions.flatMap((v) => (v.finishedMix ? [v.finishedMix.recording] : []))])
  const personIds = distinctIds(stems.flatMap((stem) => [stem.player, ...stem.edits.map((edit) => edit.editor)]))
  const [recs, people] = await Promise.all([
    fileIds.length ? Recording.find({ _id: { $in: fileIds } }, { contentType: 1, durationMs: 1, outline: 1 }).lean() : [],
    personIds.length ? User.find({ _id: { $in: personIds } }, { displayName: 1 }).lean() : [],
  ])
  const files = new Map(recs.map((rec) => [String(rec._id), { contentType: rec.contentType ?? null, durationMs: rec.durationMs ?? null, outline: rec.outline ?? null }]))
  const noFile = { contentType: null, durationMs: null, outline: null }
  const names = new Map(people.map((user) => [String(user._id), user.displayName]))
  const file = (id: Types.ObjectId) => files.get(String(id)) ?? noFile
  return (version) => {
    return {
      stems: playedStems(version).map((stored): StemDto => {
        const entry = toStemEntry(stored)
        return {
          ...entry,
          edits: entry.edits.map((edit) => ({ ...edit, editorDisplayName: names.get(edit.editorId) })),
          playerDisplayName: names.get(entry.playerId),
          ...file(stored.recording),
        }
      }),
      finishedMix: version.finishedMix
        ? { recordingId: String(version.finishedMix.recording), tags: [...version.finishedMix.tags], ...file(version.finishedMix.recording) }
        : null,
    }
  }
}

/** The fields that say which audio a version plays. */
interface AudioSource {
  recording?: Types.ObjectId
  stems?: { recording: Types.ObjectId }[]
  finishedMix?: { recording: Types.ObjectId }
}

/** Every audio file a version plays: its full mix, or its stems and finished mix. */
function audioOf(version: AudioSource): Types.ObjectId[] {
  return [version.recording, ...(version.stems ?? []).map((stem) => stem.recording), version.finishedMix?.recording]
    .filter((id) => id !== undefined)
}

/**
 * Whether each version's audio is lossless, from one query: a stems version's
 * every stem and its finished mix, if any; an older version's full mix.
 */
async function losslessVersions(versions: AudioSource[]): Promise<(version: AudioSource) => boolean> {
  const ids = distinctIds(versions.flatMap(audioOf))
  const recordings = ids.length ? await Recording.find({ _id: { $in: ids } }, { contentType: 1 }).lean() : []
  const lossless = new Set(recordings.filter((rec) => isLosslessType(rec.contentType)).map((rec) => String(rec._id)))
  const isLossless = (id: Types.ObjectId | undefined) => id !== undefined && lossless.has(String(id))
  return (version) =>
    version.stems
      ? stemsLossless(version.stems.map((stem) => isLossless(stem.recording)), version.finishedMix ? isLossless(version.finishedMix.recording) : null)
      : isLossless(version.recording)
}

async function releaseRecording(id: Types.ObjectId, project: Types.ObjectId): Promise<void> {
  await Recording.updateOne({ _id: id, project }, { $unset: { project: 1 }, $set: { sweepAt: sweepIn(SWEEP_UNUSED_MS) } })
}

/**
 * Lets go of every file a failed send claimed. Each release runs whatever
 * happens to the others, so one database error cannot leave the rest
 * attached to a version that does not exist, and the send's own error is
 * the one the caller sees.
 */
async function releaseClaimed(claimed: Types.ObjectId[], project: Types.ObjectId): Promise<void> {
  const results = await Promise.allSettled(claimed.map((id) => releaseRecording(id, project)))
  for (const [i, result] of results.entries()) {
    if (result.status === 'rejected') console.error(`Could not release recording ${String(claimed[i])}.`, result.reason)
  }
}

type FileSource = Pick<ContributionFields, 'version' | 'recording' | 'premix' | 'stems' | 'finishedMix' | 'attachments'>

/** What to read to know a version's files. */
const FILE_FIELDS = { version: 1, recording: 1, premix: 1, stems: 1, finishedMix: 1, attachments: 1 } as const

/**
 * The files a version uploaded: its full mix or the stems and edits it added,
 * the old mix it kept when converted to stems, its finished mix, and its MIDI
 * and text attachments. Never a stem it kept: that belongs to the version that
 * added it.
 */
function versionFiles(version: FileSource): Types.ObjectId[] {
  return [
    version.recording,
    version.premix,
    ...(version.stems ?? []).filter((stem) => stem.addedIn === version.version).map((stem) => stem.recording),
    version.finishedMix?.recording,
    ...(version.attachments ?? []),
  ].filter((file) => file !== undefined)
}

/** Every file a version holds or plays: what it uploaded and every stem it kept. */
function referencedFiles(version: FileSource): Types.ObjectId[] {
  return [...versionFiles(version), ...(version.stems ?? []).map((stem) => stem.recording)]
}

/** The stems a version kept from earlier versions. */
function keptFiles(version: Pick<FileSource, 'version' | 'stems'>): Types.ObjectId[] {
  return (version.stems ?? []).filter((stem) => stem.addedIn !== version.version).map((stem) => stem.recording)
}

/** Each id once. */
function distinctIds(ids: Types.ObjectId[]): Types.ObjectId[] {
  return [...new Map(ids.map((id) => [String(id), id])).values()]
}

/**
 * Lets go of the files a deleted version (or replaced finished mix) held in
 * `project`. A file its owner had saved goes back to their saved recordings,
 * ready, even past the saved-recordings limit; every other file is marked
 * `deleting`, due for the leftover sweep at once, so a version gone before its
 * files are removed never leaves them claimed. A delete retried after a partial
 * failure must never take back a returned file that has been claimed again
 * since: both steps require the file to still be held by `project`, files
 * another version of `project` (other than `leaving`) plays are left alone,
 * and the deleting mark never touches a saved file.
 */
export async function releaseForRemoval(
  files: Types.ObjectId[],
  project: Types.ObjectId,
  leaving?: Types.ObjectId,
): Promise<void> {
  const releasing = leaving ? await notPlayedElsewhere(files, project, leaving) : files
  await Recording.updateMany(
    { _id: { $in: releasing }, project, saved: true, status: 'ready' },
    { $unset: { project: 1, sweepAt: 1 } },
  )
  await Recording.updateMany(
    { _id: { $in: releasing }, project, saved: { $ne: true }, status: { $in: ['ready', 'deleting'] } },
    { $set: { status: 'deleting', sweepAt: new Date() }, $unset: { project: 1 } },
  )
}

/** The files no version of `project` other than `leaving` uses. */
async function notPlayedElsewhere(files: Types.ObjectId[], project: Types.ObjectId, leaving: Types.ObjectId): Promise<Types.ObjectId[]> {
  const others = await Contribution.find(
    {
      project,
      _id: { $ne: leaving },
      $or: [
        { recording: { $in: files } },
        { premix: { $in: files } },
        { 'stems.recording': { $in: files } },
        { 'finishedMix.recording': { $in: files } },
        { attachments: { $in: files } },
      ],
    },
    FILE_FIELDS,
  ).lean()
  const used = new Set(
    others.flatMap((version) => [
      version.recording,
      version.premix,
      ...(version.stems ?? []).map((stem) => stem.recording),
      version.finishedMix?.recording,
      ...(version.attachments ?? []),
    ]).filter((file) => file !== undefined).map(String),
  )
  return files.filter((file) => !used.has(String(file)))
}

/** Removes released files from storage now; a failure is logged where it happens, and the sweep retries it. */
async function removeReleased(storage: Storage | null, files: Types.ObjectId[]): Promise<void> {
  if (!storage) return
  for (const rec of await Recording.find({ _id: { $in: files }, status: 'deleting' }, { status: 1, key: 1 }).lean()) {
    await removeRecording(storage, rec).catch(() => {})
  }
}

// PATCH accepts only editable fields. Null clears optional metadata, while
// absent fields retain their previous values.
function parseProjectUpdate(body: unknown): UpdateProjectRequest {
  // Needs belong to each version, so they are edited per version, not here.
  const allowed = ['title', 'description', 'bpm', 'musicalKey', 'genres', 'moods', 'status', 'genreNote', 'moodNote']
  if (!isRecord(body) || Array.isArray(body) || Object.keys(body).length === 0 || Object.keys(body).some((key) => !allowed.includes(key))) {
    throw new HttpError(400, 'Provide one or more editable project fields')
  }
  const input: UpdateProjectRequest = {}
  if (body.title !== undefined) input.title = parseTitle(body.title)
  if (body.description !== undefined) input.description = body.description === null ? null : optionalText(body, 'description', DESCRIPTION_MAX) || null
  if (body.bpm !== undefined) {
    const bpm = body.bpm
    if (bpm !== null && (typeof bpm !== 'number' || !Number.isInteger(bpm) || bpm < BPM_MIN || bpm > BPM_MAX)) {
      throw new HttpError(400, `BPM must be a whole number between ${BPM_MIN} and ${BPM_MAX}`)
    }
    input.bpm = bpm
  }
  if (body.musicalKey !== undefined) input.musicalKey = body.musicalKey === null ? null : optionalTag(body, 'musicalKey', MUSICAL_KEYS)!
  if (body.genres !== undefined) input.genres = body.genres === null ? null : optionalTagList(body, 'genres', GENRES)!
  if (body.moods !== undefined) input.moods = body.moods === null ? null : optionalTagList(body, 'moods', MOODS)!
  const genreNote = parseTagNote(body.genreNote, 'genreNote')
  if (genreNote !== undefined) input.genreNote = genreNote
  const moodNote = parseTagNote(body.moodNote, 'moodNote')
  if (moodNote !== undefined) input.moodNote = moodNote
  if (body.status !== undefined) {
    if (body.status !== 'open' && body.status !== 'closed') throw new HttpError(400, 'Status must be open or closed')
    input.status = body.status
  }
  return input
}

function projectId(raw: string | string[] | undefined): Types.ObjectId {
  if (!isRecordingId(raw)) {
    throw new HttpError(400, INVALID_PROJECT_ID)
  }
  return new Types.ObjectId(raw)
}

function versionNumber(raw: string | string[] | undefined): number {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    throw new HttpError(400, 'Invalid version number')
  }
  return Number(raw)
}

// Approvals belong to individual published versions, not to the whole project.
async function setVersionApproval(id: Types.ObjectId, version: number, owner: Types.ObjectId, approved: boolean): Promise<void> {
  const project = await Project.findById(id, { owner: 1, currentVersion: 1 }).lean()
  if (!project) throw new HttpError(404, 'Project not found')
  if (!project.owner.equals(owner)) throw new HttpError(403, 'Only the project owner can approve versions')
  if (version > project.currentVersion) throw new HttpError(404, 'Version not found')
  const result = await Contribution.updateOne({ project: id, version }, { $set: { approved } }, { runValidators: true })
  // An identical repeated request is a success, not a missing version.
  if (result.matchedCount !== 1) throw new HttpError(404, 'Version not found')
}

/**
 * Refuses a base version that is gone or being deleted. A number at or below
 * the project's current version was published once, so a missing one was
 * deleted; a higher number never existed. Returns the stems the base plays.
 */
async function checkBase(id: Types.ObjectId, version: number, currentVersion: number): Promise<StemEntry[]> {
  if (version > currentVersion) throw new HttpError(404, 'Base version not found')
  const base = await Contribution.findOne(
    { project: id, version },
    { removing: 1, stems: 1, recording: 1, contributor: 1, version: 1, skillsAdded: 1 },
  ).lean()
  if (!base || base.removing) throw new HttpError(409, BASE_VERSION_DELETED)
  return playedStems(base).map(toStemEntry)
}

/**
 * Whether any version is built on `version`, including one still being sent
 * (saved before the project moves on to it). Versions saved before parents
 * were stored count as built on the version below them.
 */
async function isBuiltOn(id: Types.ObjectId, version: number): Promise<boolean> {
  const child = await Contribution.exists({
    project: id,
    $or: [{ parentVersion: version }, { version: version + 1, parentVersion: { $exists: false } }],
  })
  return child !== null
}

/**
 * A published version for its author to change, with the stems it plays now
 * (a version made before stems plays its full mix as one): 404 when there is
 * no such version, 403 for anyone but its author. `what` finishes "Only the
 * author of this version can change its …". `unchanged` matches the version
 * only while it plays exactly these stems and no delete of it has begun, so a
 * write built on this read never undoes another change, attaches files a
 * delete has already listed, or brings back a file an edit let go.
 * `storeStems` is what a write that leaves the stems alone also sets, so a
 * version made before stems stores them (and gives up its separate mix field)
 * on its author's first change.
 */
async function ownVersion(id: Types.ObjectId, version: number, author: Types.ObjectId, what: string) {
  const project = await Project.findById(id, { currentVersion: 1 }).lean()
  if (!project) throw new HttpError(404, 'Project not found')
  const existing = version <= project.currentVersion
    ? await Contribution.findOne(
      { project: id, version },
      { contributor: 1, version: 1, stems: 1, recording: 1, skillsAdded: 1, attachments: 1, finishedMix: 1 },
    ).lean()
    : null
  if (!existing) throw new HttpError(404, 'Version not found')
  if (!existing.contributor.equals(author)) throw new HttpError(403, `Only the author of this version can change its ${what}`)
  const stems = playedStems(existing)
  const unchanged: QueryFilter<ContributionFields> = existing.stems
    ? {
      _id: existing._id,
      removing: { $ne: true },
      ...Object.fromEntries(stems.map((stem, i) => [`stems.${i}.recording`, stem.recording])),
      [`stems.${stems.length}`]: { $exists: false },
    }
    : { _id: existing._id, removing: { $ne: true }, stems: { $exists: false }, recording: existing.recording ?? { $exists: false } }
  const storeStems = existing.stems ? {} : { stems }
  return { existing, stems: stems.map(toStemEntry), unchanged, storeStems }
}

/**
 * Why a conditional write to a version matched nothing: 404 when it is gone
 * or being deleted, else 409 because it changed since it was read.
 */
async function refusedWrite(versionId: Types.ObjectId): Promise<HttpError> {
  const still = await Contribution.exists({ _id: versionId, removing: { $ne: true } })
  return still ? new HttpError(409, STEMS_OUT_OF_DATE) : new HttpError(404, 'Version not found')
}

/** The part each of a version's MIDI and text files stands for. */
async function attachmentPartsOf(version: Pick<ContributionFields, 'attachments'>): Promise<Skill[]> {
  const attachments = version.attachments ?? []
  return attachments.length ? partsOfKinds((await Recording.find({ _id: { $in: attachments } }, { kind: 1 }).lean()).map((rec) => rec.kind ?? 'audio')) : []
}

/**
 * A version's added parts after its author changes its stems or finished mix:
 * what it adds now, plus any part it listed that its old stems and finished
 * mix never explained (such as Mixing on a version made before stems), so a
 * change never drops a part it did not touch.
 */
function changedParts(
  listed: readonly Skill[],
  before: Parameters<typeof addedParts>[0],
  after: Parameters<typeof addedParts>[0],
): Skill[] {
  const explained = addedParts(before)
  const parts = addedParts(after)
  return [...parts, ...listed.filter((part) => !explained.includes(part) && !parts.includes(part))]
}

/** Each part in `after` beyond its count in `before`: what a change newly adds, for filling needs. */
function newlyCounted(after: readonly Skill[], before: readonly Skill[]): Skill[] {
  const left = [...before]
  return after.filter((part) => {
    const i = left.indexOf(part)
    if (i === -1) return true
    left.splice(i, 1)
    return false
  })
}

/** A version's added parts with `finishedMix` as its finished mix (or none), its stems unchanged. */
async function partsWithFinishedMix(
  existing: Pick<ContributionFields, 'version' | 'attachments' | 'skillsAdded' | 'finishedMix'>,
  stems: StemEntry[],
  finishedMix: FinishedMixRequest | null,
): Promise<Skill[]> {
  const base = { stems, version: existing.version, attachmentParts: await attachmentPartsOf(existing) }
  return changedParts(
    existing.skillsAdded ?? [],
    { ...base, finishedMixTags: existing.finishedMix?.tags ?? null },
    { ...base, finishedMixTags: finishedMix?.tags ?? null },
  )
}

/** Stored descriptions only when there are some, so a version without any holds no empty map. */
function notesField(needs: VersionNeeds) {
  return Object.keys(needs.needNotes).length ? { needNotes: needs.needNotes } : {}
}

export function projectsRouter(storage: Storage | null = null): Router {
  const router = Router()
  router.use('/projects', requireAuth)

  // Static vocabulary is public so the signup picker can also use it.
  router.get('/tags', (_req, res) => {
    respond<TagOptionsDto>(res, 200, 'OK', {
      skills: [...SKILLS], genres: [...GENRES], moods: [...MOODS], musicalKeys: [...MUSICAL_KEYS],
      bpmMin: BPM_MIN, bpmMax: BPM_MAX,
    })
  })

  router.post('/projects', async (req, res) => {
    const { project: input, audio: sent } = parseCreateProject(req.body)
    const levels = parseLevels(req.body)
    const owner = req.user!._id
    const audio = await planVersionAudio({ ...sent, base: [], choices: [] }, owner, 1)
    const project = new Project({ ...input, owner, stems: true })
    const usage = await reserveDaily(owner, 'publish')
    const claimed: Types.ObjectId[] = []
    try {
      const { attachments } = await claimFiles({ audioIds: audio.newAudio, attachmentIds: sent.attachmentIds }, owner, project._id, claimed)
      await Contribution.create({
        project: project._id,
        contributor: owner,
        version: 1,
        parentVersion: null,
        approved: false,
        // Version 1 lists its parts like any other version: from its stems.
        skillsAdded: audio.skillsAdded,
        needs: input.needs,
        ...(input.needNotes ? { needNotes: input.needNotes } : {}),
        note: ORIGINAL_TRACK_NOTE,
        ...levels,
        ...audioFields(audio),
        ...(attachments.length ? { attachments } : {}),
      })
      await project.save()
    } catch (err) {
      // Compensate if any write fails; the current test DB is standalone.
      await Project.deleteOne({ _id: project._id })
      await Contribution.deleteMany({ project: project._id })
      await releaseClaimed(claimed, project._id)
      await releaseDaily(usage)
      throw err
    }
    respond<ProjectDto>(res, 201, 'Project created', toProjectDto(project, req.user!.displayName))
  })

  router.get('/projects', async (req, res) => {
    const matched = flag(req.query.matched, 'matched')
    const mine = flag(req.query.mine, 'mine')
    if (matched && mine) throw new HttpError(400, 'Choose either matched or mine')

    // General browsing and skill-matched feeds show only open projects.
    // The mine filter also includes closed projects in the owner's dashboard.
    const filter: QueryFilter<ProjectFields> = mine
      ? { owner: req.user!._id }
      : matched
        ? { status: 'open', needs: { $in: matchingSkills(req.user!.skills) }, owner: { $ne: req.user!._id } }
        : { status: 'open' }
    const genre = optionalTag(req.query, 'genre', GENRES)
    const mood = optionalTag(req.query, 'mood', MOODS)
    const musicalKey = optionalTag(req.query, 'musicalKey', MUSICAL_KEYS)
    const rawNeed = req.query.need
    // Every clause below must hold, so each is its own $and entry and none
    // overwrites another or the matched feed's own needs clause.
    const and: QueryFilter<ProjectFields>[] = []
    // A genre or mood matches any entry of the list, or the single value of a
    // project saved before the lists.
    if (genre !== undefined) and.push({ $or: [{ genres: genre }, { genre }] })
    if (mood !== undefined) and.push({ $or: [{ moods: mood }, { mood }] })
    if (musicalKey !== undefined) filter.musicalKey = musicalKey
    // Keep the matched filter as well: the requested skill must be present
    // AND at least one of the signed-in user's skills must be present.
    if (rawNeed !== undefined) and.push({ needs: { $in: matchingSkills(parseNeeds([rawNeed])) } })
    if (and.length) filter.$and = and
    const rawBpm = req.query.bpm
    if (rawBpm !== undefined) {
      if (typeof rawBpm !== 'string' || !/^\d+$/.test(rawBpm) || Number(rawBpm) < BPM_MIN || Number(rawBpm) > BPM_MAX) {
        throw new HttpError(400, `BPM must be a whole number between ${BPM_MIN} and ${BPM_MAX}`)
      }
      filter.bpm = Number(rawBpm)
    }
    const projects = await Project.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .limit(LIST_LIMIT)
      .lean()
    const ownerIds = [...new Set(projects.map((project) => String(project.owner)))]
    const owners = await User.find({ _id: { $in: ownerIds } }, { displayName: 1 }).lean()
    const names = new Map(owners.map((user) => [String(user._id), user.displayName]))
    const dtos = projects.map((project) => toProjectDto(project, names.get(String(project.owner))))
    if (!mine) {
      // Point each card at the published versions that need the viewer, on
      // the matched feed and on the full list alike; never on their own projects.
      const fits = matchingSkills(req.user!.skills)
      const versions = await Contribution.find(
        { project: { $in: projects.map((project) => project._id) } },
        { project: 1, version: 1, parentVersion: 1, skillsAdded: 1, needs: 1, needNotes: 1 },
      ).lean()
      const byProject = new Map<string, typeof versions>()
      for (const v of versions) {
        const key = String(v.project)
        if (!byProject.has(key)) byProject.set(key, [])
        byProject.get(key)!.push(v)
      }
      projects.forEach((project, i) => {
        if (project.owner.equals(req.user!._id)) {
          dtos[i].matchedVersions = []
          return
        }
        const own = (byProject.get(String(project._id)) ?? []).filter((v) => v.version <= project.currentVersion)
        dtos[i].matchedVersions = [...effectiveNeeds(project, own)]
          .filter(([, v]) => v.needs.some((need) => fits.includes(need)))
          .map(([version]) => version)
          .sort((a, b) => a - b)
      })
    }
    const tagged = dtos.filter(hasExquisiteTags)
    const candidates = tagged.length
      ? await Contribution.find(
        { project: { $in: tagged.map((dto) => dto.id) } },
        { project: 1, version: 1, recording: 1, 'stems.recording': 1, 'finishedMix.recording': 1, postProcessing: 1, effects: 1, ai: 1 },
      ).sort({ version: 1 }).lean()
      : []
    const lossless = await losslessVersions(candidates)
    const versionsOf = new Map<string, typeof candidates>()
    for (const v of candidates) {
      const key = String(v.project)
      if (!versionsOf.has(key)) versionsOf.set(key, [])
      versionsOf.get(key)!.push(v)
    }
    for (const dto of dtos) {
      dto.exquisiteVersions = (versionsOf.get(dto.id) ?? [])
        .filter((v) => v.version <= dto.currentVersion && isExquisite({ ...v, losslessAudio: lossless(v) }, dto))
        .map((v) => v.version)
    }
    respond<ProjectDto[]>(res, 200, 'OK', dtos)
  })

  router.get('/projects/:id', async (req, res) => {
    const id = projectId(req.params.id)
    const project = await Project.findById(id).lean()
    if (!project) throw new HttpError(404, 'Project not found')
    const owner = await User.findById(project.owner, { displayName: 1 }).lean()
    respond<ProjectDto>(res, 200, 'OK', toProjectDto(project, owner?.displayName))
  })

  router.patch('/projects/:id', async (req, res) => {
    const id = projectId(req.params.id)
    const input = parseProjectUpdate(req.body)
    const owner = req.user!._id
    const existing = await Project.findById(id, { owner: 1, genres: 1, genre: 1, moods: 1, mood: 1, genreNote: 1, moodNote: 1 }).lean()
    if (!existing) throw new HttpError(404, 'Project not found')
    if (!existing.owner.equals(owner)) throw new HttpError(403, 'Only the project owner can edit this project')

    // Genres or moods that no longer include Other lose their description.
    // A sent list also drops the single value a project saved before the
    // lists may hold, so clearing the list cannot bring that value back.
    const legacy: Record<string, 1> = {}
    for (const [list, single, note] of [['genres', 'genre', 'genreNote'], ['moods', 'mood', 'moodNote']] as const) {
      const sent = input[list]
      const tags = sent === undefined ? tagList(existing[list], existing[single]) : sent ?? []
      checkTagNote(input[note], tags, list)
      if (!tags.includes(OTHER) && existing[note]) input[note] = null
      if (sent !== undefined) {
        legacy[single] = 1
        if (sent?.length === 0) input[list] = null
      }
    }

    // Allow optional tags to be cleared without storing null in the schema.
    const set = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== null))
    const unset = { ...legacy, ...Object.fromEntries(Object.entries(input).filter(([, value]) => value === null).map(([key]) => [key, 1])) }
    const project = await Project.findOneAndUpdate(
      { _id: id, owner },
      { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) },
      { returnDocument: 'after', runValidators: true },
    )
    if (!project) throw new HttpError(404, 'Project not found')
    respond<ProjectDto>(res, 200, 'Project updated', toProjectDto(project, req.user!.displayName))
  })

  // The owner can delete the project, which is its original version, with
  // every version anyone added and all their files (each contributor's saved
  // files go back to their saved recordings). Closing it first makes a
  // send still in flight roll itself back, and marking its versions before
  // reading their files makes a finished mix attached after the read refuse
  // itself, as for a version delete. A failure part way leaves it closed and
  // marked; deleting again finishes.
  router.delete('/projects/:id', async (req, res) => {
    const id = projectId(req.params.id)
    const project = await Project.findById(id, { owner: 1 }).lean()
    if (!project) throw new HttpError(404, 'Project not found')
    if (!project.owner.equals(req.user!._id)) throw new HttpError(403, 'Only the project owner can delete this project')

    const closed = await Project.findOneAndUpdate(
      { _id: id },
      { $set: { status: 'closed' } },
      { returnDocument: 'after', projection: { currentVersion: 1 } },
    ).lean()
    if (!closed) throw new HttpError(404, 'Project not found')
    // Closed, the project can't move on, so a version above its number is a
    // send still in flight: its own rollback gives the files back to the sender.
    await Contribution.updateMany({ project: id, version: { $lte: closed.currentVersion } }, { $set: { removing: true } }, { timestamps: false })
    const versions = await Contribution.find(
      { project: id, version: { $lte: closed.currentVersion } },
      FILE_FIELDS,
    ).lean()
    // Every file any version holds or plays, including a stem its own version replaced that a later one still plays.
    const files = distinctIds(versions.flatMap(referencedFiles))
    await releaseForRemoval(files, id)
    await Contribution.deleteMany({ project: id })
    await Project.deleteOne({ _id: id })
    await removeReleased(storage, files)
    res.status(204).end()
  })

  // The caller's published versions on other people's projects (version 1 is
  // always the owner's, so it never appears here).
  router.get('/contributions', requireAuth, async (req, res) => {
    if (!flag(req.query.mine, 'mine')) throw new HttpError(400, 'mine must be true')
    const me = req.user!._id
    const versions = await Contribution.find({ contributor: me, version: { $gt: 1 } })
      .sort({ createdAt: -1, _id: -1 })
      .lean()
    const projects = await Project.find({ _id: { $in: [...new Set(versions.map((v) => String(v.project)))] } }).lean()
    const byId = new Map(projects.map((project) => [String(project._id), project]))
    const shown = versions
      .filter((v) => {
        const project = byId.get(String(v.project))
        return project !== undefined && !project.owner.equals(me) && v.version <= project.currentVersion
      })
      .slice(0, LIST_LIMIT)
    const owners = await User.find({ _id: { $in: [...new Set(shown.map((v) => String(byId.get(String(v.project))!.owner)))] } }, { displayName: 1 }).lean()
    const names = new Map(owners.map((user) => [String(user._id), user.displayName]))
    respond<MyContributionDto[]>(res, 200, 'OK', shown.map((v) => {
      const project = byId.get(String(v.project))!
      return {
        ...toContributionDto(v, req.user!.displayName),
        projectTitle: project.title,
        projectOwnerDisplayName: names.get(String(project.owner)) ?? '',
      }
    }))
  })

  router.get('/projects/:id/contributions', async (req, res) => {
    const id = projectId(req.params.id)
    const project = await Project.findById(id).lean()
    if (!project) throw new HttpError(404, 'Project not found')
    // Only versions published by the project update are visible.
    const versions = await Contribution.find({ project: id, version: { $lte: project.currentVersion } })
      .sort({ version: -1 })
      .lean()
    const contributorIds = [...new Set(versions.map((version) => String(version.contributor)))]
    const users = await User.find({ _id: { $in: contributorIds } }, { displayName: 1 }).lean()
    const names = new Map(users.map((user) => [String(user._id), user.displayName]))
    const needs = effectiveNeeds(project, versions)
    const [lossless, attachmentsOf, stemsOf] = await Promise.all([
      losslessVersions(versions),
      attachmentsByVersion(versions),
      stemsByVersion(versions),
    ])
    respond<ContributionDto[]>(res, 200, 'OK', versions.map((version) => ({
      ...toContributionDto(version, names.get(String(version.contributor)), needs.get(version.version)),
      ...stemsOf(version),
      losslessAudio: lossless(version),
      attachments: attachmentsOf(version),
    })))
  })

  router.post('/projects/:id/contributions', async (req, res) => {
    const id = projectId(req.params.id)
    const input = parseContribution(req.body)
    const levels = parseLevels(req.body)
    const contributor = req.user!._id
    const project = await Project.findById(id).lean()
    if (!project) throw new HttpError(404, 'Project not found')
    if (project.status !== 'open') throw new HttpError(409, 'This project is closed')
    // A page from before stems sends one recordingId instead.
    if (!input.baseStems) throw new HttpError(400, STEMS_OUT_OF_DATE)
    // A contribution can branch from any published version of this project.
    // Omitted baseVersion preserves the existing default (latest numbered mix).
    const parentVersion = input.baseVersion ?? project.currentVersion
    const base = await checkBase(id, parentVersion, project.currentVersion)
    const version = project.currentVersion + 1
    const audio = await planVersionAudio({ ...input.audio, base, choices: input.baseStems }, contributor, version)
    const { skillsAdded } = audio

    // The new version starts from its parent's needs minus what its added
    // parts fill, unless the contributor said what it needs. No other
    // version changes, beyond storing the needs older versions derive.
    const parentNeeds = (await materializeVersionNeeds(id)).get(parentVersion)!
    const left = remainingDescribedNeeds(parentNeeds, audio.partsFilling)
    const needList = input.needs ?? left.needs
    // Without sent descriptions, a need keeps the ones its parts left open; a
    // need the contributor added back after it was filled takes the parent's.
    const needs: VersionNeeds = {
      needs: needList,
      needNotes: parseSkillNotes(field(req.body, 'needNotes'), needList, 'needNotes') ?? keptNotes({ ...parentNeeds.needNotes, ...left.needNotes }, needList),
    }

    // The unique project/version index prevents simultaneous submissions from
    // creating duplicate versions. The conditional update also checks that
    // the project is still open and still at the version we read.
    const contribution = new Contribution({
      project: id,
      contributor,
      version,
      parentVersion,
      approved: false,
      skillsAdded,
      ...audioFields(audio),
      needs: needs.needs,
      ...notesField(needs),
      ...levels,
      ...(input.note ? { note: input.note } : {}),
    })
    const usage = await reserveDaily(contributor, 'publish')
    const claimed: Types.ObjectId[] = []
    let saved = false
    try {
      // Only this version's own files: the stems it keeps stay with the versions that added them.
      const { attachments } = await claimFiles({ audioIds: audio.newAudio, attachmentIds: input.audio.attachmentIds }, contributor, id, claimed)
      if (attachments.length) contribution.attachments = attachments
      try {
        await contribution.save()
      } catch (err) {
        if (isRecord(err) && err.code === 11000) throw new HttpError(409, SENT_AT_SAME_MOMENT)
        throw err
      }
      saved = true
      // Checked again now that this version is saved: a delete or Edit stems
      // of the base that started meanwhile either sees this version or is
      // seen here, so this version never keeps a stem the base let go.
      const baseNow = await checkBase(id, parentVersion, project.currentVersion)
      if (baseNow.map((stem) => stem.recordingId).join() !== base.map((stem) => stem.recordingId).join()) {
        throw new HttpError(409, STEMS_OUT_OF_DATE)
      }
      const updated = await Project.updateOne(
        { _id: id, status: 'open', currentVersion: project.currentVersion },
        { $inc: { currentVersion: 1 } },
        { runValidators: true },
      )
      if (updated.modifiedCount !== 1) {
        const closed = !(await Project.exists({ _id: id, status: 'open' }))
        throw new HttpError(409, closed ? 'This project is closed' : SENT_AT_SAME_MOMENT)
      }
    } catch (err) {
      if (saved) await Contribution.deleteOne({ _id: contribution._id })
      await releaseClaimed(claimed, id)
      await releaseDaily(usage)
      if (saved) {
        // A stem kept from a base whose author edited it away meanwhile is now
        // played by nobody. Last, and never in place of the send's own error.
        const kept = keptFiles(contribution)
        try {
          await releaseForRemoval(kept, id, contribution._id)
          await removeReleased(storage, kept)
        } catch (releaseErr) {
          console.error('Could not release the stems a rolled-back version kept.', releaseErr)
        }
      }
      throw err
    }
    await refreshNeedsSummary(id)
    const [attachmentsOf, stemsOf] = await Promise.all([attachmentsByVersion([contribution]), stemsByVersion([contribution])])
    respond<ContributionDto>(res, 201, 'Contribution created', {
      ...toContributionDto(contribution, req.user!.displayName, needs),
      ...stemsOf(contribution),
      attachments: attachmentsOf(contribution),
    })
  })

  // A version's needs belong to its author (version 1's is the owner), so
  // nobody else can change them, the project owner included. Works on closed
  // projects too, as approvals do.
  router.put('/projects/:id/contributions/:version/needs', async (req, res) => {
    const id = projectId(req.params.id)
    const version = versionNumber(req.params.version)
    const needList = parseNeedList(field(req.body, 'needs'))
    const project = await Project.findById(id, { currentVersion: 1 }).lean()
    if (!project) throw new HttpError(404, 'Project not found')
    const existing = version <= project.currentVersion ? await Contribution.findOne({ project: id, version }, { contributor: 1 }).lean() : null
    if (!existing) throw new HttpError(404, 'Version not found')
    if (!existing.contributor.equals(req.user!._id)) throw new HttpError(403, 'Only the author of this version can change its needs')
    const sentNotes = parseSkillNotes(field(req.body, 'needNotes'), needList, 'needNotes')

    const current = (await materializeVersionNeeds(id)).get(version)!
    const needs: VersionNeeds = { needs: needList, needNotes: sentNotes ?? keptNotes(current.needNotes, needList) }
    const updated = await Contribution.findOneAndUpdate(
      { _id: existing._id },
      Object.keys(needs.needNotes).length
        ? { $set: { needs: needs.needs, needNotes: needs.needNotes } }
        : { $set: { needs: needs.needs }, $unset: { needNotes: 1 } },
      { returnDocument: 'after', runValidators: true },
    )
    if (!updated) throw new HttpError(404, 'Version not found')
    await refreshNeedsSummary(id)
    respond<ContributionDto>(res, 200, 'Version needs updated', toContributionDto(updated, req.user!.displayName, needs))
  })

  /**
   * A version as its author sees it after a change, with its stems and finished
   * mix filled in, and whether its audio is still lossless.
   */
  async function withStems(version: Parameters<typeof toContributionDto>[0] & StemSource, displayName: string): Promise<ContributionDto> {
    const [stemsOf, lossless] = await Promise.all([stemsByVersion([version]), losslessVersions([version])])
    return { ...toContributionDto(version, displayName), ...stemsOf(version), losslessAudio: lossless(version) }
  }

  /**
   * Lets go of the finished mix a version had before a change (if any), like a
   * deleted version's files: deleted, or returned to its owner if they had saved it.
   */
  async function releaseOldFinishedMix(before: Pick<ContributionFields, 'finishedMix'>, project: Types.ObjectId): Promise<void> {
    const old = before.finishedMix ? [before.finishedMix.recording] : []
    await releaseForRemoval(old, project)
    await removeReleased(storage, old)
  }

  // A version's stems belong to its author, like its needs: they can relabel
  // or replace the stems it uploaded and add more, on closed projects too.
  // Only this version changes; versions built on it keep what they play. A
  // replaced file goes once no version plays it.
  router.put('/projects/:id/contributions/:version/stems', async (req, res) => {
    const id = projectId(req.params.id)
    const version = versionNumber(req.params.version)
    const choices = parseStemEdits(field(req.body, 'stems'))
    const newStems = parseNewStems(field(req.body, 'newStems'), 'newStems')
    const author = req.user!._id
    const { existing, stems: current, unchanged } = await ownVersion(id, version, author, 'stems')
    const plan = planStemEdit({ current, choices, newStems, author: String(author), version })
    if (!plan.ok) throw new HttpError(400, STEM_PLAN_MESSAGES[plan.error])

    // Store the needs versions derive before this version's added parts
    // change. What the edit newly adds fills this version's needs; a part it
    // removed brings none back.
    const [attachmentParts, derivedNeeds] = await Promise.all([attachmentPartsOf(existing), materializeVersionNeeds(id)])
    const needsBefore = derivedNeeds.get(version)!
    const base = { version, finishedMixTags: existing.finishedMix?.tags ?? null, attachmentParts }
    const skillsAdded = changedParts(existing.skillsAdded ?? [], { ...base, stems: current }, { ...base, stems: plan.stems })
    const needs = remainingDescribedNeeds(needsBefore, newlyCounted(countedParts({ ...base, stems: plan.stems }), countedParts({ ...base, stems: current })))
    const had = new Set(current.map((stem) => stem.recordingId))
    const added = plan.stems.filter((stem) => !had.has(stem.recordingId)).map((stem) => stem.recordingId)

    const claimed: Types.ObjectId[] = []
    let updated
    try {
      await claimFiles({ audioIds: added, attachmentIds: [] }, author, id, claimed)
      updated = await Contribution.findOneAndUpdate(
        unchanged,
        {
          $set: { stems: plan.stems.map(toStoredStem), skillsAdded, needs: needs.needs, ...notesField(needs) },
          $unset: { recording: 1, ...(Object.keys(needs.needNotes).length ? {} : { needNotes: 1 }) },
        },
        { returnDocument: 'after', runValidators: true },
      )
      if (!updated) throw await refusedWrite(existing._id)
    } catch (err) {
      await releaseClaimed(claimed, id)
      throw err
    }
    // Only files the version no longer plays; planStemEdit already refuses reusing one.
    const replaced = plan.replaced.filter((recordingId) => !plan.stems.some((stem) => stem.recordingId === recordingId)).map((recordingId) => new Types.ObjectId(recordingId))
    await releaseForRemoval(replaced, id, existing._id)
    await removeReleased(storage, replaced)
    await refreshNeedsSummary(id)
    respond<ContributionDto>(res, 200, 'Stems saved', { ...(await withStems(updated, req.user!.displayName)), needs: needs.needs, needNotes: needs.needNotes })
  })

  // A version's balance belongs to its author, like its needs: the levels its
  // stems play at for every listener. Works on closed projects too.
  router.put('/projects/:id/contributions/:version/balance', async (req, res) => {
    const id = projectId(req.params.id)
    const version = versionNumber(req.params.version)
    const levels = parseBalance(field(req.body, 'balance'))
    const { existing, stems, unchanged } = await ownVersion(id, version, req.user!._id, 'balance')
    const balanced = applyBalance(stems, levels)
    if (!balanced.ok) throw new HttpError(400, STEMS_OUT_OF_DATE)
    const updated = await Contribution.findOneAndUpdate(
      unchanged,
      { $set: { stems: balanced.stems.map(toStoredStem) }, $unset: { recording: 1 } },
      { returnDocument: 'after', runValidators: true },
    )
    if (!updated) throw await refusedWrite(existing._id)
    respond<ContributionDto>(res, 200, 'Balance saved', await withStems(updated, req.user!.displayName))
  })

  // Only a version's author attaches, replaces or removes its finished mix.
  // The new file is claimed first, then set on the version only if the
  // version is still there and no delete of it has begun; otherwise the
  // claim is let go. A replaced or removed mix goes like a deleted version's
  // files: deleted, or back to its owner's saved recordings if they saved it.
  router.put('/projects/:id/contributions/:version/finished-mix', async (req, res) => {
    const id = projectId(req.params.id)
    const version = versionNumber(req.params.version)
    const finishedMix = parseFinishedMix(req.body ?? null)!
    const author = req.user!._id
    const { existing, stems, unchanged, storeStems } = await ownVersion(id, version, author, 'finished mix')
    const skillsAdded = await partsWithFinishedMix(existing, stems, finishedMix)
    // Store the needs versions derive before this version's added parts change.
    await materializeVersionNeeds(id)
    const claimed: Types.ObjectId[] = []
    let before
    try {
      claimed.push(await claimRecording(finishedMix.recordingId, author, id, 'audio'))
      before = await Contribution.findOneAndUpdate(
        unchanged,
        { $set: { ...storeStems, finishedMix: { recording: claimed[0], tags: finishedMix.tags }, skillsAdded }, $unset: { recording: 1 } },
        { returnDocument: 'before', runValidators: true },
      )
      if (!before) throw await refusedWrite(existing._id)
    } catch (err) {
      await releaseClaimed(claimed, id)
      throw err
    }
    await releaseOldFinishedMix(before, id)
    const updated = { ...before.toObject(), ...storeStems, recording: undefined, skillsAdded, finishedMix: { recording: claimed[0], tags: finishedMix.tags } }
    respond<ContributionDto>(res, 200, 'Finished mix saved', await withStems(updated, req.user!.displayName))
  })

  router.delete('/projects/:id/contributions/:version/finished-mix', async (req, res) => {
    const id = projectId(req.params.id)
    const version = versionNumber(req.params.version)
    const { existing, stems, unchanged } = await ownVersion(id, version, req.user!._id, 'finished mix')
    const skillsAdded = await partsWithFinishedMix(existing, stems, null)
    // Store the needs versions derive before this version's added parts change.
    await materializeVersionNeeds(id)
    const before = await Contribution.findOneAndUpdate(
      unchanged,
      { $set: { skillsAdded }, $unset: { finishedMix: 1 } },
      { returnDocument: 'before', runValidators: true },
    )
    if (!before) throw await refusedWrite(existing._id)
    await releaseOldFinishedMix(before, id)
    const updated = { ...before.toObject(), skillsAdded, finishedMix: undefined }
    respond<ContributionDto>(res, 200, 'Finished mix removed', await withStems(updated, req.user!.displayName))
  })

  // A version's author can take it back, with its files, while nothing is
  // built on it; files its author had saved go back to their saved recordings. The version is marked before the check for later versions,
  // and a send re-checks its base after saving, so whichever runs second
  // sees the other. Works on closed projects and approved versions too.
  router.delete('/projects/:id/contributions/:version', async (req, res) => {
    const id = projectId(req.params.id)
    const version = versionNumber(req.params.version)
    const project = await Project.findById(id, { currentVersion: 1 }).lean()
    if (!project) throw new HttpError(404, 'Project not found')
    const target = version <= project.currentVersion
      ? await Contribution.findOne({ project: id, version }, { contributor: 1 }).lean()
      : null
    if (!target) throw new HttpError(404, 'Version not found')
    if (version === 1) throw new HttpError(409, 'The original version can’t be deleted')
    if (!target.contributor.equals(req.user!._id)) throw new HttpError(403, 'Only the author of this version can delete it')

    // Store the needs older versions derive before the summary changes.
    await materializeVersionNeeds(id)
    const unmark = () => Contribution.updateOne({ _id: target._id }, { $unset: { removing: 1 } })
    // Its files are read with the mark, so a finished mix attached before the
    // mark is released here, and one attached after it is refused.
    const marked = await Contribution.findOneAndUpdate(
      { _id: target._id },
      { $set: { removing: true } },
      { returnDocument: 'after', projection: FILE_FIELDS },
    )
    if (!marked) throw new HttpError(404, 'Version not found')
    let builtOn: boolean
    try {
      builtOn = await isBuiltOn(id, version)
    } catch (err) {
      // Never leave the mark behind: it would refuse every send on this version.
      await unmark()
      throw err
    }
    if (builtOn) {
      await unmark()
      throw new HttpError(409, BUILT_ON_VERSION)
    }

    // Its own files first; from here a failure leaves the mark, and deleting
    // again finishes the job. The stems it only kept go after the document,
    // once no version plays them (their own version may have replaced them
    // with Edit stems): an edit racing this delete then sees one or the other.
    const files = versionFiles(marked)
    await releaseForRemoval(files, id, target._id)
    await Contribution.deleteOne({ _id: target._id })
    const kept = keptFiles(marked)
    await releaseForRemoval(kept, id, target._id)
    await refreshNeedsSummary(id)
    await removeReleased(storage, [...files, ...kept])
    res.status(204).end()
  })

  router.put('/projects/:id/contributions/:version/approval', async (req, res) => {
    await setVersionApproval(projectId(req.params.id), versionNumber(req.params.version), req.user!._id, true)
    res.status(204).end()
  })

  router.delete('/projects/:id/contributions/:version/approval', async (req, res) => {
    await setVersionApproval(projectId(req.params.id), versionNumber(req.params.version), req.user!._id, false)
    res.status(204).end()
  })

  return router
}
