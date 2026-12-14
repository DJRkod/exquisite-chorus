// Upload flow (KTD7, KTD8): check the file, presign, POST the multipart form
// straight to S3 with progress, then confirm with the measured duration and
// loudness outline.
// Each step can be resumed: a failed confirm retries confirm alone. Stems,
// a finished mix and MIDI or text files all go through one loop that uploads
// a version's files in order and resumes at the first one not yet confirmed.
// A saved recording picked in place of a file is already uploaded: the loop
// passes its id through.
import type { AttachmentKind, CreateUploadResponse, RecordingDto, Skill } from '@exquisite-chorus/shared'
import { sniffFile, SNIFF_BYTES } from '@exquisite-chorus/shared/fileSniff'
import { encodeOutline, outlineFromChannels } from '@exquisite-chorus/shared/outline'
import { ATTACHMENT_CONTENT_TYPES, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, UPLOAD_LIMITS } from '@exquisite-chorus/shared/recordings'
import { ApiError, confirmUpload, createUpload, getPublishAllowance } from '../api/client.ts'
import { errorMessage } from '../auth/errorMessage.ts'
import { audioContextClass } from './playback.ts'
import { toDurationMs, type Take } from './recorder.ts'
import { uploadType } from './uploadType.ts'

export const NOT_AUDIO = 'That isn’t an audio file. Pick an audio file instead.'
export const TOO_LARGE = `That file is over ${MAX_UPLOAD_MB} MB. Pick a smaller one.`
export const TAKE_TOO_LARGE = `That recording is over ${MAX_UPLOAD_MB} MB, too large to save. Record a shorter take.`
export const EMPTY_FILE = 'That file is empty. Pick another one.'
export const UNREADABLE = 'That file couldn’t be read. Pick it again.'
export const UPLOAD_FAILED = 'The upload failed. Check your connection and retry.'
export const SESSION_EXPIRED = 'Your session expired — sign in again to finish saving'
export const MIDI_NOT_AUDIO = 'That’s a MIDI file. Add it under MIDI and text files instead.'
export const TEXT_NOT_AUDIO = 'That’s a text file. Add it under MIDI and text files instead.'
export const NOT_MIDI = 'That isn’t a MIDI file.'
export const NOT_TEXT = `Text files must be plain UTF-8 text up to ${UPLOAD_LIMITS.text.label}.`
export const MIDI_TOO_LARGE = `That MIDI file is over ${UPLOAD_LIMITS.midi.label}.`
export const NOT_ATTACHMENT = 'Pick a MIDI (.mid) or text (.txt) file.'
const METADATA_TIMEOUT_MS = 4_000
/** How long one file's outline may take to read and decode before the pick goes on without it. */
const DECODE_TIMEOUT_MS = 30_000
/** S3 upload timeout: 120 s plus 30 s per MB, so a stalled upload fails instead of hanging. */
const UPLOAD_BASE_TIMEOUT_MS = 120_000
const UPLOAD_TIMEOUT_MS_PER_MB = 30_000

function uploadTimeoutMs(bytes: number): number {
  return UPLOAD_BASE_TIMEOUT_MS + Math.ceil((bytes / (1024 * 1024)) * UPLOAD_TIMEOUT_MS_PER_MB)
}

/** The first bytes to sniff, or null when the file can't be read. */
async function readHead(file: Blob): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer())
  } catch {
    // For example a file moved or deleted after it was picked.
    return null
  }
}

/**
 * A message to show, or null when the file may be uploaded. The contents are
 * checked too, so a text file renamed `.wav` is refused; the server checks
 * the stored file the same way. A MIDI or text file is pointed to the MIDI
 * and text picker.
 */
export async function checkAudioFile(file: Blob): Promise<string | null> {
  const audioType = file.type.startsWith('audio/')
  // Other types are refused unread, except text and untyped files, which may be lyrics or MIDI.
  if (!audioType && file.type !== '' && !file.type.startsWith('text/')) return NOT_AUDIO
  if (file.size > MAX_UPLOAD_BYTES) return audioType ? TOO_LARGE : NOT_AUDIO
  if (file.size < 1) return EMPTY_FILE
  const head = await readHead(file)
  if (!head) return UNREADABLE
  const kind = sniffFile(head)?.kind
  if (kind === 'midi') return MIDI_NOT_AUDIO
  if (kind === 'text') return TEXT_NOT_AUDIO
  return audioType && kind === 'audio' ? null : NOT_AUDIO
}

/** A MIDI or text file picked to attach to a version beside its mix. */
export interface PickedAttachment {
  file: File
  kind: AttachmentKind
}

