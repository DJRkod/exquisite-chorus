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
function noRoomMessage(usedBytes: number): string {
  return `Not enough room to save this: ${formatSpaceUsed(usedBytes)}. Delete a saved recording to make room.`
}

/** The refusal message when `adding` more bytes would pass the owner's limit, else null. */
export async function noRoomFor(owner: Types.ObjectId, adding: number): Promise<string | null> {
  const used = await savedBytes(owner)
  return used + adding > SAVED_RECORDINGS_LIMIT_BYTES ? noRoomMessage(used) : null
}

/** Refuses with 409 and the space message when `adding` more bytes would pass the limit. */
export async function assertRoom(owner: Types.ObjectId, adding: number): Promise<void> {
  const refusal = await noRoomFor(owner, adding)
  if (refusal) throw new HttpError(409, refusal)
}
