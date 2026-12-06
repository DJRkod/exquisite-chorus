import { afterEach, describe, expect, it, vi } from 'vitest'
import { uploadType } from './uploadType.ts'

function u32(n: number): number[] {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
}
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))

/** One box: size, type, then the body bytes. */
function box(type: string, ...body: number[][]): number[] {
  const bytes = body.flat()
  return [...u32(8 + bytes.length), ...ascii(type), ...bytes]
}

/** An stsd with one sample entry of the given type. */
function stsd(entryType: string): number[] {
  const entry = box(entryType, new Array(28).fill(0))
  return box('stsd', [0, 0, 0, 0], u32(1), entry)
}

function moov(entryType: string): number[] {
  return box('moov', box('trak', box('mdia', box('minf', box('stbl', stsd(entryType))))))
}

const ftyp = box('ftyp', ascii('M4A '), u32(0), ascii('M4A '))
const mdat = (size: number) => box('mdat', new Array(size).fill(7))

function file(bytes: number[], type: string) {
  return new File([new Uint8Array(bytes)], 'take.m4a', { type })
}

afterEach(() => vi.restoreAllMocks())

describe('uploadType', () => {
  it('declares ALAC on an MP4 file whose first sample entry is alac', async () => {
    expect(await uploadType(file([...ftyp, ...mdat(16), ...moov('alac')], 'audio/mp4'))).toBe('audio/mp4;codecs=alac')
  })

  it('finds moov before mdat, for the x-m4a type too', async () => {
    expect(await uploadType(file([...ftyp, ...moov('alac'), ...mdat(16)], 'audio/x-m4a'))).toBe('audio/x-m4a;codecs=alac')
  })

  it('leaves AAC as the plain type', async () => {
    expect(await uploadType(file([...ftyp, ...mdat(16), ...moov('mp4a')], 'audio/mp4'))).toBe('audio/mp4')
  })

  it('finds moov after a large mdat without reading its body', async () => {
    const bytes = [...ftyp, ...mdat(5000), ...moov('alac')]
    const mdatStart = ftyp.length + 8
    const mdatEnd = ftyp.length + 8 + 5000
    const slice = vi.spyOn(Blob.prototype, 'slice')
    expect(await uploadType(file(bytes, 'audio/mp4'))).toBe('audio/mp4;codecs=alac')
    expect(slice).toHaveBeenCalled()
    for (const [start, end] of slice.mock.calls as [number, number][]) {
      expect(end <= mdatStart || start >= mdatEnd).toBe(true)
    }
  })

  it('follows a 64-bit box size', async () => {
    const big = [...u32(1), ...ascii('mdat'), 0, 0, 0, 0, ...u32(16 + 20), ...new Array(20).fill(1)]
    expect(await uploadType(file([...ftyp, ...big, ...moov('alac')], 'audio/mp4'))).toBe('audio/mp4;codecs=alac')
  })

  it('falls back to the file type on a truncated or malformed file', async () => {
    const whole = [...ftyp, ...mdat(16), ...moov('alac')]
    expect(await uploadType(file(whole.slice(0, whole.length - 20), 'audio/mp4'))).toBe('audio/mp4')
    expect(await uploadType(file(new Array(40).fill(255), 'audio/mp4'))).toBe('audio/mp4')
    expect(await uploadType(file([], 'audio/mp4'))).toBe('audio/mp4')
  })

  it('returns other types unread', async () => {
    const slice = vi.spyOn(Blob.prototype, 'slice')
    expect(await uploadType(file([...ftyp, ...moov('alac')], 'audio/flac'))).toBe('audio/flac')
    expect(await uploadType(file([...ftyp, ...moov('alac')], 'audio/wav'))).toBe('audio/wav')
    expect(slice).not.toHaveBeenCalled()
  })
})