/**
 * An audio file picked as a stem or a finished mix, with the type to upload
 * it as and its length, measured when picked so stems of differing lengths
 * can be pointed out before anything is sent, and its loudness outline when
 * the browser could decode it.
 */
interface PickedAudioBase {
  kind: 'audio'
  contentType: string
  durationMs?: number
  outline?: string
}

export interface PickedUpload extends PickedAudioBase {
  file: File
  saved?: undefined
}

/** One of the musician's saved recordings, picked in place of a file: nothing to upload. */
export interface PickedSaved extends PickedAudioBase {
  saved: { id: string; name: string }
  file?: undefined
}

/** Audio picked as a stem, an edit or a finished mix: a file to upload, or a saved recording. */
export type PickedAudio = PickedUpload | PickedSaved

/** Anything named by a picked file or a saved recording. */
export type PickedNamed = { saved?: { name: string }; file?: { name: string } }

/** The picked audio's file name: the file's, or the saved recording's. */
export function pickedName(picked: PickedNamed): string {
  return picked.saved?.name ?? picked.file?.name ?? ''
}

/** A saved recording as picked audio. */
export function pickSaved(rec: Pick<RecordingDto, 'id' | 'name' | 'contentType' | 'durationMs' | 'outline'>): PickedSaved {
  return {
    saved: { id: rec.id, name: rec.name ?? 'Untitled recording' },
    kind: 'audio',
    contentType: rec.contentType,
    ...(rec.durationMs === null ? {} : { durationMs: rec.durationMs }),
    ...(rec.outline === null ? {} : { outline: rec.outline }),
  }
}

/** A picked stem: audio and what it plays, with an optional name. */
export type PickedStem = PickedAudio & {
  labels: Skill[]
  name?: string
}

/** Any file a version uploads through uploadAttachments. */
export type PickedFile = PickedAttachment | PickedAudio

/**
 * A picked audio file ready to upload, or the message to show when it can't
 * be. Checks it like checkAudioFile, then measures its length and outline and
 * works out its upload type.
 */
export async function pickAudio(file: File, deps: MeasureDeps = {}): Promise<PickedUpload | { error: string }> {
  const problem = await checkAudioFile(file)
  if (problem) return { error: problem }
  const [{ durationMs, outline }, contentType] = await Promise.all([measureAudio(file, deps), uploadType(file)])
  return {
    file,
    kind: 'audio',
    contentType,
    ...(durationMs === undefined ? {} : { durationMs }),
    ...(outline === undefined ? {} : { outline }),
  }
}

/**
 * The file's kind when it may be attached, else a message to show. The
 * contents decide the kind; the name only words the message, so lyrics
 * saved as `.mid` pass as text and an image renamed `.mid` is refused.
 */
export async function checkAttachmentFile(file: File): Promise<{ kind: AttachmentKind } | { error: string }> {
  if (file.size < 1) return { error: EMPTY_FILE }
  const head = await readHead(file)
  if (!head) return { error: UNREADABLE }
  const kind = sniffFile(head)?.kind
  if (kind === 'midi' || kind === 'text') {
    if (file.size <= UPLOAD_LIMITS[kind].bytes) return { kind }
    return { error: kind === 'midi' ? MIDI_TOO_LARGE : NOT_TEXT }
  }
  if (/\.midi?$/i.test(file.name)) return { error: NOT_MIDI }
  if (/\.txt$/i.test(file.name)) return { error: NOT_TEXT }
  return { error: NOT_ATTACHMENT }
}

export interface MeasureDeps {
  createAudio?: () => HTMLAudioElement
  createObjectURL?: (blob: Blob) => string
  revokeObjectURL?: (url: string) => void
  /** Decodes the bytes and returns seconds. */
  decode?: (data: ArrayBuffer) => Promise<number>
  decodeAudio?: (data: ArrayBuffer) => Promise<DecodedAudio>
  /** How long to wait for the file's metadata. */
  timeoutMs?: number
  decodeTimeoutMs?: number
}

type DecodedAudio = Pick<AudioBuffer, 'duration' | 'numberOfChannels' | 'getChannelData'>

type MetadataDeps = Required<Pick<MeasureDeps, 'createAudio' | 'createObjectURL' | 'revokeObjectURL' | 'timeoutMs'>>

function metadataDeps(deps: MeasureDeps): MetadataDeps {
  return {
    createAudio: deps.createAudio ?? (() => new Audio()),
    createObjectURL: deps.createObjectURL ?? ((b) => URL.createObjectURL(b)),
    revokeObjectURL: deps.revokeObjectURL ?? ((u) => URL.revokeObjectURL(u)),
    timeoutMs: deps.timeoutMs ?? METADATA_TIMEOUT_MS,
  }
}

