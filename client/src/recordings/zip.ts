// A small zip writer for "download all": a version's stems, finished mix and
// MIDI and text files saved as one archive, built in the browser so no new
// dependency or server route is needed. Files are stored, not compressed,
// because audio formats are already compressed and storing keeps this simple.
//
// Each file streams through as it downloads: its header is written first with
// a blank CRC and size, then its bytes, then the header again once they are
// known. So the archive can go straight to a file on disk without holding it
// all in memory, and it has the same layout as one built in memory.
//
// Entry names come from other people's free text (player names, file names),
// so every name passes through safeFileName and comes out as one flat file
// name that can't climb out of the folder it is unzipped into.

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

/**
 * The name `raw` gets in the archive: made safe, and numbered "name (2).ext"
 * when it matches a name already `used` (ignoring case), which it joins.
 */
function uniqueName(raw: string, used: Set<string>): string {
  const safe = safeFileName(raw)
  let name = safe
  const dot = safe.lastIndexOf('.')
  const [stem, ext] = dot > 0 ? [safe.slice(0, dot), safe.slice(dot)] : [safe, '']
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${stem} (${n})${ext}`
  used.add(name.toLowerCase())
  return name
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

/** Carries a CRC-32 over one more chunk; start from 0xffffffff and xor the result with it at the end. */
function crcUpdate(crc: number, data: Uint8Array): number {
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8)
  return crc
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
/** The largest size or offset the format's 32-bit fields hold. */
const MAX_32 = 0xffffffff

/** Where an archive's bytes go, e.g. a file on disk or memory. */
export interface ZipSink {
  /**
   * Writes `data` at `position`: at the end it appends; earlier it overwrites
   * bytes already written (an entry's header once its CRC and size are known).
   */
  write(position: number, data: Uint8Array): Promise<void>
}

/** A sink that keeps the archive in memory, to save as one Blob. */
export class MemorySink implements ZipSink {
  private readonly parts: Uint8Array[] = []
  private readonly starts: number[] = []
  private size = 0

  async write(position: number, data: Uint8Array): Promise<void> {
    // An empty part would share its start with the next one.
    if (data.length === 0) return
    if (position === this.size) {
      this.parts.push(data)
      this.starts.push(position)
      this.size += data.length
      return
    }
    // Overwrites only ever replace a header, which was written as one part.
    const i = this.starts.indexOf(position)
    const part = this.parts[i]
    if (!part || data.length > part.length) throw new Error('Can only overwrite a part already written')
    part.set(data)
  }

  blob(): Blob {
    return new Blob(this.parts as Uint8Array<ArrayBuffer>[], { type: 'application/zip' })
  }
}

/**
 * Writes a zip archive to `sink` one entry at a time, each stored
 * uncompressed under a flat, safe name. Add entries in order, then finish.
 */
export class ZipWriter {
  private readonly sink: ZipSink
  private readonly time: number
  private readonly date: number
  private readonly used = new Set<string>()
  private readonly central: Uint8Array[] = []
  private count = 0
  private offset = 0

  constructor(sink: ZipSink, modified = new Date()) {
    this.sink = sink
    ;({ time: this.time, date: this.date } = dosDateTime(modified))
  }

  /** The local header and name of an entry, with its CRC and size. */
  private localHeader(name: Uint8Array, crc: number, size: number): Uint8Array {
    const bytes = new Uint8Array(30 + name.length)
    const local = new DataView(bytes.buffer)
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, ZIP_VERSION, true)
    local.setUint16(6, UTF8_NAME, true)
    local.setUint16(8, 0, true)
    local.setUint16(10, this.time, true)
    local.setUint16(12, this.date, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, size, true)
    local.setUint32(22, size, true)
    local.setUint16(26, name.length, true)
    local.setUint16(28, 0, true)
    bytes.set(name, 30)
    return bytes
  }

  /** Adds one file under `name`, writing its bytes as they arrive. */
  async add(name: string, chunks: AsyncIterable<Uint8Array> | Iterable<Uint8Array>): Promise<void> {
    const encoded = new TextEncoder().encode(uniqueName(name, this.used))
    const at = this.offset
    const start = at + 30 + encoded.length
    await this.sink.write(at, this.localHeader(encoded, 0, 0))
    let crc = 0xffffffff
    let size = 0
    for await (const chunk of chunks) {
      if (start + size + chunk.length > MAX_32) throw new Error('This archive is too large for a zip file.')
      crc = crcUpdate(crc, chunk)
      await this.sink.write(start + size, chunk)
      size += chunk.length
    }
    crc = (crc ^ 0xffffffff) >>> 0
    await this.sink.write(at, this.localHeader(encoded, crc, size))

    const header = new DataView(new ArrayBuffer(46))
    header.setUint32(0, 0x02014b50, true)
    header.setUint16(4, ZIP_VERSION, true)
    header.setUint16(6, ZIP_VERSION, true)
    header.setUint16(8, UTF8_NAME, true)
    header.setUint16(10, 0, true)
    header.setUint16(12, this.time, true)
    header.setUint16(14, this.date, true)
    header.setUint32(16, crc, true)
    header.setUint32(20, size, true)
    header.setUint32(24, size, true)
    header.setUint16(28, encoded.length, true)
    // Extra field, comment, disk number, internal and external attributes are all zero.
    header.setUint32(42, at, true)
    this.central.push(new Uint8Array(header.buffer), encoded)
    this.count += 1
    this.offset = start + size
  }

  /** Writes the central directory and end record that make the archive complete. */
  async finish(): Promise<void> {
    let at = this.offset
    for (const part of this.central) {
      await this.sink.write(at, part)
      at += part.length
    }
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0, 0x06054b50, true)
    end.setUint16(8, this.count, true)
    end.setUint16(10, this.count, true)
    end.setUint32(12, at - this.offset, true)
    end.setUint32(16, this.offset, true)
    await this.sink.write(at, new Uint8Array(end.buffer))
  }
}
