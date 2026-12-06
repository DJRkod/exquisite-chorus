// /api/recordings: presign an upload, confirm it against S3, list the
// caller's ready recordings, issue playback URLs, and let owners delete their
// own. Every route needs a session.
import { randomUUID } from 'node:crypto'
import type {
  CreateUploadRequest,
  CreateUploadResponse,
  PlaybackUrlResponse,
  RecordingDto,
} from '@exquisite-chorus/shared'
import { sniffFile, SNIFF_BYTES } from '@exquisite-chorus/shared/fileSniff'
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '@exquisite-chorus/shared/recordings'
import { Router, type Response } from 'express'
import { Types } from 'mongoose'
import { requireAuth } from '../auth/guards.js'
import { field, flag, HttpError, respond } from '../http.js'
import { reserveDaily } from '../limits/dailyLimit.js'
import { Contribution } from '../models/contribution.model.js'
import { Project } from '../models/project.model.js'
import { isMissingObject, type ObjectInfo, type Storage } from '../storage/s3.js'
import { Recording, toRecordingDto, type RecordingDocument, type RecordingFields } from './recording.model.js'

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

function isValidSize(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_UPLOAD_BYTES
}

function parseCreateUpload(body: unknown): CreateUploadRequest {
  const contentType = field(body, 'contentType')
  const size = field(body, 'size')
  if (!isAudioType(contentType)) {
    throw new HttpError(400, `contentType must be an audio/ type of at most ${CONTENT_TYPE_MAX} characters`)
  }
  if (!isValidSize(size)) {
    throw new HttpError(400, `size must be a whole number of bytes from 1 to ${MAX_UPLOAD_BYTES}`)
  }
  const name = optionalName(body)
  return { contentType, size, ...(name === undefined ? {} : { name }) }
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

function parseId(raw: string | string[] | undefined): Types.ObjectId {
  if (typeof raw !== 'string' || !/^[0-9a-f]{24}$/i.test(raw)) {
    throw new HttpError(400, 'Invalid recording id')
  }
  return new Types.ObjectId(raw)
}

function isAcceptableObject(info: ObjectInfo): boolean {
  return isValidSize(info.size) && isAudioType(info.contentType)
}

async function canPlay(rec: Pick<RecordingFields, 'owner' | 'project'> & { _id: Types.ObjectId }, viewer: Types.ObjectId): Promise<boolean> {
  if (rec.owner.equals(viewer)) return true
  if (!rec.project) return false
  const [project, version] = await Promise.all([
    Project.findById(rec.project, { currentVersion: 1 }).lean(),
    Contribution.findOne({ project: rec.project, recording: rec._id }, { version: 1 }).lean(),
  ])
  return project !== null && version !== null && version.version <= project.currentVersion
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
    await reserveDaily(owner, 'upload')
    const pendingKey = `pending/${String(owner)}/${randomUUID()}`
    const rec = await Recording.create({
      owner,
      status: 'pending',
      pendingKey,
      contentType: input.contentType,
      ...(input.name === undefined ? {} : { name: input.name }),
    })
    const { url, fields } = await storage.presignUpload({ key: pendingKey, contentType: input.contentType })
    respond<CreateUploadResponse>(res, 201, 'Upload URL created', { recordingId: rec.id, url, fields })
  })

  router.post('/recordings/:id/confirm', async (req, res) => {
    const id = parseId(req.params.id)
    const durationMs = parseDurationMs(req.body)
    const owner = req.user!._id
    const rec = await Recording.findOne({ _id: id, owner })
    if (!rec) throw new HttpError(404, 'Recording not found')
    if (rec.status === 'ready') return sendRecording(res, rec)
    if (rec.status === 'rejected') throw new HttpError(422, 'This upload was rejected')

    const { pendingKey } = rec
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

    const reject = async (): Promise<never> => {
      await Recording.updateOne({ _id: id, owner, status: 'pending' }, { status: 'rejected' })
      await deleteQuietly(storage, pendingKey)
      throw new HttpError(422, `Upload must be an audio file from 1 byte to ${MAX_UPLOAD_MB} MB`)
    }
    if (!isAcceptableObject(info)) return reject()

    // The declared type can be anything audio/; the first bytes must be audio too.
    let head: Uint8Array
    try {
      head = await storage.readHead(pendingKey, SNIFF_BYTES)
    } catch (err) {
      return onMissing(err)
    }
    const sniffed = sniffFile(head)
    if (sniffed?.kind !== 'audio') return reject()

    try {
      await storage.promote(pendingKey, key)
    } catch (err) {
      return onMissing(err)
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
        ...(durationMs === undefined ? {} : { durationMs }),
      },
      { returnDocument: 'after' },
    )
    if (!ready) return sendIfReadyElse409('The recording changed during confirmation; try again')

    await deleteQuietly(storage, pendingKey)
    sendRecording(res, ready)
  })

  // Always the caller's own recordings. `mine` is still validated so older
  // clients keep working, but it no longer changes the result.
  router.get('/recordings', async (req, res) => {
    flag(req.query.mine, 'mine')
    const recs = await Recording.find({ status: 'ready', owner: req.user!._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(LIST_LIMIT)
      .lean()
    const { displayName, _id } = req.user!
    const data = recs.map((rec) => toRecordingDto(rec, { ownerDisplayName: displayName, viewerId: String(_id) }))
    respond<RecordingDto[]>(res, 200, 'OK', data)
  })

  // Only the owner, and only while no project version uses it. Marking it
  // `deleting` first hides it and stops the projects API claiming it (that
  // claim needs `ready`). A failure after that leaves it `deleting`, and
  // repeating the request finishes the job.
  router.delete('/recordings/:id', async (req, res) => {
    const id = parseId(req.params.id)
    const owner = req.user!._id
    const rec = await Recording.findOne({ _id: id, owner, status: { $in: ['ready', 'deleting'] } })
    if (!rec) throw new HttpError(404, 'Recording not found')
    if (rec.project) throw new HttpError(409, USED_IN_PROJECT)

    if (rec.status === 'ready') {
      const marked = await Recording.updateOne(
        { _id: id, owner, status: 'ready', project: { $exists: false } },
        { status: 'deleting' },
      )
      if (marked.modifiedCount === 0) {
        // A project claimed it, or a concurrent delete marked it, in between.
        const current = await Recording.findOne({ _id: id, owner }).lean()
        if (current?.project) throw new HttpError(409, USED_IN_PROJECT)
        if (current?.status !== 'deleting') throw new HttpError(404, 'Recording not found')
      }
    }

    if (rec.key) {
      try {
        await storage.deleteObject(rec.key)
      } catch (err) {
        console.error(`Could not delete ${rec.key}; recording ${String(id)} stays "deleting" until a retry.`, err)
        throw err
      }
    }
    await Recording.deleteOne({ _id: id, owner, status: 'deleting' })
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