function metadataSeconds(blob: Blob, deps: MetadataDeps): Promise<number> {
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

/** The rate decoded audio is resampled to for the outline; any common rate would do. */
const DECODE_SAMPLE_RATE = 44_100

/**
 * Decodes with an offline context, which opens no audio output, so measuring
 * picked files never competes with the mixer for the speakers. Browsers
 * without one give no outline.
 */
async function decodeOffline(data: ArrayBuffer): Promise<DecodedAudio> {
  if (typeof OfflineAudioContext === 'undefined') throw new Error('Web Audio is unavailable')
  return new OfflineAudioContext(1, 1, DECODE_SAMPLE_RATE).decodeAudioData(data)
}

/** The length metadata reported, in whole ms, when it reported a usable one. */
function metadataDurationMs(seconds: number): number | undefined {
  return Number.isFinite(seconds) && seconds > 0 ? toDurationMs(seconds * 1000) : undefined
}

/**
 * The tail of the single-slot decode queue. Pickers measure several files at
 * once, and decoding large lossless stems side by side can run a phone out of
 * memory, so each file's bytes are read and decoded only after the previous
 * file's are done with.
 */
let decodeQueue: Promise<unknown> = Promise.resolve()

/**
 * Starts `decode` once the previous file's decode is done with, and gives up
 * on its result after `timeoutMs`. A decode that outlives that keeps holding
 * the slot until it settles, for up to another `timeoutMs`: a slow decode
 * cannot be cancelled and still holds its memory, so the next file waits for
 * it, while a decode that never settles cannot hold up later files forever.
 */
function decodeInTurn<T>(decode: () => Promise<T>, timeoutMs: number): Promise<T> {
  // Wrapped so the turn resolves to the running decode, not its result.
  const turn = decodeQueue.then(() => ({ work: decode() }))
  decodeQueue = turn.then(({ work }) => withTimeout(work, 2 * timeoutMs)).catch(() => {})
  return turn.then(({ work }) => withTimeout(work, timeoutMs))
}

/** Rejects after `ms` unless `promise` settles first, so a decode that never ends cannot hold the slot. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/**
 * A picked file's length in whole ms and its loudness outline, each
 * undefined when it can't be measured. The length comes from metadata when
 * it has one; one full decode, one file at a time, gives the outline and the
 * length when metadata had none. A file that won't decode still has its
 * metadata length.
 */
async function measureAudio(blob: Blob, deps: MeasureDeps): Promise<{ durationMs?: number; outline?: string }> {
  const metadataMs = metadataDurationMs(await metadataSeconds(blob, metadataDeps(deps)))
  const decode = deps.decodeAudio ?? decodeOffline
  const decoded = await decodeInTurn(async () => {
    const audio = await decode(await blob.arrayBuffer())
    const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i))
    return { seconds: audio.duration, outline: encodeOutline(outlineFromChannels(channels)) }
  }, deps.decodeTimeoutMs ?? DECODE_TIMEOUT_MS).catch(() => undefined)
  const durationMs = metadataMs ?? (decoded ? toDurationMs(decoded.seconds * 1000) : undefined)
  return { durationMs, outline: decoded?.outline }
}

/**
 * Duration of a picked file in whole ms: metadata first, a full decode only
 * when metadata has no finite duration (MediaRecorder WebM reports Infinity),
 * and undefined when neither works. The server treats duration as optional.
 */
