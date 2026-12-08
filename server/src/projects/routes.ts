// /api/projects: create and browse musical projects and retrieve details.
// Every route requires a signed-in user. Recordings are uploaded and confirmed
// through /api/recordings before they can be attached to a version.
import type { AttachmentDto, ContributionDto, ContributionLevels, MyContributionDto, CreateContributionRequest, CreateProjectRequest, ProjectDto, Skill, TagOptionsDto, UpdateProjectRequest } from '@exquisite-chorus/shared'
import { hasExquisiteTags, isExquisite, isLosslessType } from '@exquisite-chorus/shared/exquisite'
import { BASE_VERSION_DELETED, BUILT_ON_VERSION, INVALID_PROJECT_ID, SENT_AT_SAME_MOMENT } from '@exquisite-chorus/shared/messages'
import { mayOmitMix, MIX_REQUIRED } from '@exquisite-chorus/shared/recordings'
import { fitsChars, visibleText } from '@exquisite-chorus/shared/text'
import { GENRES, LEVEL_FIELDS, LEVEL_SCALES, MOODS, MUSICAL_KEYS, OTHER, SKILLS, matchingSkills, remainingNeeds } from '@exquisite-chorus/shared/vocabulary'
import { Router } from 'express'
import { Types, type QueryFilter } from 'mongoose'
import { requireAuth } from '../auth/guards.js'
import { User } from '../auth/user.model.js'
import { field, flag, HttpError, isRecord, respond } from '../http.js'
import { releaseDaily, reserveDaily } from '../limits/dailyLimit.js'
import { Contribution, NOTE_MAX, ORIGINAL_TRACK_NOTE, toContributionDto, type ContributionFields } from '../models/contribution.model.js'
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

