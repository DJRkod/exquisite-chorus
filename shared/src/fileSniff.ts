// What a file is, judged by its first bytes rather than its name or declared
// type. The browser checks a picked file with this before uploading it, and
// the server checks the stored object again on confirm, so both always agree.
//
// Each accepted format is one row of SIGNATURES. To accept a new kind of file
// (MIDI, text), add rows with that kind; callers decide which kinds they take.
//
// A match proves the container, not that the audio decodes: a WebM or MP4
// with video still passes. That is enough to stop renamed text, images and
// documents.

/** How many bytes from the start of a file to read before sniffing. */
export const SNIFF_BYTES = 4096

export type FileKind = 'audio'

export type FileFormat = 'wav' | 'aiff' | 'flac' | 'caf' | 'ogg' | 'webm' | 'mp4' | 'mp3'

export interface SniffResult {
  kind: FileKind
  format: FileFormat
}

interface Signature extends SniffResult {
  matches: (head: Uint8Array) => boolean
}

/** True when `text` (ASCII) sits at `offset`. */
function hasText(head: Uint8Array, offset: number, text: string): boolean {
  if (head.length < offset + text.length) return false
  for (let i = 0; i < text.length; i++) {
    if (head[offset + i] !== text.charCodeAt(i)) return false
  }
  return true
}

function hasBytes(head: Uint8Array, offset: number, expected: readonly number[]): boolean {
  return head.length >= offset + expected.length && expected.every((byte, i) => head[offset + i] === byte)
}

const anyText = (head: Uint8Array, offset: number, options: readonly string[]) =>
  options.some((text) => hasText(head, offset, text))

/** HEIC and AVIF photos share MP4's `ftyp` box; these brands mark them. */
const IMAGE_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1', 'avif', 'avis']

/**
 * An MPEG audio frame sync: FF, then a byte with its top three bits set and
 * layer bits other than 11 (Layer I). Layer III, Layer II and ADTS AAC pass;
 * refusing Layer I also refuses the UTF-16LE text mark FF FE.
 */
function hasFrameSync(head: Uint8Array): boolean {
  return head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && (head[1] & 0x06) !== 0x06
}

const SIGNATURES: readonly Signature[] = [
  { kind: 'audio', format: 'wav', matches: (h) => anyText(h, 0, ['RIFF', 'RF64', 'BW64']) && hasText(h, 8, 'WAVE') },
  { kind: 'audio', format: 'aiff', matches: (h) => hasText(h, 0, 'FORM') && anyText(h, 8, ['AIFF', 'AIFC']) },
  { kind: 'audio', format: 'flac', matches: (h) => hasText(h, 0, 'fLaC') },
  { kind: 'audio', format: 'caf', matches: (h) => hasText(h, 0, 'caff') },
  { kind: 'audio', format: 'ogg', matches: (h) => hasText(h, 0, 'OggS') },
  { kind: 'audio', format: 'webm', matches: (h) => hasBytes(h, 0, [0x1a, 0x45, 0xdf, 0xa3]) },
  {
    kind: 'audio',
    format: 'mp4',
    matches: (h) => hasText(h, 4, 'ftyp') && h.length >= 12 && !anyText(h, 8, IMAGE_BRANDS),
  },
  { kind: 'audio', format: 'mp3', matches: (h) => hasText(h, 0, 'ID3') || hasFrameSync(h) },
]

/** The file's kind and format from its first bytes, or null when no signature matches. */
export function sniffFile(head: Uint8Array): SniffResult | null {
  const found = SIGNATURES.find((signature) => signature.matches(head))
  return found ? { kind: found.kind, format: found.format } : null
}