export async function measureDuration(blob: Blob, deps: MeasureDeps = {}): Promise<number | undefined> {
  const metadataMs = metadataDurationMs(await metadataSeconds(blob, metadataDeps(deps)))
  if (metadataMs !== undefined) return metadataMs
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

/** Where one recording's upload starts: from scratch, or at confirm for one already in S3. */
export type SaveFrom = { step: 'upload' } | { step: 'confirm'; recordingId: string }

/**
 * The daily upload or publish limit refused it (429). Its message names the
 * wait, which is hours, so the pages offer no Retry for it.
 */
export const isDailyLimit = (err: unknown) => err instanceof ApiError && err.status === 429

export class SaveError extends Error {
  /** Where a retry should start: confirm once the bytes are in S3, otherwise upload. */
  readonly resume: SaveFrom
  readonly sessionExpired: boolean
  /** The daily limit refused it: retrying now can't succeed. */
  readonly dailyLimit: boolean

  constructor(message: string, resume: SaveFrom, sessionExpired = false, dailyLimit = false) {
    super(message)
    this.resume = resume
    this.sessionExpired = sessionExpired
    this.dailyLimit = dailyLimit
    this.name = 'SaveError'
  }
}

const isUnauthorized = (err: unknown) => err instanceof ApiError && err.status === 401

/**
 * One recording from `from` to confirmed. Without a kind the server takes it
 * as audio. Rejects with a SaveError naming the step to resume.
 */
async function uploadRecording(
  take: Take & { name?: string; kind?: AttachmentKind; outline?: string; save?: boolean },
  from: SaveFrom,
  deps: PostDeps,
): Promise<RecordingDto> {
  let recordingId: string
  if (from.step === 'confirm') {
    recordingId = from.recordingId
  } else {
    try {
      const target = await createUpload({
        ...(take.kind ? { kind: take.kind } : {}),
        contentType: take.contentType,
        size: take.blob.size,
        ...(take.name ? { name: take.name } : {}),
        ...(take.save ? { save: true } : {}),
      })
      recordingId = target.recordingId
      deps.onProgress?.(0)
      await postToS3(target, take.blob, deps)
    } catch (err) {
      if (isUnauthorized(err)) throw new SaveError(SESSION_EXPIRED, { step: 'upload' }, true)
      throw new SaveError(errorMessage(err, UPLOAD_FAILED), { step: 'upload' }, false, isDailyLimit(err))
    }
  }

  try {
    // JSON.stringify drops an undefined durationMs or outline, so the body is {} without them.
    return await confirmUpload(recordingId, { durationMs: take.durationMs, outline: take.outline })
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

/** Where uploadAttachments starts: the files already confirmed, then the next file's step. */
export interface AttachmentsFrom {
  confirmed: readonly string[]
  next: SaveFrom
}

/** A fresh start: no file confirmed yet. */
export const NO_FILES_CONFIRMED: AttachmentsFrom = { confirmed: [], next: { step: 'upload' } }

export class AttachmentUploadError extends Error {
  /** Pass back to uploadAttachments, with the same files, to carry on from the file that failed. */
  readonly resume: AttachmentsFrom
  readonly sessionExpired: boolean
  /** The daily limit refused it: retrying now can't succeed. */
  readonly dailyLimit: boolean

  constructor(message: string, resume: AttachmentsFrom, sessionExpired = false, dailyLimit = false) {
    super(message)
    this.resume = resume
    this.sessionExpired = sessionExpired
    this.dailyLimit = dailyLimit
    this.name = 'AttachmentUploadError'
  }
}

export interface AttachmentProgress {
  /** The file being uploaded, counted from 0. */
  index: number
  count: number
  /** Percent of that file's bytes sent, 0–100. */
  percent: number
}

export interface AttachmentDeps {
  onProgress?: (progress: AttachmentProgress) => void
  XHR?: typeof XMLHttpRequest
  /** Save the audio to keep, outside any project (My projects' "Save recordings"). */
  save?: boolean
}

/**
 * Uploads and confirms the files one at a time, in order, and returns their
 * recording ids in the same order. Audio goes up with its own type and is
 * confirmed with its measured length and outline; MIDI and text go up as their
 * kind; a saved recording is already up, so only its id is passed through. With
 * `save`, each file is saved to keep (audio only). Rejects with an AttachmentUploadError
 * whose `resume` skips the files already confirmed, and the failed file's
 * upload too once its bytes are in S3.
 */
export async function uploadAttachments(
  files: readonly PickedFile[],
  from: AttachmentsFrom = NO_FILES_CONFIRMED,
  { onProgress, XHR, save }: AttachmentDeps = {},
): Promise<string[]> {
  const confirmed = [...from.confirmed]
  let next = from.next
  for (let index = confirmed.length; index < files.length; index++) {
    const item = files[index]
    if (item.kind === 'audio' && item.saved) {
      confirmed.push(item.saved.id)
      continue
    }
    // A file resumed at confirm sends no bytes; say which file it is all the same.
    if (next.step === 'confirm') onProgress?.({ index, count: files.length, percent: 100 })
    try {
      const take =
        item.kind === 'audio'
          ? { blob: item.file, contentType: item.contentType, durationMs: item.durationMs, outline: item.outline, name: item.file.name, save }
          : { blob: item.file, kind: item.kind, contentType: ATTACHMENT_CONTENT_TYPES[item.kind], name: item.file.name }
      const saved = await uploadRecording(take, next, {
        XHR,
        onProgress: (percent) => onProgress?.({ index, count: files.length, percent }),
      })
      confirmed.push(saved.id)
    } catch (err) {
      if (!(err instanceof SaveError)) throw err
      throw new AttachmentUploadError(err.message, { confirmed: [...confirmed], next: err.resume }, err.sessionExpired, err.dailyLimit)
    }
    next = { step: 'upload' }
  }
  return confirmed
}
