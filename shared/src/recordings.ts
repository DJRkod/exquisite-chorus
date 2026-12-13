// Recording request and response shapes for /api/recordings/*, the upload
// size limits both sides enforce, and the rule for when a version may go
// without an audio mix. A LEAF with only erasable syntax, like vocabulary.ts:
// it imports types only.
import type { FileKind } from './fileSniff.js'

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
 * An uploaded recording no version uses is deleted this many hours after it
 * was uploaded (or after a failed publish let it go). The server's sweep uses
 * it, and "Your recordings" tells people about it.
 */
export const UNUSED_RECORDING_HOURS = 48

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
export const PART_FOR_KIND: Readonly<Record<string, string>> = { midi: 'MIDI', text: 'Lyrics' }

/** 400 when a version has no mix and the rule below doesn't excuse it. */
export const MIX_REQUIRED =
  'A version needs an audio mix, unless the part you added is MIDI or Lyrics and you attach only those files'

/**
 * Whether a version may go without an audio mix: only when it carries at
 * least one attachment and every attachment's kind matches a part it adds
 * (MIDI files need MIDI, text files need Lyrics). Plain strings, so callers
 * can pass unvalidated input.
 */
export function mayOmitMix(skillsAdded: readonly string[], attachmentKinds: readonly string[]): boolean {
  return (
    attachmentKinds.length > 0 &&
    attachmentKinds.every((kind) => Object.hasOwn(PART_FOR_KIND, kind) && skillsAdded.includes(PART_FOR_KIND[kind]))
  )
}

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
  /** True while a project version uses it; such a recording can't be deleted. */
  inProject: boolean
  /**
   * ISO 8601. When the sweep may delete it because no version uses it; present
   * only on the caller's own recordings that no version uses. Recordings
   * uploaded before the sweep existed have none and are kept.
   */
  deleteAfter?: string
  /** ISO 8601. */
  createdAt: string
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
}

/** GET /api/recordings/:id/playback-url response. */
export interface PlaybackUrlResponse {
  url: string
  /** ISO 8601. */
  expiresAt: string
}
