// /api/recordings: presign an upload, confirm it against S3, list the
// caller's ready recordings and the space their saved ones use, keep a
// leftover, issue playback URLs, and let owners delete their own. Every route
// needs a session.
import { randomUUID } from 'node:crypto'
import type {
  CreateUploadRequest,
  CreateUploadResponse,
  PlaybackUrlResponse,
  RecordingDto,
  RecordingKind,
  RecordingSpaceDto,
  RecordingUse,
} from '@exquisite-chorus/shared'
import { sniffFile, SNIFF_BYTES } from '@exquisite-chorus/shared/fileSniff'
import { isOutline } from '@exquisite-chorus/shared/outline'
import {
  ATTACHMENT_CONTENT_TYPES,
  RECORDING_KINDS,
  SAVED_RECORDINGS_LIMIT_BYTES,
  UPLOAD_LIMITS,
} from '@exquisite-chorus/shared/recordings'
import { Router, type Response } from 'express'
import { Types } from 'mongoose'
import { requireAuth } from '../auth/guards.js'
import { field, flag, HttpError, respond } from '../http.js'
import { reserveDaily } from '../limits/dailyLimit.js'
import { Contribution } from '../models/contribution.model.js'
import { Project } from '../models/project.model.js'
import { isChangedObject, isMissingObject, type ObjectInfo, type Storage } from '../storage/s3.js'
import { AUDIO_KIND, Recording, toRecordingDto, type RecordingDocument, type RecordingFields } from './recording.model.js'
import { removeRecording } from './removal.js'
import { assertRoom, noRoomMessage, savedBytes } from './space.js'
import { sweepIn, sweepRecordings, SWEEP_UNCONFIRMED_MS, SWEEP_UNUSED_MS } from './sweep.js'

export const STORAGE_NOT_CONFIGURED = 'Audio storage is not configured'
export const CONTENT_TYPE_MAX = 100
export const DURATION_MAX_MS = 30 * 60 * 1000
export const LIST_LIMIT = 100
export const USED_IN_PROJECT = 'Used in a project'
/** Longer names are cut to this many characters, not rejected. */
export const NAME_MAX = 200

function isAudioType(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('audio/') && value.length <= CONTENT_TYPE_MAX
}

function isValidSize(value: unknown, kind: RecordingKind): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= UPLOAD_LIMITS[kind].bytes
}

/** Audio keeps the browser's audio/ type; MIDI and text always get the server's. */
function isAcceptableType(value: unknown, kind: RecordingKind): boolean {
  return kind === 'audio' ? isAudioType(value) : value === ATTACHMENT_CONTENT_TYPES[kind]
}

/** Why confirm refused a file, naming what it had to be. */
const REJECTED: Record<RecordingKind, string> = {
  audio: `Upload must be an audio file from 1 byte to ${UPLOAD_LIMITS.audio.label}`,
  midi: `Upload must be a MIDI file from 1 byte to ${UPLOAD_LIMITS.midi.label}`,
  text: `Upload must be plain UTF-8 text from 1 byte to ${UPLOAD_LIMITS.text.label}`,
}

function parseKind(body: unknown): RecordingKind {
  const kind = field(body, 'kind')
  if (kind === undefined) return 'audio'
  if (!RECORDING_KINDS.includes(kind as RecordingKind)) {
    throw new HttpError(400, `kind must be one of ${RECORDING_KINDS.join(', ')}`)
  }
  return kind as RecordingKind
}

function parseCreateUpload(body: unknown): CreateUploadRequest & { kind: RecordingKind } {
  const kind = parseKind(body)
  const size = field(body, 'size')
  let contentType = field(body, 'contentType')
  if (kind !== 'audio') contentType = ATTACHMENT_CONTENT_TYPES[kind]
  else if (!isAudioType(contentType)) {
    throw new HttpError(400, `contentType must be an audio/ type of at most ${CONTENT_TYPE_MAX} characters`)
  }
  if (!isValidSize(size, kind)) {
    throw new HttpError(400, `size must be a whole number of bytes from 1 to ${UPLOAD_LIMITS[kind].bytes}`)
  }
  const name = optionalName(body)
  const save = field(body, 'save')
  if (save !== undefined && typeof save !== 'boolean') throw new HttpError(400, 'save must be true or false')
  if (save && kind !== 'audio') throw new HttpError(400, 'Only audio can be saved; send MIDI and text files with a version')
  return { kind, contentType: contentType as string, size, ...(name === undefined ? {} : { name }), ...(save ? { save } : {}) }
}

