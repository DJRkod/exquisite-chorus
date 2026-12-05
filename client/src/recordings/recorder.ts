// Upload types shared by the project pages. Formats are stored as picked, so a
// take carries the file's actual MIME type.

/** Longest take, in ms; matches the server's durationMs cap (30 minutes). */
export const MAX_DURATION_MS = 30 * 60 * 1000

/** A chosen audio file, ready to preview and upload. */
export interface Take {
  blob: Blob
  /** The exact type to presign and upload with. */
  contentType: string
  durationMs?: number
}

/** A whole number of milliseconds the server accepts, or undefined. */
export function toDurationMs(ms: number): number | undefined {
  if (!Number.isFinite(ms)) return undefined
  const rounded = Math.round(ms)
  return rounded >= 1 && rounded <= MAX_DURATION_MS ? rounded : undefined
}
