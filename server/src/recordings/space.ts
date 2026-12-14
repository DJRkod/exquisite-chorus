// The saved-recordings limit: what a person's saved recordings that no version
// uses add up to, and the refusal when a save or Keep would pass the limit.
// Saving, confirming a save and Keep all check it; a recording returned from
// a deleted version never does, so returning one can leave someone over.
import { formatSpaceUsed, SAVED_RECORDINGS_LIMIT_BYTES } from '@exquisite-chorus/shared/recordings'
import type { Types } from 'mongoose'
import { HttpError } from '../http.js'
import { Recording } from './recording.model.js'

/** Bytes of the owner's ready, saved recordings that no version uses. */
export async function savedBytes(owner: Types.ObjectId): Promise<number> {
  const [total] = await Recording.aggregate<{ bytes: number }>([
    { $match: { owner, saved: true, status: 'ready', project: { $exists: false } } },
    { $group: { _id: null, bytes: { $sum: '$size' } } },
  ])
  return total?.bytes ?? 0
}

/** Why a save was refused, giving the space used and the limit. */
export function noRoomMessage(usedBytes: number): string {
  return `Not enough room to save this: ${formatSpaceUsed(usedBytes)}. Delete a saved recording to make room.`
}

/** Throws `status` with the space message when `adding` more bytes would pass the limit. */
export async function assertRoom(owner: Types.ObjectId, adding: number, status: 409 | 422 = 409): Promise<void> {
  const used = await savedBytes(owner)
  if (used + adding > SAVED_RECORDINGS_LIMIT_BYTES) throw new HttpError(status, noRoomMessage(used))
}
