// The MIDI and text files a send page has picked, and how far their upload
// got, shared by Contribute and Start a project. A retry resumes from the
// file that failed; picking different files starts the upload over.
import { useRef, useState } from 'react'
import { GENERIC_ERROR } from '../auth/errorMessage.ts'
import {
  AttachmentUploadError,
  NO_FILES_CONFIRMED,
  uploadAttachments,
  type AttachmentProgress,
  type AttachmentsFrom,
  type PickedAttachment,
} from './upload.ts'

export type AttachmentUploadResult = { ids: string[] } | { message: string; sessionExpired: boolean; dailyLimit: boolean }

export function useAttachmentUploads() {
  const [files, setFiles] = useState<PickedAttachment[]>([])
  // The files' recording ids once all are confirmed, and where their upload
  // resumes after a failure.
  const confirmedIds = useRef<string[] | null>(null)
  const from = useRef<AttachmentsFrom>(NO_FILES_CONFIRMED)

  return {
    files,

    /** Replaces the picked files; a changed list needs a new upload. */
    change(next: PickedAttachment[]) {
      confirmedIds.current = null
      from.current = NO_FILES_CONFIRMED
      setFiles(next)
    },

    /**
     * The step the next upload of `attached` starts at, or null when there is
     * nothing left to upload. 'upload' means it starts a file from scratch.
     */
    nextStep(attached: readonly PickedAttachment[]): 'upload' | 'confirm' | null {
      return attached.length > 0 && !confirmedIds.current ? from.current.next.step : null
    },

    /** Uploads whatever is left of `attached`, or answers at once when all are confirmed. */
    async upload(
      attached: readonly PickedAttachment[],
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
