// The leftover sweep. Every new recording gets a `sweepAt` time; once it
// passes, the sweep removes what nobody needs:
//   - pending or rejected (never confirmed): its pending object and document;
//   - ready, or stuck `deleting`: its pending key (a form posted again after
//     confirm lands there), then the recording itself unless a version uses
//     it or its owner saved it, in which case only `sweepAt` is cleared. A
//     saved recording stuck `deleting` (its owner's delete failed) is finished.
// Recordings without `sweepAt` (made before the sweep existed) are never
// touched. Render's web service has no scheduler, so the sweep runs after
// each upload request, when leftovers accumulate.
import { UNUSED_RECORDING_HOURS } from '@exquisite-chorus/shared/recordings'
import type { Storage } from '../storage/s3.js'
import { Recording, type RecordingDocument } from './recording.model.js'
import { removeRecording } from './removal.js'

const HOUR_MS = 60 * 60 * 1000

/**
 * An upload never confirmed is removed this long after presign: longer than
 * the client's longest upload timeout (about 52 minutes for 100 MB).
 */
export const SWEEP_UNCONFIRMED_MS = HOUR_MS

/**
 * A confirmed recording no version uses, and not saved, is removed this long after confirm,
 * or after a failed publish lets it go. Longer than the daily publish
 * window, so a recording kept after an over-limit publish survives the wait.
 */
export const SWEEP_UNUSED_MS = UNUSED_RECORDING_HOURS * HOUR_MS

/** At most this many recordings per run, so one run stays short. */
export const SWEEP_BATCH = 20

/** `ms` from now, for a recording's `sweepAt`. */
export const sweepIn = (ms: number) => new Date(Date.now() + ms)

async function sweepOne(storage: Storage, rec: RecordingDocument): Promise<void> {
  await storage.deleteObject(rec.pendingKey)
  if (rec.status === 'pending' || rec.status === 'rejected') {
    await Recording.deleteOne({ _id: rec._id, status: rec.status })
  } else if (rec.project) {
    await Recording.updateOne({ _id: rec._id, project: rec.project }, { $unset: { sweepAt: 1 } })
  } else if (rec.saved && rec.status === 'ready') {
    await Recording.updateOne({ _id: rec._id, saved: true, status: 'ready' }, { $unset: { sweepAt: 1 } })
  } else {
    await removeRecording(storage, rec, { unsavedOnly: true })
  }
}

/** One bounded pass. A recording that fails is logged and left for a later run. */
export async function sweepRecordings(storage: Storage): Promise<void> {
  const due = await Recording.find({ sweepAt: { $lte: new Date() } })
    .sort({ sweepAt: 1 })
    .limit(SWEEP_BATCH)
  for (const rec of due) {
    try {
      await sweepOne(storage, rec)
    } catch (err) {
      console.error(`Could not sweep recording ${String(rec._id)}; a later sweep retries it.`, err)
    }
  }
}
