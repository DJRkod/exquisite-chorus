// What a file is, judged by its first bytes rather than its name or declared
// type. The browser checks a picked file with this before uploading it, and
// the server checks the stored object again on confirm, so both always agree.
//
// Each accepted format is one row of SIGNATURES. To accept a new kind of file,
// add rows with that kind; callers decide which kinds they take. Plain text
// has no signature, so it is tried only after every row fails.
//
// A match proves the container, not that the contents decode: a WebM or MP4
// with video still passes, and a file that is text for its first 4 KB and
// binary after passes as text. That is enough to stop renamed text, images
// and documents.

/** How many bytes from the start of a file to read before sniffing. */
export const SNIFF_BYTES = 4096

export type FileKind = 'audio' | 'midi' | 'text'

export type FileFormat = 'wav' | 'aiff' | 'flac' | 'caf' | 'ogg' | 'webm' | 'mp4' | 'mp3' | 'midi' | 'text'

export interface SniffResult {
  kind: FileKind
  format: FileFormat
}

interface Signature extends SniffResult {
  matches: (head: Uint8Array) => boolean
}

function hasBytes(head: Uint8Array, offset: number, expected: readonly number[]): boolean {
  return head.length >= offset + expected.length && expected.every((byte, i) => head[offset + i] === byte)
}

/** True when `text` (ASCII) sits at `offset`. */
const hasText = (head: Uint8Array, offset: number, text: string) =>
  hasBytes(head, offset, Array.from(text, (ch) => ch.charCodeAt(0)))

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

const uint32 = (head: Uint8Array, offset: number) =>
  ((head[offset] << 24) | (head[offset + 1] << 16) | (head[offset + 2] << 8) | head[offset + 3]) >>> 0
const uint16 = (head: Uint8Array, offset: number) => (head[offset] << 8) | head[offset + 1]

/**
 * A Standard MIDI File: an `MThd` chunk of at least 6 bytes giving format 0
 * to 2 and at least one track, followed by the first `MTrk` chunk.
 */
function isMidi(head: Uint8Array): boolean {
  if (!hasText(head, 0, 'MThd') || head.length < 14) return false
  const length = uint32(head, 4)
  return length >= 6 && uint16(head, 8) <= 2 && uint16(head, 10) >= 1 && hasText(head, 8 + length, 'MTrk')
}

/** C0 and C1 controls and DEL, except tab, line feed and carriage return. */
function isForbiddenControl(code: number): boolean {
  return (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || (code >= 0x7f && code <= 0x9f)
}

/**
 * UTF-8 text (a leading byte order mark allowed) with no control characters
 * but tab and line ends. A character cut off at the end of the head passes,
 * since the head is usually a slice of a longer file.
 */
function isText(head: Uint8Array): boolean {
  if (head.length === 0) return false
  let text: string
  try {
    // `stream` holds back an incomplete last character instead of failing on it.
    text = new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true })
  } catch {
    return false
  }
  for (let i = 0; i < text.length; i++) if (isForbiddenControl(text.charCodeAt(i))) return false
  return true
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
  { kind: 'midi', format: 'midi', matches: isMidi },
  // Last: text has no signature, so every binary format gets its chance first.
  { kind: 'text', format: 'text', matches: isText },
]

/** The file's kind and format from its first bytes, or null when no signature matches. */
export function sniffFile(head: Uint8Array): SniffResult | null {
  const found = SIGNATURES.find((signature) => signature.matches(head))
  return found ? { kind: found.kind, format: found.format } : null
}
