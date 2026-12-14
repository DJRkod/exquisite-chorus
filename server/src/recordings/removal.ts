// Removing a recording nobody's version uses: the owner's delete and the
// leftover sweep both come through here, so the guard against a project
// claiming it mid-delete lives in one place. Every path that lets a recording
// go must respect `saved`: here the sweep asks for `unsavedOnly`, and
// releaseForRemoval (projects routes) returns saved files to their owners.
import type { Types } from 'mongoose'
import type { Storage } from '../storage/s3.js'
import { Recording, type RecordingFields } from './recording.model.js'

type Removable = Pick<RecordingFields, 'status' | 'key'> & { _id: Types.ObjectId }

/**
 * Marks a ready recording `deleting`, which hides it and stops the projects
 * API claiming it (a claim needs `ready` and no project), then deletes its
 * audio and its document. A failure after the mark leaves it `deleting`, due
 * for the sweep at once, and the sweep or calling this again finishes the job.
 *
 * Answers `in-use` when a project claimed it first, and `gone` when it
 * disappeared or changed in between; both leave it untouched. With
 * `unsavedOnly` (the sweep), a recording its owner saved in between counts as
 * changed, so a Keep always wins.
 */
export async function removeRecording(
  storage: Storage,
  rec: Removable,
  { unsavedOnly = false }: { unsavedOnly?: boolean } = {},
): Promise<'removed' | 'in-use' | 'gone'> {
  if (rec.status === 'ready') {
    const marked = await Recording.updateOne(
      { _id: rec._id, status: 'ready', project: { $exists: false }, ...(unsavedOnly ? { saved: { $ne: true } } : {}) },
      { status: 'deleting', sweepAt: new Date() },
    )
    if (marked.modifiedCount === 0) {
      // A project claimed it, or a concurrent delete marked it, in between.
      const current = await Recording.findById(rec._id).lean()
      if (current?.project) return 'in-use'
      if (current?.status !== 'deleting') return 'gone'
    }
  }

  if (rec.key) {
    try {
      await storage.deleteObject(rec.key)
    } catch (err) {
      console.error(`Could not delete ${rec.key}; recording ${String(rec._id)} stays "deleting" until a retry.`, err)
      throw err
    }
  }
  await Recording.deleteOne({ _id: rec._id, status: 'deleting' })
  return 'removed'
}
