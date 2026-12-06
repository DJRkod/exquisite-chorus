// One record per counted action (an upload request, a publish), kept for a
// day. The daily limits count these. They live in MongoDB, not in an
// in-memory rate limiter, so a deploy or restart doesn't reset anyone's count.
import { model, Schema, type Types } from 'mongoose'

export const USAGE_KINDS = ['upload', 'publish'] as const
export type UsageKind = (typeof USAGE_KINDS)[number]

/** How long a record counts, and how long MongoDB keeps it. */
export const USAGE_WINDOW_MS = 24 * 60 * 60 * 1000

export interface UsageFields {
  owner: Types.ObjectId
  kind: UsageKind
  createdAt: Date
}

const usageSchema = new Schema<UsageFields>({
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, enum: USAGE_KINDS, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
})

usageSchema.index({ owner: 1, kind: 1, createdAt: 1 })
// MongoDB removes a record once it no longer counts.
usageSchema.index({ createdAt: 1 }, { expireAfterSeconds: USAGE_WINDOW_MS / 1000 })

export const Usage = model<UsageFields>('Usage', usageSchema)
