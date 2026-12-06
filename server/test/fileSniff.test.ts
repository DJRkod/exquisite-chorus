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
    ['a PNG header', bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a])],
    ['a PDF header', bytes('%PDF-1.7\n%', [0xe2, 0xe3, 0xcf, 0xd3])],
    ['an empty buffer', bytes()],
    ['a WebM header cut to 3 bytes', bytes([0x1a, 0x45, 0xdf])],
    ['FF 00, no frame sync', bytes([0xff, 0x00, 0x00, 0x00])],
    ['UTF-16LE text', bytes([0xff, 0xfe, 0x68, 0x00, 0x65, 0x00])],
    ['an MPEG Layer I frame', bytes([0xff, 0xff, 0x90, 0x64])],
    ['a HEIC photo', bytes([0x00, 0x00, 0x00, 0x18], 'ftypheic', [0x00, 0x00, 0x00, 0x00])],
    ['an AVIF image', bytes([0x00, 0x00, 0x00, 0x1c], 'ftypavif', [0x00, 0x00, 0x00, 0x00])],
    ['an ftyp box cut before its brand', bytes([0x00, 0x00, 0x00, 0x18], 'ftyp')],
  ])('refuses %s', (_name, head) => {
    expect(sniffFile(head)).toBeNull()
  })

  describe('MIDI', () => {
    /** A Standard MIDI File header chunk: format, track count, ticks per quarter note. */
    const mthd = (format: number, tracks: number) => bytes('MThd', [0, 0, 0, 6, 0, format, 0, tracks, 0x01, 0xe0])
    /** One track: middle C on, then off a quarter note later, then end of track. */
    const mtrk = bytes('MTrk', [0, 0, 0, 13], [0x00, 0x90, 0x3c, 0x64, 0x83, 0x60, 0x80, 0x3c, 0x00, 0x00, 0xff, 0x2f, 0x00])

    it.each([0, 1, 2])('names a format-%i file with a track as midi', (format) => {
      expect(sniffFile(Uint8Array.from([...mthd(format, 1), ...mtrk]))).toEqual({ kind: 'midi', format: 'midi' })
    })

    it.each([
      ['a header with no track chunk after it', mthd(0, 1)],
      ['a header that promises no tracks', Uint8Array.from([...mthd(0, 0), ...mtrk])],
      ['an unknown format', Uint8Array.from([...mthd(3, 1), ...mtrk])],
      ['a header chunk shorter than 6 bytes', bytes('MThd', [0, 0, 0, 4, 0, 0, 0, 1], 'MTrk')],
    ])('refuses %s', (_name, head) => {
      expect(sniffFile(head)).toBeNull()
    })
  })

  describe('text', () => {
    const utf8 = (text: string) => new TextEncoder().encode(text)

    it.each([
      ['plain ASCII', utf8('hello, these are lyrics')],
      ['accents, tabs and CRLF line ends', utf8('Verse 1\r\n\tCafé, señor, naïve\r\nChorus: ça va\r\n')],
      ['a leading byte order mark', Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8('Lyrics')])],
      ['emoji', utf8('la la la 🎶\n')],
    ])('names %s as text', (_name, head) => {
      expect(sniffFile(head)).toEqual({ kind: 'text', format: 'text' })
    })

    it('accepts a 4096-byte head cut in the middle of a character', () => {
      // 'é' is two bytes, so 2048 of them end exactly at 4096; drop the last byte to split one.
      const head = utf8('é'.repeat(2048)).slice(0, 4095)
      expect(head.length).toBe(4095)
      expect(sniffFile(head)).toEqual({ kind: 'text', format: 'text' })
    })

    it.each([
      ['a NUL byte', utf8('lyrics\u0000more')],
      ['a control character other than tab and line ends', utf8('lyrics\u0007bell')],
      ['an invalid UTF-8 sequence', Uint8Array.from([...utf8('lyrics '), 0xc3, 0x28, ...utf8(' more')])],
      ['UTF-16LE text without a byte order mark', bytes([0x68, 0x00, 0x69, 0x00, 0x0a, 0x00])],
      ['UTF-16BE text with a byte order mark', bytes([0xfe, 0xff, 0x00, 0x68, 0x00, 0x69])],
      ['an empty buffer', bytes()],
    ])('does not name %s as text', (_name, head) => {
      expect(sniffFile(head)?.kind).not.toBe('text')
    })

    it('still names audio headers as audio, not text', () => {
      expect(sniffFile(bytes('RIFF', SIZE, 'WAVEfmt '))).toEqual({ kind: 'audio', format: 'wav' })
      expect(sniffFile(bytes('ID3', [0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]))).toEqual({ kind: 'audio', format: 'mp3' })
    })

    it.each([
      ['a PNG header', bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a])],
      ['a WAV header', bytes('RIFF', SIZE, 'WAVEfmt ')],
    ])('never names %s as MIDI or text', (_name, head) => {
      expect(['midi', 'text']).not.toContain(sniffFile(head)?.kind)
    })
  })
})
