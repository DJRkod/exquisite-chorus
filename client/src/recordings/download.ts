// Saving files to the listener's computer: one file from its signed URL, or
// every file of a version as one zip.
import { bytesFromUrl } from './mixer.ts'
import { zipBlob } from './zip.ts'

/** Saves bytes already in memory under `fileName`. */
function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * Saves the file at `url` under `fileName`. A cross-origin link ignores
 * `download`, so the file is fetched and saved from memory; if that fails,
 * it opens in a new tab instead.
 */
export async function saveFromUrl(url: string, fileName: string): Promise<void> {
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    saveBlob(await response.blob(), fileName)
  } catch {
    window.open(url, '_blank', 'noopener')
  }
}

export interface SaveAllFile {
  /** The name inside the zip; made into a safe flat file name there. */
  name: string
  /** Asks for the file's signed URL, so a link can't expire while earlier files download. */
  getUrl: () => Promise<string>
}

export type SaveAllResult = { ok: true } | { ok: false; failed: string }

/**
 * Fetches each file in turn and saves them all as one zip named `zipName`.
 * If a file can't be fetched nothing is saved and the result names that file:
 * opening a tab per file instead would flood the browser with tabs.
 */
export async function saveAll(
  files: readonly SaveAllFile[],
  zipName: string,
  { onProgress }: { onProgress?: (progress: { index: number; count: number }) => void } = {},
): Promise<SaveAllResult> {
  const entries = []
  for (const [index, file] of files.entries()) {
    onProgress?.({ index, count: files.length })
    try {
      entries.push({ name: file.name, data: new Uint8Array(await bytesFromUrl(file.getUrl)()) })
    } catch {
      return { ok: false, failed: file.name }
    }
  }
  saveBlob(zipBlob(entries), zipName)
  return { ok: true }
}
