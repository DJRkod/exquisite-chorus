import { describe, expect, it } from 'vitest'
import { readZip } from '../test/readZip.ts'
import { safeFileName, zipBlob } from './zip.ts'

const text = (s: string) => new TextEncoder().encode(s)

describe('zipBlob', () => {
  it('stores each file uncompressed with its name, bytes and CRC-32', async () => {
    const blob = zipBlob([
      { name: '01 Drums - Sam.wav', data: text('123456789') },
      { name: '02 Bass - Kai.flac', data: text('hello') },
      { name: 'empty.txt', data: new Uint8Array() },
    ])
    expect(blob.type).toBe('application/zip')

    const entries = await readZip(blob)

    expect(entries.map((e) => e.name)).toEqual(['01 Drums - Sam.wav', '02 Bass - Kai.flac', 'empty.txt'])
    expect(entries.map((e) => new TextDecoder().decode(e.data))).toEqual(['123456789', 'hello', ''])
    // The standard CRC-32 check values for these inputs.
    expect(entries.map((e) => e.crc)).toEqual([0xcbf43926, 0x3610a686, 0])
    expect(entries.every((e) => e.method === 0)).toBe(true)
  })

  it('marks names as UTF-8 so accented and non-Latin names survive', async () => {
    const [entry] = await readZip(zipBlob([{ name: 'Chœur – José 合唱.wav', data: text('x') }]))
    expect(entry.name).toBe('Chœur – José 合唱.wav')
    expect(entry.flags & 0x0800).toBe(0x0800)
  })

  it('flattens every name, so a player or file name cannot reach outside the folder', async () => {
    const entries = await readZip(
      zipBlob([
        { name: '01 Bass - ../evil.wav', data: text('a') },
        { name: '../evil', data: text('b') },
        { name: 'a/b.mid', data: text('c') },
        { name: '..\\..\\Windows\\win.ini', data: text('d') },
      ]),
    )
    const names = entries.map((e) => e.name)
    expect(names[2]).toBe('a_b.mid')
    for (const name of names) {
      expect(name).not.toMatch(/[/\\]/)
      expect(name).not.toContain('..')
      expect(name.startsWith('.')).toBe(false)
    }
  })

  it('numbers names that would collide, ignoring case', async () => {
    const entries = await readZip(
      zipBlob([
        { name: 'Bass.wav', data: text('a') },
        { name: 'bass.wav', data: text('b') },
        { name: 'Bass.wav', data: text('c') },
        { name: 'a/b', data: text('d') },
        { name: 'a:b', data: text('e') },
      ]),
    )
    expect(entries.map((e) => e.name)).toEqual(['Bass.wav', 'bass (2).wav', 'Bass (3).wav', 'a_b', 'a_b (2)'])
  })
})

describe('safeFileName', () => {
  it('replaces reserved and control characters', () => {
    expect(safeFileName('a:b*c?d"e<f>g|h\u0000i\u001fj\u007f.wav')).toBe('a_b_c_d_e_f_g_h_i_j_.wav')
  })

  it('avoids the names Windows reserves for devices, with or without an extension', () => {
    expect(safeFileName('CON')).toBe('_CON')
    expect(safeFileName('nul.wav')).toBe('_nul.wav')
    expect(safeFileName('COM1.mid')).toBe('_COM1.mid')
    expect(safeFileName('lpt9.txt')).toBe('_lpt9.txt')
    expect(safeFileName('Console.wav')).toBe('Console.wav')
  })

  it('drops trailing dots and spaces, and names an empty result', () => {
    expect(safeFileName('Bass. . ')).toBe('Bass')
    expect(safeFileName('...')).toBe('_')
    expect(safeFileName('')).toBe('file')
  })

  it('caps a long name, keeping its extension', () => {
    const name = safeFileName(`${'x'.repeat(300)}.flac`)
    expect(name.length).toBeLessThanOrEqual(120)
    expect(name.endsWith('.flac')).toBe(true)
  })
})
