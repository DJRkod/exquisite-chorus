import { describe, expect, it } from 'vitest'
import { readZip } from '../test/readZip.ts'
import { MemorySink, safeFileName, ZipWriter, type ZipSink } from './zip.ts'

const text = (s: string) => new TextEncoder().encode(s)
const WHEN = new Date(2026, 11, 13, 21, 30, 10)

/** Each entry's bytes in one chunk, written to memory. */
async function zipBlob(entries: { name: string; data: Uint8Array }[]): Promise<Blob> {
  const sink = new MemorySink()
  const zip = new ZipWriter(sink, WHEN)
  for (const entry of entries) await zip.add(entry.name, [entry.data])
  await zip.finish()
  return sink.blob()
}

describe('ZipWriter', () => {
  it('stores each file uncompressed with its name, bytes and CRC-32', async () => {
    const blob = await zipBlob([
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
    const [entry] = await readZip(await zipBlob([{ name: 'Chœur – José 合唱.wav', data: text('x') }]))
    expect(entry.name).toBe('Chœur – José 合唱.wav')
    expect(entry.flags & 0x0800).toBe(0x0800)
  })

  it('flattens every name, so a player or file name cannot reach outside the folder', async () => {
    const entries = await readZip(
      await zipBlob([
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
      await zipBlob([
        { name: 'Bass.wav', data: text('a') },
        { name: 'bass.wav', data: text('b') },
        { name: 'Bass.wav', data: text('c') },
        { name: 'a/b', data: text('d') },
        { name: 'a:b', data: text('e') },
      ]),
    )
    expect(entries.map((e) => e.name)).toEqual(['Bass.wav', 'bass (2).wav', 'Bass (3).wav', 'a_b', 'a_b (2)'])
  })
  it('writes a file that arrives in chunks as it would in one, overwriting only its header', async () => {
    const whole = new Uint8Array(await (await zipBlob([{ name: 'Drums.flac', data: text('123456789') }, { name: 'empty.txt', data: new Uint8Array() }])).arrayBuffer())

    // A file on disk: writes land at their positions, and earlier ones are logged.
    const disk = new Uint8Array(whole.length)
    let end = 0
    const rewrites: number[] = []
    const sink: ZipSink = {
      async write(position, data) {
        if (position < end) rewrites.push(position)
        disk.set(data, position)
        end = Math.max(end, position + data.length)
      },
    }
    const zip = new ZipWriter(sink, WHEN)
    await zip.add('Drums.flac', (async function* () {
      yield text('1234')
      yield new Uint8Array()
      yield text('56789')
    })())
    await zip.add('empty.txt', [])
    await zip.finish()

    expect(end).toBe(whole.length)
    expect(disk).toEqual(whole)
    // Each entry's header is written again once its CRC and size are known.
    expect(rewrites).toEqual([0, 30 + 'Drums.flac'.length + 9])
  })
})

describe('ZipWriter limits', () => {
  it('refuses a file that would take the archive past the 4 GiB a zip can address', async () => {
    const zip = new ZipWriter(new MemorySink(), WHEN)
    // Only its length is read before the refusal.
    const huge = { length: 2 ** 32 } as Uint8Array
    await expect(zip.add('huge.wav', [huge])).rejects.toThrow('too large for a zip file')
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
