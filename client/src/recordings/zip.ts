// A small zip writer for "download all": a version's stems, finished mix and
// MIDI and text files saved as one archive, built in the browser so no new
// dependency or server route is needed. Files are stored, not compressed,
// because audio formats are already compressed and storing keeps this simple.
//
// Entry names come from other people's free text (player names, file names),
// so every name passes through safeFileName and comes out as one flat file
// name that can't climb out of the folder it is unzipped into.

export interface ZipEntry {
  name: string
  data: Uint8Array
}

/** The longest entry name, in characters, extension included. */
const MAX_NAME_LENGTH = 120

/** Names Windows keeps for devices, with or without an extension. */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i

/**
 * A single flat file name: path separators, characters Windows refuses and
 * control characters become `_`, runs of dots shrink to one, a leading dot
 * becomes `_`, trailing dots and spaces go, Windows device names get a `_`
 * in front, and the name is cut to a length every system takes, keeping its
 * extension.
 */
export function safeFileName(name: string): string {
  let safe = name
    // eslint-disable-next-line no-control-regex -- control characters are exactly what this replaces.
    .replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^\./, '_')
    .replace(/[. ]+$/, '')
  if (safe === '') return 'file'
  if (WINDOWS_RESERVED.test(safe)) safe = `_${safe}`
  if (safe.length > MAX_NAME_LENGTH) {
    const dot = safe.lastIndexOf('.')
    const ext = dot > 0 && safe.length - dot <= 10 ? safe.slice(dot) : ''
    safe = safe.slice(0, MAX_NAME_LENGTH - ext.length) + ext
  }
  return safe
}

/** Each name made safe, with a later name that matches an earlier one (ignoring case) numbered "name (2).ext". */
function entryNames(names: readonly string[]): string[] {
  const used = new Set<string>()
  return names.map((raw) => {
    const safe = safeFileName(raw)
    let name = safe
    const dot = safe.lastIndexOf('.')
    const [stem, ext] = dot > 0 ? [safe.slice(0, dot), safe.slice(dot)] : [safe, '']
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${stem} (${n})${ext}`
    used.add(name.toLowerCase())
    return name
  })
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

/** The MS-DOS time and date a zip entry records, in local time as unzip tools read it. */
function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear())
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}

/** Version 2.0 of the format: what a stored entry with a UTF-8 name needs. */
const ZIP_VERSION = 20
/** General-purpose flag bit 11: the name is UTF-8. */
const UTF8_NAME = 0x0800

/** A zip archive holding the entries in order, each stored uncompressed under a flat, safe name. */
export function zipBlob(entries: readonly ZipEntry[], modified = new Date()): Blob {
  const encoder = new TextEncoder()
  const names = entryNames(entries.map((e) => e.name)).map((n) => encoder.encode(n))
  const { time, date } = dosDateTime(modified)
  const parts: BlobPart[] = []
  const central: Uint8Array[] = []
  let offset = 0

  entries.forEach((entry, i) => {
    const name = names[i]!
    const crc = crc32(entry.data)
    const size = entry.data.length

    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, ZIP_VERSION, true)
    local.setUint16(6, UTF8_NAME, true)
    local.setUint16(8, 0, true)
    local.setUint16(10, time, true)
    local.setUint16(12, date, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, size, true)
    local.setUint32(22, size, true)
    local.setUint16(26, name.length, true)
    local.setUint16(28, 0, true)
    parts.push(local.buffer, name, entry.data as Uint8Array<ArrayBuffer>)

    const header = new DataView(new ArrayBuffer(46))
    header.setUint32(0, 0x02014b50, true)
    header.setUint16(4, ZIP_VERSION, true)
    header.setUint16(6, ZIP_VERSION, true)
    header.setUint16(8, UTF8_NAME, true)
    header.setUint16(10, 0, true)
    header.setUint16(12, time, true)
    header.setUint16(14, date, true)
    header.setUint32(16, crc, true)
    header.setUint32(20, size, true)
    header.setUint32(24, size, true)
    header.setUint16(28, name.length, true)
    // Extra field, comment, disk number, internal and external attributes are all zero.
    header.setUint32(42, offset, true)
    central.push(new Uint8Array(header.buffer), name)

    offset += 30 + name.length + size
  })

  const centralSize = central.reduce((sum, part) => sum + part.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, entries.length, true)
  end.setUint16(10, entries.length, true)
  end.setUint32(12, centralSize, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...(central as Uint8Array<ArrayBuffer>[]), end.buffer], { type: 'application/zip' })
}