/** Trimmed and cut to NAME_MAX; undefined when absent or blank. */
function optionalName(body: unknown): string | undefined {
  const value = field(body, 'name')
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new HttpError(400, 'name must be text')
  const name = value.trim().slice(0, NAME_MAX).trim()
  return name === '' ? undefined : name
}

function parseDurationMs(body: unknown): number | undefined {
  const durationMs = field(body, 'durationMs')
  if (durationMs === undefined) return undefined
  if (!Number.isInteger(durationMs) || (durationMs as number) < 1 || (durationMs as number) > DURATION_MAX_MS) {
    throw new HttpError(400, `durationMs must be a whole number from 1 to ${DURATION_MAX_MS}`)
  }
  return durationMs as number
}

/** The browser's loudness outline; only its shape is checked, since it is cosmetic. */
function parseOutline(body: unknown): string | undefined {
  const outline = field(body, 'outline')
  if (outline === undefined) return undefined
  if (!isOutline(outline)) throw new HttpError(400, 'outline must be 344 base64 characters (256 levels)')
  return outline
}

function parseId(raw: string | string[] | undefined): Types.ObjectId {
  if (typeof raw !== 'string' || !/^[0-9a-f]{24}$/i.test(raw)) {
    throw new HttpError(400, 'Invalid recording id')
  }
  return new Types.ObjectId(raw)
}

function isAcceptableObject(info: ObjectInfo, kind: RecordingKind): boolean {
  return isValidSize(info.size, kind) && isAcceptableType(info.contentType, kind)
}

/**
 * The owner always; anyone else once a published version links it as its mix,
 * a stem, its finished mix or an attachment. A stem kept by later versions is
 * judged by the earliest version that plays it.
 */
async function canPlay(rec: Pick<RecordingFields, 'owner' | 'project'> & { _id: Types.ObjectId }, viewer: Types.ObjectId): Promise<boolean> {
  if (rec.owner.equals(viewer)) return true
  if (!rec.project) return false
  const [project, version] = await Promise.all([
    Project.findById(rec.project, { currentVersion: 1 }).lean(),
    Contribution.findOne(
      {
        project: rec.project,
        $or: [{ recording: rec._id }, { attachments: rec._id }, { 'stems.recording': rec._id }, { 'finishedMix.recording': rec._id }],
      },
      { version: 1 },
    ).sort({ version: 1 }).lean(),
  ])
  return project !== null && version !== null && version.version <= project.currentVersion
}

/**
 * For each recording a version uses, the version that uploaded it: the
 * earliest one that plays it, as canPlay judges it, with its project's title.
 */
async function usesOf(recs: (Pick<RecordingFields, 'project'> & { _id: Types.ObjectId })[]): Promise<Map<string, RecordingUse>> {
  const used = recs.filter((rec) => rec.project)
  const uses = new Map<string, RecordingUse>()
  if (used.length === 0) return uses
  const ids = used.map((rec) => rec._id)
  const projectIds = [...new Map(used.map((rec) => [String(rec.project), rec.project!])).values()]
  const [versions, projects] = await Promise.all([
    Contribution.find(
      {
        project: { $in: projectIds },
        $or: [{ recording: { $in: ids } }, { 'stems.recording': { $in: ids } }, { 'finishedMix.recording': { $in: ids } }],
      },
      { project: 1, version: 1, recording: 1, 'stems.recording': 1, 'finishedMix.recording': 1 },
    ).sort({ version: 1 }).lean(),
    Project.find({ _id: { $in: projectIds } }, { title: 1 }).lean(),
  ])
  const titles = new Map(projects.map((project) => [String(project._id), project.title]))
  const wanted = new Set(ids.map(String))
  for (const version of versions) {
    const title = titles.get(String(version.project))
    if (title === undefined) continue
    const plays = [version.recording, ...(version.stems ?? []).map((stem) => stem.recording), version.finishedMix?.recording]
    for (const file of plays) {
      const key = file && String(file)
      if (key && wanted.has(key) && !uses.has(key)) {
        uses.set(key, { projectId: String(version.project), projectTitle: title, version: version.version })
      }
    }
  }
  return uses
}

function sendRecording(res: Response, rec: RecordingDocument): void {
  respond<RecordingDto>(res, 200, 'OK', toRecordingDto(rec, { viewerId: String(rec.owner) }))
}

/** Removing a pending object is best effort: the bucket's lifecycle rule expires `pending/`. */
async function deleteQuietly(storage: Storage, key: string): Promise<void> {
  try {
    await storage.deleteObject(key)
  } catch (err) {
    console.error(`Could not delete ${key}; the pending/ lifecycle rule will expire it.`, err)
  }
}

