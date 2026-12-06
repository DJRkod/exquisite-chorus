// Recording request and response shapes for /api/recordings/*, and the
// upload size limit both sides enforce.

/** The largest audio file anyone can upload, in megabytes (MiB). */
export const MAX_UPLOAD_MB = 100

/**
 * The same limit in bytes. The server signs it into the S3 upload policy and
 * re-checks it on confirm; the client checks it before uploading.
 */
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

/** `deleting`: its owner asked to delete it; hidden everywhere until the delete finishes. */
export type RecordingStatus = 'pending' | 'ready' | 'rejected' | 'deleting'

/** A recording as the API returns it. Never carries S3 object keys. */
export interface RecordingDto {
  id: string
  ownerId: string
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
  /** ISO 8601. */
  createdAt: string
}

/** POST /api/recordings body. */
export interface CreateUploadRequest {
  contentType: string
  size: number
  /** Usually the picked file's name. Trimmed; blank is dropped, overlong is cut. */
  name?: string
}

/** POST /api/recordings response: a presigned POST valid for 5 minutes. */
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
