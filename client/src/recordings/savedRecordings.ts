// The musician's saved recordings, offered by every audio picker inside a
// page's provider as a second way to pick: "Choose from your recordings". The
// provider (SavedRecordingsProvider.tsx) loads the list once and leaves out
// recordings the page has already picked. A picker outside any provider
// offers only files from the computer.
import type { RecordingDto } from '@exquisite-chorus/shared'
import { createContext, useContext } from 'react'
import { getPlaybackUrl } from '../api/client.ts'
import { bytesFromUrl } from './mixer.ts'
import type { PickedAudio } from './upload.ts'

export type SavedRecordingsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; recordings: RecordingDto[] }

export interface SavedRecordingsValue {
  /** The saved recordings no version uses, minus the ones the page has picked. */
  state: SavedRecordingsState
  retry: () => void
}

export const SavedRecordingsContext = createContext<SavedRecordingsValue | null>(null)

/** The saved recordings a picker may offer, or null outside any provider. */
export function useSavedRecordings(): SavedRecordingsValue | null {
  return useContext(SavedRecordingsContext)
}

/** The recording ids of the saved recordings among `picked`, for the provider's `taken`. */
export function savedIds(picked: readonly PickedAudio[]): string[] {
  return picked.flatMap((p) => (p.saved ? [p.saved.id] : []))
}

/**
 * The bytes of picked audio, for the mixer: a picked file is read from memory
 * (the CSP allows no fetch of a blob: URL), a saved recording from its
 * playback URL.
 */
export function pickedBytes(picked: PickedAudio): () => Promise<ArrayBuffer> {
  if (picked.saved) {
    const { id } = picked.saved
    return bytesFromUrl(async () => (await getPlaybackUrl(id)).url)
  }
  const { file } = picked
  return () => file.arrayBuffer()
}
