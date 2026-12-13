// The files a send page has picked, and how far their upload got, shared by
// Contribute and Start a project. One instance holds one list: the MIDI and
// text files, the labelled stems, or the single finished mix. A retry resumes
// from the file that failed; picking different files starts the upload over.
import { useRef, useState } from 'react'
import { GENERIC_ERROR } from '../auth/errorMessage.ts'
import {
  AttachmentUploadError,
  NO_FILES_CONFIRMED,
  publishLimitMessage,
  uploadAttachments,
  type AttachmentProgress,
  type AttachmentsFrom,
  type PickedAttachment,
  type PickedFile,
} from './upload.ts'

export type AttachmentUploadResult = { ids: string[] } | { message: string; sessionExpired: boolean; dailyLimit: boolean }

type UploadFailure = Extract<AttachmentUploadResult, { message: string }>

export function useAttachmentUploads<T extends PickedFile = PickedAttachment>() {
  const [files, setFiles] = useState<T[]>([])
  // The files' recording ids once all are confirmed, and where their upload
  // resumes after a failure.
  const confirmedIds = useRef<string[] | null>(null)
  const from = useRef<AttachmentsFrom>(NO_FILES_CONFIRMED)

  return {
    files,

    /** Replaces the picked files; a changed list needs a new upload. */
    change(next: T[]) {
      confirmedIds.current = null
      from.current = NO_FILES_CONFIRMED
      setFiles(next)
    },

    /**
     * The step the next upload of `attached` starts at, or null when there is
     * nothing left to upload. 'upload' means it starts a file from scratch.
     */
    nextStep(attached: readonly T[]): 'upload' | 'confirm' | null {
      return attached.length > 0 && !confirmedIds.current ? from.current.next.step : null
    },

    /** Uploads whatever is left of `attached`, or answers at once when all are confirmed. */
    async upload(
      attached: readonly T[],
      onProgress: (progress: AttachmentProgress) => void,
    ): Promise<AttachmentUploadResult> {
      if (attached.length === 0) return { ids: [] }
      if (confirmedIds.current) return { ids: confirmedIds.current }
      try {
        const ids = await uploadAttachments(attached, from.current, { onProgress })
        confirmedIds.current = ids
        return { ids }
      } catch (err) {
        const failure = err instanceof AttachmentUploadError ? err : null
        from.current = failure?.resume ?? NO_FILES_CONFIRMED
        return {
          message: failure?.message ?? GENERIC_ERROR,
          sessionExpired: failure?.sessionExpired ?? false,
          dailyLimit: failure?.dailyLimit ?? false,
        }
      }
    },
  }
}

/** What uploadLists needs of one list's useAttachmentUploads. */
interface ListUploads {
  files: readonly PickedFile[]
  nextStep(attached: readonly PickedFile[]): 'upload' | 'confirm' | null
  upload(attached: readonly PickedFile[], onProgress: (progress: AttachmentProgress) => void): Promise<AttachmentUploadResult>
}

/**
 * Uploads a send's lists in turn, in the order given, and answers each list's
 * recording ids, or null when it stopped: on a failure or the daily limit
 * (both reported through onFailure, the limit as a dailyLimit failure), or
 * once the page is gone (`mounted` false), after which nothing is reported.
 */
export async function uploadLists<L extends string>(
  lists: readonly (readonly [L, ListUploads])[],
  { mounted, onProgress, onFailure }: {
    mounted: { readonly current: boolean }
    onProgress: (progress: { list: L } & AttachmentProgress) => void
    onFailure: (failure: UploadFailure) => void
  },
): Promise<Record<L, string[]> | null> {
  const steps = lists.map(([list, uploads]) => ({
    list,
    count: uploads.files.length,
    next: uploads.nextStep(uploads.files),
    upload: (p: (progress: AttachmentProgress) => void) => uploads.upload(uploads.files, p),
  }))
  // Ask about the daily limit before an upload that starts from scratch,
  // not before one that only has a confirm left.
  const first = steps.find((l) => l.next !== null)
  if (first?.next === 'upload') {
    onProgress({ list: first.list, index: 0, count: first.count, percent: 0 })
    const limit = await publishLimitMessage()
    if (!mounted.current) return null
    if (limit) {
      onFailure({ message: limit, sessionExpired: false, dailyLimit: true })
      return null
    }
  }

  const ids = {} as Record<L, string[]>
  for (const { list, upload } of steps) {
    const result = await upload(({ index, count, percent }) => mounted.current && onProgress({ list, index, count, percent }))
    if (!mounted.current) return null
    if ('message' in result) {
      onFailure(result)
      return null
    }
    ids[list] = result.ids
  }
  return ids
}
