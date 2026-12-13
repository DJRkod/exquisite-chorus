// Reads a zip back for tests, checking its structure as it goes, so a test
// sees exactly the names and bytes an unzip tool would.
import { expect } from 'vitest'

export interface ReadEntry {
  name: string
  data: Uint8Array
  crc: number
  /** General-purpose flags from the central directory. */
  flags: number
  method: number
}

/**
 * Reads a zip back the way an unzip tool does: the end record, then each
 * central directory entry, then the local header and bytes it points to.
 */
export async function readZip(blob: Blob): Promise<ReadEntry[]> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer)
  const end = bytes.length - 22
  expect(view.getUint32(end, true)).toBe(0x06054b50)
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  expect(at + view.getUint32(end + 12, true)).toBe(end)
  const utf8 = new TextDecoder()
  const entries: ReadEntry[] = []
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50)
    const flags = view.getUint16(at + 8, true)
    const method = view.getUint16(at + 10, true)
    const crc = view.getUint32(at + 16, true)
    const size = view.getUint32(at + 20, true)
    expect(view.getUint32(at + 24, true)).toBe(size)
    const nameLength = view.getUint16(at + 28, true)
    const extra = view.getUint16(at + 30, true)
    const comment = view.getUint16(at + 32, true)
    const local = view.getUint32(at + 42, true)
    const name = utf8.decode(bytes.subarray(at + 46, at + 46 + nameLength))

    expect(view.getUint32(local, true)).toBe(0x04034b50)
    expect(view.getUint32(local + 14, true)).toBe(crc)
    expect(view.getUint32(local + 18, true)).toBe(size)
    const localName = view.getUint16(local + 26, true)
    const localExtra = view.getUint16(local + 28, true)
    expect(utf8.decode(bytes.subarray(local + 30, local + 30 + localName))).toBe(name)
    const start = local + 30 + localName + localExtra
    entries.push({ name, data: bytes.slice(start, start + size), crc, flags, method })
    at += 46 + nameLength + extra + comment
  }
  return entries
}