function parseCreateProject(body: unknown): CreateProjectRequest & { attachmentIds: string[] } {
  const title = parseTitle(field(body, 'title'))

  const needs = parseNeeds(field(body, 'needs'))
  const recordingId = optionalRecordingId(body)
  if (recordingId === undefined) throw new HttpError(400, 'A new project needs its original track: upload it first')
  const attachmentIds = parseAttachmentIds(body)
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
  return {
    title,
    needs,
    recordingId,
    attachmentIds,
    ...(description ? { description } : {}),
    ...(bpm === undefined ? {} : { bpm: bpm as number }),
    ...(musicalKey === undefined ? {} : { musicalKey }),
    ...(genres.length ? { genres } : {}),
    ...(moods.length ? { moods } : {}),
    ...(needNotes && Object.keys(needNotes).length ? { needNotes } : {}),
    ...(genreNote ? { genreNote } : {}),
    ...(moodNote ? { moodNote } : {}),
  }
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

function optionalRecordingId(body: unknown): string | undefined {
  const value = field(body, 'recordingId')
  if (value === undefined) return undefined
  if (!isRecordingId(value)) throw new HttpError(400, 'Invalid recording id')
  return value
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

function parseContribution(body: unknown): CreateContributionRequest & { attachmentIds: string[] } {
  const note = optionalText(body, 'note', NOTE_MAX)
  const recordingId = optionalRecordingId(body)
  const attachmentIds = parseAttachmentIds(body)
  if (!recordingId && attachmentIds.length === 0) throw new HttpError(400, MIX_REQUIRED)
  const baseVersion = field(body, 'baseVersion')
  if (baseVersion !== undefined && (typeof baseVersion !== 'number' || !Number.isSafeInteger(baseVersion) || baseVersion < 1)) {
    throw new HttpError(400, 'baseVersion must be a positive whole number')
  }
  const rawNeeds = field(body, 'needs')
  const rawSkillsAdded = field(body, 'skillsAdded')
  let skillsAdded: Skill[] | undefined
  if (rawSkillsAdded !== undefined) {
    if (!Array.isArray(rawSkillsAdded) || rawSkillsAdded.some((skill) => typeof skill !== 'string' || !(SKILLS as readonly string[]).includes(skill))) {
      throw new HttpError(400, 'skillsAdded must be an array of skills from the skill picker')
    }
    skillsAdded = [...new Set(rawSkillsAdded)] as Skill[]
  }
  return {
    ...(note ? { note } : {}),
    ...(recordingId === undefined ? {} : { recordingId }),
    attachmentIds,
    ...(baseVersion === undefined ? {} : { baseVersion: baseVersion as number }),
    ...(rawNeeds === undefined ? {} : { needs: parseNeedList(rawNeeds) }),
    ...(skillsAdded === undefined ? {} : { skillsAdded }),
  }
}

// Atomically claim a ready recording. A user can only attach their own
// confirmed files, and a recording can belong to only one submitted version.
// `as` says which slot it fills: the audio mix, or a MIDI or text attachment.
async function claimRecording(id: string, owner: Types.ObjectId, project: Types.ObjectId, as: 'mix' | 'attachment'): Promise<Types.ObjectId> {
  const owned = await Recording.findOne({ _id: id, owner }).lean()
  if (!owned) throw new HttpError(404, 'Recording not found')
  const isAudio = (owned.kind ?? 'audio') === 'audio'
  if (as === 'mix' && !isAudio) throw new HttpError(409, 'The mix must be an audio recording; send MIDI and text files as attachments')
  if (as === 'attachment' && isAudio) throw new HttpError(409, 'Only MIDI and text files can be attached; send audio as the mix')
  if (owned.status !== 'ready' || !owned.key) throw new HttpError(409, 'Confirm the upload before submitting it')
  const claimed = await Recording.findOneAndUpdate(
    { _id: id, owner, status: 'ready', project: { $exists: false }, kind: as === 'mix' ? AUDIO_KIND : ATTACHMENT_KIND },
    { $set: { project } },
    { returnDocument: 'after' },
  )
  if (!claimed) throw new HttpError(409, 'Recording already attached to a project')
  return claimed._id
}

/**
 * Claims the mix, then each attachment in order, into `claimed` as it goes, so
 * a failure part way leaves exactly what this request holds for the caller to
 * release. Never a blanket release by project: another version of the same
 * project holds its own files under the same project.
 */
async function claimFiles(
  input: { recordingId?: string; attachmentIds: string[] },
  owner: Types.ObjectId,
  project: Types.ObjectId,
  claimed: Types.ObjectId[],
): Promise<{ recording?: Types.ObjectId; attachments: Types.ObjectId[] }> {
  let recording: Types.ObjectId | undefined
  if (input.recordingId) {
    recording = await claimRecording(input.recordingId, owner, project, 'mix')
    claimed.push(recording)
  }
  const attachments: Types.ObjectId[] = []
  for (const id of input.attachmentIds) {
    const attachment = await claimRecording(id, owner, project, 'attachment')
    claimed.push(attachment)
    attachments.push(attachment)
  }
  return { recording, attachments }
}

/**
 * The kinds of the caller's own attachments, for the mix rule; 404 when one
 * is not theirs. Claiming checks the rest (ready, unused, right kind).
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

async function losslessRecordings(ids: (Types.ObjectId | undefined)[]): Promise<Set<string>> {
  const recordings = await Recording.find({ _id: { $in: ids.filter((id) => id !== undefined) } }, { contentType: 1 }).lean()
  return new Set(recordings.filter((rec) => isLosslessType(rec.contentType)).map((rec) => String(rec._id)))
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

/** A version's audio mix and its MIDI and text attachments. */
function versionFiles(version: Pick<ContributionFields, 'recording' | 'attachments'>): Types.ObjectId[] {
  return [version.recording, ...(version.attachments ?? [])].filter((file) => file !== undefined)
}

/**
 * Lets go of a deleted version's files, due for the leftover sweep at once, so
 * a version gone before its files are removed never leaves them claimed.
 */
async function releaseForRemoval(files: Types.ObjectId[]): Promise<void> {
  await Recording.updateMany(
    { _id: { $in: files }, status: { $in: ['ready', 'deleting'] } },
    { $set: { status: 'deleting', sweepAt: new Date() }, $unset: { project: 1 } },
  )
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
  if (typeof raw !== 'string' || !/^[a-f\d]{24}$/i.test(raw)) {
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
 * deleted; a higher number never existed.
 */
async function checkBase(id: Types.ObjectId, version: number, currentVersion: number): Promise<void> {
  if (version > currentVersion) throw new HttpError(404, 'Base version not found')
  const base = await Contribution.findOne({ project: id, version }, { removing: 1 }).lean()
  if (!base || base.removing) throw new HttpError(409, BASE_VERSION_DELETED)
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
    const { recordingId, attachmentIds, ...input } = parseCreateProject(req.body)
    const levels = parseLevels(req.body)
    const owner = req.user!._id
    const project = new Project({ ...input, owner })
    const usage = await reserveDaily(owner, 'publish')
    const claimed: Types.ObjectId[] = []
    try {
      const { recording, attachments } = await claimFiles({ recordingId, attachmentIds }, owner, project._id, claimed)
      await Contribution.create({
        project: project._id,
        contributor: owner,
        version: 1,
        parentVersion: null,
        approved: false,
        skillsAdded: [],
        needs: input.needs,
        ...(input.needNotes ? { needNotes: input.needNotes } : {}),
        note: ORIGINAL_TRACK_NOTE,
        ...levels,
        recording,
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
    if (matched) {
      // Point each card at the published versions that need the viewer.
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
        { project: 1, version: 1, recording: 1, postProcessing: 1, effects: 1, ai: 1 },
      ).sort({ version: 1 }).lean()
      : []
    const lossless = await losslessRecordings(candidates.map((v) => v.recording))
    const versionsOf = new Map<string, typeof candidates>()
    for (const v of candidates) {
      const key = String(v.project)
      if (!versionsOf.has(key)) versionsOf.set(key, [])
      versionsOf.get(key)!.push(v)
    }
    for (const dto of dtos) {
      dto.exquisiteVersions = (versionsOf.get(dto.id) ?? [])
        .filter((v) => v.version <= dto.currentVersion && isExquisite({ ...v, losslessAudio: lossless.has(String(v.recording)) }, dto))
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
  // every version anyone added and all their files. Closing it first makes a
  // send still in flight roll itself back. A failure part way leaves it
  // closed; deleting again finishes.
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
    const versions = await Contribution.find(
      { project: id, version: { $lte: closed.currentVersion } },
      { recording: 1, attachments: 1 },
    ).lean()
    const files = versions.flatMap(versionFiles)
    await releaseForRemoval(files)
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
    const [lossless, attachmentsOf] = await Promise.all([
      losslessRecordings(versions.map((version) => version.recording)),
      attachmentsByVersion(versions),
    ])
    respond<ContributionDto[]>(res, 200, 'OK', versions.map((version) => ({
      ...toContributionDto(version, names.get(String(version.contributor)), needs.get(version.version)),
      losslessAudio: lossless.has(String(version.recording)),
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
    // A contribution can branch from any published version of this project.
    // Omitted baseVersion preserves the existing default (latest numbered mix).
    const parentVersion = input.baseVersion ?? project.currentVersion
    await checkBase(id, parentVersion, project.currentVersion)

    // The new version starts from its parent's needs minus what its added
    // parts fill, unless the contributor said what it needs. No other
    // version changes, beyond storing the needs older versions derive.
    const parentNeeds = (await materializeVersionNeeds(id)).get(parentVersion)!
    const skillsAdded = input.skillsAdded ?? []
    if (!input.recordingId && !mayOmitMix(skillsAdded, await attachmentKinds(input.attachmentIds, contributor))) {
      throw new HttpError(400, MIX_REQUIRED)
    }
    const needList = input.needs ?? remainingNeeds(parentNeeds.needs, skillsAdded)
    const needs: VersionNeeds = {
      needs: needList,
      needNotes: parseSkillNotes(field(req.body, 'needNotes'), needList, 'needNotes') ?? keptNotes(parentNeeds.needNotes, needList),
    }

    // The unique project/version index prevents simultaneous submissions from
    // creating duplicate versions. The conditional update also checks that
    // the project is still open and still at the version we read.
    const contribution = new Contribution({
      project: id,
      contributor,
      version: project.currentVersion + 1,
      parentVersion,
      approved: false,
      skillsAdded,
      needs: needs.needs,
      ...notesField(needs),
      ...levels,
      ...(input.note ? { note: input.note } : {}),
    })
    const usage = await reserveDaily(contributor, 'publish')
    const claimed: Types.ObjectId[] = []
    let saved = false
    try {
      const { recording, attachments } = await claimFiles(input, contributor, id, claimed)
      contribution.recording = recording
      if (attachments.length) contribution.attachments = attachments
      try {
        await contribution.save()
      } catch (err) {
        if (isRecord(err) && err.code === 11000) throw new HttpError(409, SENT_AT_SAME_MOMENT)
        throw err
      }
      saved = true
      // Checked again now that this version is saved: a delete of the base
      // that started meanwhile either sees this version or is seen here.
      await checkBase(id, parentVersion, project.currentVersion)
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
      throw err
    }
    await refreshNeedsSummary(id)
    const attachmentsOf = await attachmentsByVersion([contribution])
    respond<ContributionDto>(res, 201, 'Contribution created', {
      ...toContributionDto(contribution, req.user!.displayName, needs),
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

  // A version's author can take it back, with its files, while nothing is
  // built on it. The version is marked before the check for later versions,
  // and a send re-checks its base after saving, so whichever runs second
  // sees the other. Works on closed projects and approved versions too.
  router.delete('/projects/:id/contributions/:version', async (req, res) => {
    const id = projectId(req.params.id)
    const version = versionNumber(req.params.version)
    const project = await Project.findById(id, { currentVersion: 1 }).lean()
    if (!project) throw new HttpError(404, 'Project not found')
    const target = version <= project.currentVersion
      ? await Contribution.findOne({ project: id, version }, { contributor: 1, recording: 1, attachments: 1 }).lean()
      : null
    if (!target) throw new HttpError(404, 'Version not found')
    if (version === 1) throw new HttpError(409, 'The original version can’t be deleted')
    if (!target.contributor.equals(req.user!._id)) throw new HttpError(403, 'Only the author of this version can delete it')

    // Store the needs older versions derive before the summary changes.
    await materializeVersionNeeds(id)
    const unmark = () => Contribution.updateOne({ _id: target._id }, { $unset: { removing: 1 } })
    await Contribution.updateOne({ _id: target._id }, { $set: { removing: true } })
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

    // Files first; from here a failure leaves the mark, and deleting again finishes the job.
    const files = versionFiles(target)
    await releaseForRemoval(files)
    await Contribution.deleteOne({ _id: target._id })
    await refreshNeedsSummary(id)
    await removeReleased(storage, files)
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
