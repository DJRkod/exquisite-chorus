// Upload flow (KTD7, KTD8): check the file, presign, POST the multipart form
// straight to S3 with progress, then confirm with the measured duration.
// Each step can be resumed: a failed confirm retries confirm alone.
import type { CreateUploadResponse, RecordingDto } from '@exquisite-chorus/shared'
import { sniffFile, SNIFF_BYTES } from '@exquisite-chorus/shared/fileSniff'
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '@exquisite-chorus/shared/recordings'
import { ApiError, confirmUpload, createUpload, getPublishAllowance } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { audioContextClass } from './playback.ts'
import { toDurationMs, type Take } from './recorder.ts'

export const NOT_AUDIO = 'That isn’t an audio file. Pick an audio file instead.'
export const TOO_LARGE = `That file is over ${MAX_UPLOAD_MB} MB. Pick a smaller one.`
export const TAKE_TOO_LARGE = `That recording is over ${MAX_UPLOAD_MB} MB, too large to save. Record a shorter take.`
export const EMPTY_FILE = 'That file is empty. Pick another one.'
export const UNREADABLE = 'That file couldn’t be read. Pick it again.'
export const UPLOAD_FAILED = 'The upload failed. Check your connection and retry.'
export const SESSION_EXPIRED = 'Your session expired — sign in again to finish saving'
const METADATA_TIMEOUT_MS = 4_000
/** S3 upload timeout: 120 s plus 30 s per MB, so a stalled upload fails instead of hanging. */
const UPLOAD_BASE_TIMEOUT_MS = 120_000
const UPLOAD_TIMEOUT_MS_PER_MB = 30_000

function uploadTimeoutMs(bytes: number): number {
  return UPLOAD_BASE_TIMEOUT_MS + Math.ceil((bytes / (1024 * 1024)) * UPLOAD_TIMEOUT_MS_PER_MB)
}

/**
 * A message to show, or null when the file may be uploaded. The contents are
 * checked too, so a text file renamed `.wav` is refused; the server checks
 * the stored file the same way.
 */
export async function checkAudioFile(file: Blob): Promise<string | null> {
  if (!file.type.startsWith('audio/')) return NOT_AUDIO
  if (file.size > MAX_UPLOAD_BYTES) return TOO_LARGE
  if (file.size < 1) return EMPTY_FILE
  let head: Uint8Array
  try {
    head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer())
  } catch {
    // For example a file moved or deleted after it was picked.
    return UNREADABLE
  }
  if (sniffFile(head)?.kind !== 'audio') return NOT_AUDIO
  return null
}

export interface MeasureDeps {
  createAudio?: () => HTMLAudioElement
  createObjectURL?: (blob: Blob) => string
  revokeObjectURL?: (url: string) => void
  /** Decodes the bytes and returns seconds. */
  decode?: (data: ArrayBuffer) => Promise<number>
  timeoutMs?: number
}

function metadataSeconds(blob: Blob, deps: Required<Omit<MeasureDeps, 'decode'>>): Promise<number> {
  const url = deps.createObjectURL(blob)
  const audio = deps.createAudio()
  return new Promise<number>((resolve) => {
    const done = (seconds: number) => {
      clearTimeout(timer)
      audio.removeEventListener('loadedmetadata', onLoaded)
      audio.removeEventListener('error', onError)
      audio.removeAttribute?.('src')
      deps.revokeObjectURL(url)
      resolve(seconds)
    }
    const onLoaded = () => done(audio.duration)
    const onError = () => done(NaN)
    const timer = setTimeout(() => done(NaN), deps.timeoutMs)
    audio.addEventListener('loadedmetadata', onLoaded)
    audio.addEventListener('error', onError)
    audio.preload = 'metadata'
    audio.src = url
    audio.load()
  })
}

async function decodeSeconds(data: ArrayBuffer): Promise<number> {
  const Context = audioContextClass()
  if (!Context) throw new Error('Web Audio is unavailable')
  const ctx = new Context()
  try {
    return (await ctx.decodeAudioData(data)).duration
  } finally {
    void ctx.close?.()
  }
}

/**
 * Duration of a picked file in whole ms: metadata first, a full decode only
 * when metadata has no finite duration (MediaRecorder WebM reports Infinity),
 * and undefined when neither works. The server treats duration as optional.
 */
export async function measureDuration(blob: Blob, deps: MeasureDeps = {}): Promise<number | undefined> {
  const seconds = await metadataSeconds(blob, {
    createAudio: deps.createAudio ?? (() => new Audio()),
    createObjectURL: deps.createObjectURL ?? ((b) => URL.createObjectURL(b)),
    revokeObjectURL: deps.revokeObjectURL ?? ((u) => URL.revokeObjectURL(u)),
    timeoutMs: deps.timeoutMs ?? METADATA_TIMEOUT_MS,
  })
  if (Number.isFinite(seconds) && seconds > 0) return toDurationMs(seconds * 1000)
  try {
    const decoded = await (deps.decode ?? decodeSeconds)(await blob.arrayBuffer())
    return toDurationMs(decoded * 1000)
  } catch {
    return undefined
  }
}

