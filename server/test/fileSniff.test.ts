// The shared header sniffer lives in `shared`, which has no test runner, so
// its table is checked here. Every header below is a minimal hand-built byte
// sequence, not real audio.
import { sniffFile } from '@exquisite-chorus/shared/fileSniff'
import { describe, expect, it } from 'vitest'

/** Bytes from ASCII text and numbers, in order. */
function bytes(...parts: (string | number[])[]): Uint8Array {
  const out: number[] = []
  for (const part of parts) {
    if (typeof part === 'string') for (const ch of part) out.push(ch.charCodeAt(0))
    else out.push(...part)
  }
  return Uint8Array.from(out)
}

const SIZE = [0x24, 0x08, 0x00, 0x00]

describe('sniffFile', () => {
  it.each([
    ['wav', bytes('RIFF', SIZE, 'WAVEfmt ')],
    ['wav', bytes('RF64', SIZE, 'WAVEds64')],
    ['wav', bytes('BW64', SIZE, 'WAVEds64')],
    ['aiff', bytes('FORM', SIZE, 'AIFFCOMM')],
    ['aiff', bytes('FORM', SIZE, 'AIFCFVER')],
    ['flac', bytes('fLaC', [0x00, 0x00, 0x00, 0x22])],
    ['caf', bytes('caff', [0x00, 0x01, 0x00, 0x00])],
    ['ogg', bytes('OggS', [0x00, 0x02, 0x00, 0x00])],
    ['webm', bytes([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81])],
    ['mp4', bytes([0x00, 0x00, 0x00, 0x20], 'ftypM4A ', [0x00, 0x00, 0x00, 0x00])],
    ['mp4', bytes([0x00, 0x00, 0x00, 0x20], 'ftypisom', [0x00, 0x00, 0x02, 0x00])],
    ['mp3', bytes('ID3', [0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])],
    ['mp3', bytes([0xff, 0xfb, 0x90, 0x64])],
    ['mp3', bytes([0xff, 0xfd, 0x90, 0x64])],
    ['mp3', bytes([0xff, 0xf1, 0x50, 0x80])],
  ])('names %s from its header', (format, head) => {
    expect(sniffFile(head)).toEqual({ kind: 'audio', format })
  })

  it.each([
    ['a RIFF file that is not WAVE (AVI)', bytes('RIFF', SIZE, 'AVI LIST')],
    ['a FORM file that is not AIFF', bytes('FORM', SIZE, 'ILBMBMHD')],
    ['plain ASCII text', bytes('hello, this is not audio')],
    ['a PNG header', bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a])],
    ['a PDF header', bytes('%PDF-1.7')],
    ['an empty buffer', bytes()],
    ['a 3-byte buffer', bytes('RIF')],
    ['FF 00, no frame sync', bytes([0xff, 0x00, 0x00, 0x00])],
    ['UTF-16LE text', bytes([0xff, 0xfe, 0x68, 0x00, 0x65, 0x00])],
    ['an MPEG Layer I frame', bytes([0xff, 0xff, 0x90, 0x64])],
    ['a HEIC photo', bytes([0x00, 0x00, 0x00, 0x18], 'ftypheic', [0x00, 0x00, 0x00, 0x00])],
    ['an AVIF image', bytes([0x00, 0x00, 0x00, 0x1c], 'ftypavif', [0x00, 0x00, 0x00, 0x00])],
    ['an ftyp box cut before its brand', bytes([0x00, 0x00, 0x00, 0x18], 'ftyp')],
  ])('refuses %s', (_name, head) => {
    expect(sniffFile(head)).toBeNull()
  })
})