export function recordingsRouter(storage: Storage | null): Router {
  const router = Router()
  // Signed-out requests get 401 before the 503, and only under /recordings.
  if (!storage) {
    router.use('/recordings', requireAuth, () => {
      throw new HttpError(503, STORAGE_NOT_CONFIGURED)
    })
    return router
  }
  router.use('/recordings', requireAuth)

  router.post('/recordings', async (req, res) => {
    const input = parseCreateUpload(req.body)
    const owner = req.user!._id
    // Before the daily reservation, so a refused save uses none of the day's uploads.
    if (input.save) await assertRoom(owner, input.size)
    await reserveDaily(owner, 'upload')
    const pendingKey = `pending/${String(owner)}/${randomUUID()}`
    const rec = await Recording.create({
      owner,
      kind: input.kind,
      status: 'pending',
      pendingKey,
      contentType: input.contentType,
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.save ? { saved: true } : {}),
      sweepAt: sweepIn(SWEEP_UNCONFIRMED_MS),
    })
    const { url, fields } = await storage.presignUpload({
      key: pendingKey,
      contentType: input.contentType,
      maxBytes: UPLOAD_LIMITS[input.kind].bytes,
    })
    respond<CreateUploadResponse>(res, 201, 'Upload URL created', { recordingId: rec.id, url, fields })
    // After the response, so the upload never waits on it.
    sweepRecordings(storage).catch((err: unknown) => console.error('The recording sweep failed.', err))
  })

  router.post('/recordings/:id/confirm', async (req, res) => {
    const id = parseId(req.params.id)
    const durationMs = parseDurationMs(req.body)
    const outline = parseOutline(req.body)
    const owner = req.user!._id
    const rec = await Recording.findOne({ _id: id, owner })
    if (!rec) throw new HttpError(404, 'Recording not found')
    if (rec.status === 'ready') return sendRecording(res, rec)
    if (rec.status === 'rejected') throw new HttpError(422, 'This upload was rejected')

    const { pendingKey } = rec
    const kind = rec.kind ?? 'audio'
    const key = `audio/${String(owner)}/${pendingKey.split('/').pop()}`

    // Another confirm may have finished first: answer with its result if so.
    const sendIfReadyElse409 = async (message: string): Promise<void> => {
      const current = await Recording.findOne({ _id: id, owner })
      if (current?.status === 'ready') return sendRecording(res, current)
      throw new HttpError(409, message)
    }

    // The pending object can be missing because it was never uploaded, or
    // because a concurrent confirm already promoted and deleted it.
    const onMissing = async (err: unknown): Promise<void> => {
      if (!isMissingObject(err)) throw err
      return sendIfReadyElse409('The upload has not reached storage yet')
    }

    let info: ObjectInfo
    try {
      info = await storage.headObject(pendingKey)
    } catch (err) {
      return onMissing(err)
    }

    const reject = async (message = REJECTED[kind]): Promise<never> => {
      await Recording.updateOne({ _id: id, owner, status: 'pending' }, { status: 'rejected' })
      await deleteQuietly(storage, pendingKey)
      throw new HttpError(422, message)
    }
    if (!isAcceptableObject(info, kind)) return reject()
    // A save checks the limit again with the stored size, since other saves
    // may have filled it since presign; before promote, so a refusal copies nothing.
    if (rec.saved) {
      const used = await savedBytes(owner)
      if (used + info.size > SAVED_RECORDINGS_LIMIT_BYTES) return reject(noRoomMessage(used))
    }

    // The upload form stays usable for a short while, so the object could be
    // posted again mid-confirm. Every read below insists on the version
    // checked above; a replaced object is rejected rather than published unchecked.
    const onMissingOrChanged = (err: unknown): Promise<void> => (isChangedObject(err) ? reject() : onMissing(err))

    // The declared type says little; the first bytes must show the recording's kind.
    let head: Uint8Array
    try {
      head = await storage.readHead(pendingKey, SNIFF_BYTES, info.etag)
    } catch (err) {
      return onMissingOrChanged(err)
    }
    const sniffed = sniffFile(head)
    if (sniffed?.kind !== kind) return reject()

    try {
      await storage.promote(pendingKey, key, info.etag)
    } catch (err) {
      return onMissingOrChanged(err)
    }

    // Conditional on still pending, so a concurrent confirm cannot write twice.
    const ready = await Recording.findOneAndUpdate(
      { _id: id, owner, status: 'pending' },
      {
        status: 'ready',
        key,
        size: info.size,
        contentType: info.contentType,
        format: sniffed.format,
        sweepAt: sweepIn(SWEEP_UNUSED_MS),
        ...(durationMs === undefined || kind !== 'audio' ? {} : { durationMs }),
        ...(outline === undefined || kind !== 'audio' ? {} : { outline }),
      },
      { returnDocument: 'after' },
    )
    if (!ready) return sendIfReadyElse409('The recording changed during confirmation; try again')

    await deleteQuietly(storage, pendingKey)
    sendRecording(res, ready)
  })

  // Always the caller's own audio: MIDI and text files only ever appear on
  // the version they were sent with. `mine` is still validated so older
  // clients keep working, but it no longer changes the result. Every saved
  // recording no version uses is listed, however old, so someone at the
  // limit can always find one to delete; the rest stop at LIST_LIMIT.
  router.get('/recordings', async (req, res) => {
    flag(req.query.mine, 'mine')
    const owner = req.user!._id
    const ready = { status: 'ready', owner, kind: AUDIO_KIND } as const
    const savedFree = { saved: true, project: { $exists: false } }
    const [counted, others] = await Promise.all([
      Recording.find({ ...ready, ...savedFree }).lean(),
      Recording.find({ ...ready, $nor: [savedFree] }).sort({ createdAt: -1, _id: -1 }).limit(LIST_LIMIT).lean(),
    ])
    const recs = [...counted, ...others].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || String(b._id).localeCompare(String(a._id)))
    const uses = await usesOf(recs)
    const { displayName } = req.user!
    const data = recs.map((rec) => {
      const dto = toRecordingDto(rec, { ownerDisplayName: displayName, viewerId: String(owner) })
      const usedIn = uses.get(String(rec._id))
      return usedIn ? { ...dto, usedIn } : dto
    })
    respond<RecordingDto[]>(res, 200, 'OK', data)
  })

  router.get('/recordings/space', async (req, res) => {
    respond<RecordingSpaceDto>(res, 200, 'OK', { usedBytes: await savedBytes(req.user!._id), limitBytes: SAVED_RECORDINGS_LIMIT_BYTES })
  })

  // Saves a leftover the caller's failed send let go, so the sweep keeps it.
  // Only their own ready audio that no version uses, and only if it fits.
  router.post('/recordings/:id/keep', async (req, res) => {
    const id = parseId(req.params.id)
    const owner = req.user!._id
    const rec = await Recording.findOne({ _id: id, owner, status: 'ready', kind: AUDIO_KIND })
    if (!rec) throw new HttpError(404, 'Recording not found')
    if (rec.project) throw new HttpError(409, USED_IN_PROJECT)
    if (rec.saved) return sendRecording(res, rec)
    await assertRoom(owner, rec.size ?? 0)
    // Conditional, so a send claiming it or a delete marking it in between wins.
    const kept = await Recording.findOneAndUpdate(
      { _id: id, owner, status: 'ready', project: { $exists: false } },
      { $set: { saved: true } },
      { returnDocument: 'after' },
    )
    if (kept) return sendRecording(res, kept)
    const current = await Recording.findById(id, { project: 1 }).lean()
    if (current?.project) throw new HttpError(409, USED_IN_PROJECT)
    throw new HttpError(404, 'Recording not found')
  })

  // Only the owner, and only while no project version uses it. A failed
  // delete leaves it hidden, and repeating the request finishes the job.
  router.delete('/recordings/:id', async (req, res) => {
    const id = parseId(req.params.id)
    const owner = req.user!._id
    const rec = await Recording.findOne({ _id: id, owner, status: { $in: ['ready', 'deleting'] } })
    if (!rec) throw new HttpError(404, 'Recording not found')
    if (rec.project) throw new HttpError(409, USED_IN_PROJECT)

    const outcome = await removeRecording(storage, rec)
    if (outcome === 'in-use') throw new HttpError(409, USED_IN_PROJECT)
    if (outcome === 'gone') throw new HttpError(404, 'Recording not found')
    res.status(204).end()
  })

  router.get('/recordings/:id/playback-url', async (req, res) => {
    const id = parseId(req.params.id)
    const rec = await Recording.findOne({ _id: id, status: 'ready' }, { key: 1, owner: 1, project: 1 }).lean()
    if (!rec?.key || !(await canPlay(rec, req.user!._id))) throw new HttpError(404, 'Recording not found')
    respond<PlaybackUrlResponse>(res, 200, 'OK', await storage.presignPlayback(rec.key))
  })

  return router
}