export class S3UploadError extends Error {
  /** S3's HTTP status, or 0 when the request never completed. */
  readonly status: number

  constructor(status: number) {
    super(UPLOAD_FAILED)
    this.status = status
    this.name = 'S3UploadError'
  }
}

export interface PostDeps {
  /** Percent of bytes sent, 0–100. */
  onProgress?: (percent: number) => void
  XHR?: typeof XMLHttpRequest
}

/** POSTs the presigned form to S3: every policy field first, the file last. */
export function postToS3(
  target: Pick<CreateUploadResponse, 'url' | 'fields'>,
  blob: Blob,
  { onProgress, XHR = XMLHttpRequest }: PostDeps = {},
): Promise<void> {
  const form = new FormData()
  for (const [name, value] of Object.entries(target.fields)) form.append(name, value)
  form.append('file', blob, blob instanceof File ? blob.name : 'recording')

  return new Promise<void>((resolve, reject) => {
    const xhr = new XHR()
    xhr.open('POST', target.url)
    xhr.timeout = uploadTimeoutMs(blob.size)
    let lastPercent: number | undefined
    xhr.upload.addEventListener('progress', (event) => {
      if (!event.lengthComputable || event.total <= 0) return
      const percent = Math.round((event.loaded / event.total) * 100)
      if (percent === lastPercent) return
      lastPercent = percent
      onProgress?.(percent)
    })
    // S3 answers 204 No Content on success.
    xhr.addEventListener('load', () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new S3UploadError(xhr.status)),
    )
    const fail = () => reject(new S3UploadError(0))
    xhr.addEventListener('error', fail)
    xhr.addEventListener('timeout', fail)
    xhr.addEventListener('abort', fail)
    xhr.send(form)
  })
}

/**
 * The server's daily-limit message when no new project or version can be
 * published today, else null. Asked before a long upload, so the wait is
 * known straight away. A failed check answers null: publishing still enforces it.
 */
export async function publishLimitMessage(): Promise<string | null> {
  try {
    const allowance = await getPublishAllowance()
    return allowance.remaining > 0 ? null : allowance.message
  } catch {
    return null
  }
}

/** Where saveTake starts: from scratch, or at confirm for an uploaded take. */
export type SaveFrom = { step: 'upload' } | { step: 'confirm'; recordingId: string }

export class SaveError extends Error {
  /** Where a retry should start: confirm once the bytes are in S3, otherwise upload. */
  readonly resume: SaveFrom
  readonly sessionExpired: boolean

  constructor(message: string, resume: SaveFrom, sessionExpired = false) {
    super(message)
    this.resume = resume
    this.sessionExpired = sessionExpired
    this.name = 'SaveError'
  }
}

const isUnauthorized = (err: unknown) => err instanceof ApiError && err.status === 401

export interface SaveDeps extends PostDeps {
  /** Called once the bytes are in S3 and confirm starts. */
  onFinalizing?: (recordingId: string) => void
}

/**
 * Runs the upload from `from` to the end. Rejects with a SaveError naming the step to resume.
 * A picked file's name goes with the presign request; a recorded take has none.
 */
export async function saveTake(take: Take & { name?: string }, from: SaveFrom, deps: SaveDeps = {}): Promise<RecordingDto> {
  let recordingId: string
  if (from.step === 'confirm') {
    recordingId = from.recordingId
  } else {
    try {
      const target = await createUpload({
        contentType: take.contentType,
        size: take.blob.size,
        ...(take.name ? { name: take.name } : {}),
      })
      recordingId = target.recordingId
      deps.onProgress?.(0)
      await postToS3(target, take.blob, deps)
    } catch (err) {
      if (isUnauthorized(err)) throw new SaveError(SESSION_EXPIRED, { step: 'upload' }, true)
      throw new SaveError(errorMessage(err, UPLOAD_FAILED), { step: 'upload' })
    }
  }

  deps.onFinalizing?.(recordingId)
  try {
    // JSON.stringify drops an undefined durationMs, so the body is {} without one.
    return await confirmUpload(recordingId, { durationMs: take.durationMs })
  } catch (err) {
    const confirm: SaveFrom = { step: 'confirm', recordingId }
    if (isUnauthorized(err)) throw new SaveError(SESSION_EXPIRED, confirm, true)
    // A rejected upload cannot be confirmed again, and one left unconfirmed
    // too long has been cleaned up (404); start over with a new one.
    if (err instanceof ApiError && (err.status === 422 || err.status === 404)) {
      throw new SaveError(err.message, { step: 'upload' })
    }
    throw new SaveError(errorMessage(err, 'Saving failed. Retry to finish.'), confirm)
  }
}
