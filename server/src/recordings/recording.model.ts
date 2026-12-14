// Recording metadata: the file itself lives only in S3. Most recordings
// are audio mixes; MIDI and text files are recordings too, attached to a
// version beside its mix. A recording is
// `pending` from presign until confirm promotes its object to `audio/` (KTD8).
// JSON serialization never includes S3 keys.
import type { RecordingDto, RecordingKind, RecordingStatus } from '@exquisite-chorus/shared'
import type { FileFormat } from '@exquisite-chorus/shared/fileSniff'
import { RECORDING_KINDS } from '@exquisite-chorus/shared/recordings'
import { model, Schema, type HydratedDocument, type Types } from 'mongoose'

export const RECORDING_STATUSES: readonly RecordingStatus[] = ['pending', 'ready', 'rejected', 'deleting']

export interface RecordingFields {
  owner: Types.ObjectId
  /** Absent on recordings saved before kinds existed, which are all audio (see AUDIO_KIND). */
  kind?: RecordingKind
  status: RecordingStatus
  /** `pending/{userId}/{uuid}`: where the browser uploads. */
  pendingKey: string
  /** `audio/{userId}/{uuid}`: set when the recording becomes ready. */
  key?: string
  contentType: string
  size?: number
  durationMs?: number
  /** The loudness outline a waveform draws (base64, see shared outline.ts); audio only. */
  outline?: string
  /** The uploaded file's name, shown only to the owner. */
  name?: string
  /** The project whose version uses this recording; set by the projects API's claim. */
  project?: Types.ObjectId
  /**
   * Its owner saved it to keep. Nothing clears it but deleting the recording:
   * a claim sets only `project`, so a saved recording outlives a version that
   * used it and returns to its owner, and the sweep never removes it.
   */
  saved?: boolean
  /** The container its first bytes showed on confirm, e.g. `wav` or `webm`. Never sent to clients. */
  format?: FileFormat
  /** When the leftover sweep next looks at it (see sweep.ts); absent on recordings it never touches. */
  sweepAt?: Date
  createdAt: Date
  updatedAt: Date
}

const recordingSchema = new Schema<RecordingFields>(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: RECORDING_KINDS },
    status: { type: String, enum: RECORDING_STATUSES, required: true, default: 'pending' },
    pendingKey: { type: String, required: true },
    key: { type: String, unique: true, sparse: true },
    contentType: { type: String, required: true },
    size: { type: Number },
    durationMs: { type: Number },
    outline: { type: String },
    name: { type: String },
    project: { type: Schema.Types.ObjectId },
    saved: { type: Boolean },
    format: { type: String },
    sweepAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform: (_doc, ret): RecordingDto => toRecordingDto(ret as unknown as RecordingFields & { _id: unknown }),
    },
  },
)

recordingSchema.index({ status: 1, createdAt: -1 })
recordingSchema.index({ sweepAt: 1 }, { sparse: true })
// Summing a person's saved recordings that no version uses, for the limit.
recordingSchema.index({ owner: 1, saved: 1, project: 1 })

export const Recording = model<RecordingFields>('Recording', recordingSchema)

export type RecordingDocument = HydratedDocument<RecordingFields>

/** Matches audio in a query, including older recordings that have no `kind` at all. */
export const AUDIO_KIND = { $nin: RECORDING_KINDS.filter((kind) => kind !== 'audio') }

/** Matches the kinds a version may attach beside its mix. */
export const ATTACHMENT_KIND = { $in: RECORDING_KINDS.filter((kind) => kind !== 'audio') }

/**
 * The client-facing shape, from a document or a lean object. The name is
 * included only when `viewerId` is the owner, so other users never see it.
 */
export function toRecordingDto(
  rec: Pick<
    RecordingFields,
    'owner' | 'kind' | 'status' | 'contentType' | 'size' | 'durationMs' | 'outline' | 'name' | 'project' | 'saved' | 'createdAt'
  > & {
    sweepAt?: Date
    _id: unknown
  },
  { ownerDisplayName, viewerId }: { ownerDisplayName?: string; viewerId?: string } = {},
): RecordingDto {
  const isOwner = viewerId !== undefined && viewerId === String(rec.owner)
  const showName = rec.name !== undefined && isOwner
  const saved = rec.saved === true
  // Only the owner learns when an unused recording goes; a saved one never does.
  const deleteAfter = isOwner && !saved && rec.project == null && rec.sweepAt != null ? new Date(rec.sweepAt).toISOString() : undefined
  return {
    id: String(rec._id),
    ownerId: String(rec.owner),
    kind: rec.kind ?? 'audio',
    ...(ownerDisplayName === undefined ? {} : { ownerDisplayName }),
    ...(showName ? { name: rec.name } : {}),
    status: rec.status,
    contentType: rec.contentType,
    size: rec.size ?? null,
    durationMs: rec.durationMs ?? null,
    outline: rec.outline ?? null,
    inProject: rec.project != null,
    ...(isOwner && saved ? { saved } : {}),
    ...(deleteAfter === undefined ? {} : { deleteAfter }),
    createdAt: new Date(rec.createdAt).toISOString(),
  }
}
