import { MP4_AUDIO_TYPES } from '@exquisite-chorus/shared/exquisite'

/** The largest moov box read; real ones are far smaller. */
const MAX_MOOV_BYTES = 32 * 1024 * 1024

const decoder = new TextDecoder('latin1')

async function read(blob: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await blob.slice(start, end).arrayBuffer())
}

const fourcc = (view: DataView, at: number) => decoder.decode(new Uint8Array(view.buffer, view.byteOffset + at, 4))

/** The body range of the first child box of this type inside [start, end), or null. */
function child(view: DataView, start: number, end: number, type: string): [number, number] | null {
  let at = start
  while (at + 8 <= end) {
    const size = view.getUint32(at)
    if (size < 8 || at + size > end) return null
    if (fourcc(view, at + 4) === type) return [at + 8, at + size]
    at += size
  }
  return null
}

/** The first sample entry type in the moov box, found through trak/mdia/minf/stbl/stsd. */
function firstSampleEntry(moov: DataView): string | null {
  let range: [number, number] | null = [8, moov.byteLength]
  let from = 8
  for (const type of ['trak', 'mdia', 'minf', 'stbl', 'stsd']) {
    range = child(moov, from, range[1], type)
    if (!range) return null
    from = range[0]
  }
  // stsd body: version and flags, entry count, then the first entry's size and type.
  return range[0] + 16 <= range[1] ? fourcc(moov, range[0] + 12) : null
}

/** Reads the top-level boxes by header only, returning the moov box's bytes. */
async function readMoov(blob: Blob): Promise<DataView | null> {
  let at = 0
  while (at + 8 <= blob.size) {
    const header = await read(blob, at, at + 8)
    let size = header.getUint32(0)
    if (size === 1) {
      if (at + 16 > blob.size) return null
      const large = await read(blob, at + 8, at + 16)
      size = large.getUint32(0) * 2 ** 32 + large.getUint32(4)
    } else if (size === 0) {
      size = blob.size - at
    }
    if (size < 8 || at + size > blob.size) return null
    if (fourcc(header, 4) === 'moov') {
      return size <= MAX_MOOV_BYTES ? read(blob, at, at + size) : null
    }
    at += size
  }
  return null
}

/**
 * The content type to upload a picked file with. ALAC and AAC share the MP4
 * types, so an MP4 file whose first sample entry is alac is declared as
 * `;codecs=alac`. Anything unreadable keeps the file's own type.
 */
export async function uploadType(blob: Blob): Promise<string> {
  const base = blob.type.split(';')[0].trim().toLowerCase()
  if (!MP4_AUDIO_TYPES.includes(base)) return blob.type
  try {
    const moov = await readMoov(blob)
    if (moov && firstSampleEntry(moov) === 'alac') return `${blob.type};codecs=alac`
  } catch {
    // Not a readable MP4: keep the declared type.
  }
  return blob.type
}
