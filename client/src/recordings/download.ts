// Saving files to the listener's computer: one file from its signed URL, or
// every file of a version as one zip.
import { isAbort, unlessAborted } from './playback.ts'
import { MemorySink, ZipWriter, type ZipSink } from './zip.ts'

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

export type SaveAllResult = { ok: true } | { ok: false; failed: string } | { ok: false; cancelled: true }

/** The parts of the File System Access API this uses; only Chromium browsers on computers have it. */
interface SaveFileHandle {
  getFile(): Promise<Blob>
  createWritable(): Promise<SaveFileStream>
  /** Deletes the file; not in every browser that has the picker. */
  remove?(): Promise<void>
}
interface SaveFileStream {
  write(chunk: { type: 'write'; position: number; data: Uint8Array }): Promise<void>
  close(): Promise<void>
  abort(): Promise<void>
}
type SaveFilePicker = (options: {
  suggestedName: string
  types: { description: string; accept: Record<string, string[]> }[]
}) => Promise<SaveFileHandle>

/**
 * Asks where to save `zipName` when the browser can write a file as it
 * downloads; null when it can't, and the zip is built in memory instead.
 * It must run inside the click, before anything is awaited.
 */
function pickFile(zipName: string): Promise<SaveFileHandle> | null {
  const picker = (window as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker
  if (typeof picker !== 'function') return null
  return picker.call(window, { suggestedName: zipName, types: [{ description: 'Zip archive', accept: { 'application/zip': ['.zip'] } }] })
}

/** A sink that writes the zip to the file the listener picked as it downloads. */
function fileSink(stream: SaveFileStream): ZipSink {
  return { write: (position, data) => stream.write({ type: 'write', position, data }) }
}

/** A response's bytes as they arrive. */
async function* bodyChunks(response: Response): AsyncGenerator<Uint8Array> {
  if (!response.body) {
    yield new Uint8Array(await response.arrayBuffer())
    return
  }
  const reader = response.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      yield value
    }
  } finally {
    // Stops the download when the zip stops early; nothing once it is done.
    await reader.cancel().catch(() => {})
  }
}

/**
 * Fetches each file in turn and saves them all as one zip named `zipName`.
 * Where the browser allows it (Chrome and Edge on a computer) the listener
 * picks where it goes and each file is written there as it downloads, so the
 * zip is never held in memory; elsewhere it is built in memory and saved as a
 * download. If a file can't be fetched nothing is saved and the result names
 * that file: opening a tab per file instead would flood the browser with
 * tabs. Aborting `signal`, or closing the picker, cancels it and saves
 * nothing. Call it straight from a click, so the picker may open.
 */
export async function saveAll(
  files: readonly SaveAllFile[],
  zipName: string,
  { onProgress, signal }: { onProgress?: (progress: { index: number; count: number }) => void; signal?: AbortSignal } = {},
): Promise<SaveAllResult> {
  const picking = pickFile(zipName)
  let handle: SaveFileHandle | null = null
  if (picking) {
    try {
      handle = await picking
    } catch (err) {
      // Closing the picker is a cancel; any other refusal falls back to memory.
      if (isAbort(err)) return { ok: false, cancelled: true }
    }
  }
  // Only a file the picker made (still empty) may be deleted again: the
  // listener can also pick a file they already have, which must survive a
  // cancel untouched.
  let pickerMadeIt = false
  let stream: SaveFileStream | null = null
  if (handle) {
    try {
      pickerMadeIt = (await handle.getFile()).size === 0
      stream = await handle.createWritable()
    } catch {
      // Not allowed to write there after all: build it in memory instead.
      if (pickerMadeIt) await handle.remove?.().catch(() => {})
      handle = null
    }
  }
  const memory = stream ? null : new MemorySink()
  const zip = new ZipWriter(stream ? fileSink(stream) : memory!)

  const discard = async () => {
    if (!stream) return
    // Leaves no half-written file: the browser drops what was written, and
    // the empty file the picker made goes too where it can. A file picked to
    // be replaced that still had content when picked is left in place (if
    // the browser already emptied it when it was picked, it reads as one the
    // picker made).
    await stream.abort().catch(() => {})
    if (pickerMadeIt) await handle?.remove?.().catch(() => {})
  }
  const cancelled = async (): Promise<SaveAllResult> => {
    await discard()
    return { ok: false, cancelled: true }
  }

  for (const [index, file] of files.entries()) {
    if (signal?.aborted) return cancelled()
    onProgress?.({ index, count: files.length })
    try {
      const url = await unlessAborted(file.getUrl(), signal)
      const response = await fetch(url, { signal })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      await zip.add(file.name, bodyChunks(response))
    } catch {
      if (signal?.aborted) return cancelled()
      await discard()
      return { ok: false, failed: file.name }
    }
  }
  if (signal?.aborted) return cancelled()
  try {
    await zip.finish()
    if (stream) await stream.close()
  } catch {
    // The disk refused the end of the file (full, or taken away).
    await discard()
    return { ok: false, failed: zipName }
  }
  if (memory) saveBlob(memory.blob(), zipName)
  return { ok: true }
}
