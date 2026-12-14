// Recording request and response shapes for /api/recordings/*, the upload
// size limits both sides enforce, and the rule for when a version may go
// without an audio mix. A LEAF with only erasable syntax, like vocabulary.ts:
// it imports types only.
import type { FileKind } from './fileSniff.js'
import type { Skill } from './vocabulary.js'

/**
 * What a recording holds. Audio is a mix; MIDI and text files are attached
 * to a version beside its mix. Stored recordings with no kind are audio.
 */
export type RecordingKind = FileKind

export type AttachmentKind = Exclude<RecordingKind, 'audio'>

export const RECORDING_KINDS: readonly RecordingKind[] = ['audio', 'midi', 'text']

/** The largest audio file anyone can upload, in megabytes (MiB). */
export const MAX_UPLOAD_MB = 100

/**
 * The same limit in bytes. The server signs it into the S3 upload policy and
 * re-checks it on confirm; the client checks it before uploading.
 */
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

/**
 * An uploaded recording no version uses, and that its owner hasn't saved, is
 * deleted this many hours after it was uploaded (or after a failed publish let
 * it go). Saved recordings are never deleted this way. The server's sweep uses
 * it, and "Your recordings" tells people about it.
 */
export const UNUSED_RECORDING_HOURS = 48

const MIB = 1024 * 1024

/**
 * How much audio one person may keep saved outside every version, in bytes.
 * "MB" means MiB here, as in MAX_UPLOAD_MB, so the limit is 1000 MB of the
 * app's own units, shown as "1 GB".
 */
export const SAVED_RECORDINGS_LIMIT_BYTES = 1000 * MIB

/** The saved-recordings limit as people read it. */
export const SAVED_RECORDINGS_LIMIT_LABEL = '1 GB'

/**
 * A byte count as people read it: whole MB under 1000 MB, then GB to at most
 * two decimals ("980 MB", "1 GB", "1.02 GB"). Anything above nothing shows as
 * at least 1 MB.
 */
export function formatSpace(bytes: number): string {
  const mb = Math.round(bytes / MIB)
  if (mb < 1000) return `${bytes > 0 ? Math.max(1, mb) : 0} MB`
  return `${Number((bytes / MIB / 1000).toFixed(2))} GB`
}

/** The space a person's saved recordings use, out of the limit: "980 MB of 1 GB used". */
export function formatSpaceUsed(usedBytes: number): string {
  return `${formatSpace(usedBytes)} of ${SAVED_RECORDINGS_LIMIT_LABEL} used`
}

/** The largest file of each kind, in bytes and as people read it. */
export const UPLOAD_LIMITS: Readonly<Record<RecordingKind, { bytes: number; label: string }>> = {
  audio: { bytes: MAX_UPLOAD_BYTES, label: `${MAX_UPLOAD_MB} MB` },
  midi: { bytes: 1024 * 1024, label: '1 MB' },
  text: { bytes: 100 * 1024, label: '100 KB' },
}

/** The content type the server stores for each attachment kind, whatever the browser claimed. */
export const ATTACHMENT_CONTENT_TYPES: Readonly<Record<AttachmentKind, string>> = {
  midi: 'audio/midi',
  text: 'text/plain; charset=utf-8',
}

/** The part a MIDI or text file stands for: what a version adds when it carries only such files. */
export const PART_FOR_KIND: Readonly<Record<AttachmentKind, Skill>> = { midi: 'MIDI', text: 'Lyrics' }

/** `deleting`: its owner asked to delete it; hidden everywhere until the delete finishes. */
export type RecordingStatus = 'pending' | 'ready' | 'rejected' | 'deleting'

/** A recording as the API returns it. Never carries S3 object keys. */
export interface RecordingDto {
  id: string
  ownerId: string
  kind: RecordingKind
  /** Present in list responses. */
  ownerDisplayName?: string
  /** The uploaded file's name; present only on the caller's own recordings. */
  name?: string
  status: RecordingStatus
  /** MIME type as recorded, e.g. `audio/webm;codecs=opus`. */
  contentType: string
  /** Bytes; known once the upload is confirmed. */
  size: number | null
  durationMs: number | null
  /**
   * The loudness outline a waveform draws: 344 base64 characters holding 256
   * levels (see outline.ts). Null when none was measured, and always for MIDI and text.
   */
  outline: string | null
  /** True while a project version uses it; such a recording can't be deleted. */
  inProject: boolean
  /**
   * True when its owner saved it to keep: the sweep never deletes it, and it
   * returns to them when the version using it is deleted. Present only on the
   * caller's own saved recordings; absent means not saved.
   */
  saved?: true
  /**
   * The version that uploaded it, while one does; present only in the
   * caller's own list (GET /api/recordings).
   */
  usedIn?: RecordingUse
  /**
   * ISO 8601. When the sweep may delete it because no version uses it and it
   * isn't saved; present only on the caller's own such recordings. Recordings
   * uploaded before the sweep existed have none and are kept.
   */
  deleteAfter?: string
  /** ISO 8601. */
  createdAt: string
}

/** Where a recording is used: a project and the version number that uploaded it. */
export interface RecordingUse {
  projectId: string
  projectTitle: string
  version: number
}

/** GET /api/recordings/space response: the bytes of saved recordings no version uses, and the limit. */
export interface RecordingSpaceDto {
  usedBytes: number
  limitBytes: number
}

/** POST /api/recordings body. */
export interface CreateUploadRequest {
  /** Absent means audio. */
  kind?: RecordingKind
  /** Required for audio; for MIDI and text the server picks the type and ignores this. */
  contentType: string
  /** Bytes, up to the kind's limit in UPLOAD_LIMITS. */
  size: number
  /** Usually the picked file's name. Trimmed; blank is dropped, overlong is cut. */
  name?: string
  /**
   * Save it to keep, outside any project, within the saved-recordings limit.
   * Audio only.
   */
  save?: boolean
}

/** POST /api/recordings response: a presigned POST valid for 2 minutes. */
export interface CreateUploadResponse {
  recordingId: string
  url: string
  /** Form fields to send, in order, before the file field. */
  fields: Record<string, string>
}

/** POST /api/recordings/:id/confirm body. */
export interface ConfirmUploadRequest {
  durationMs?: number
  /** The loudness outline measured in the browser; kept for audio only. */
  outline?: string
}

/** GET /api/recordings/:id/playback-url response. */
export interface PlaybackUrlResponse {
  url: string
  /** ISO 8601. */
  expiresAt: string
}
