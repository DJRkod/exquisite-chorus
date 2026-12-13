import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeApi } from '../test/fakeApi.ts'
import { installMedia } from '../test/fakeMedia.ts'
import { readZip } from '../test/readZip.ts'
import { saveAll } from './download.ts'

const BUCKET = 'https://bucket.example'
const FILES = [
  { name: '01 Drums - Sam.wav', getUrl: async () => `${BUCKET}/drums` },
  { name: '02 Bass - Kai.flac', getUrl: async () => `${BUCKET}/bass` },
  { name: 'Lyrics.txt', getUrl: async () => `${BUCKET}/lyrics` },
]

describe('saveAll', () => {
  let media: ReturnType<typeof installMedia>
  let click: ReturnType<typeof vi.spyOn>
  let open: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    media = installMedia()
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    open = vi.spyOn(window, 'open').mockImplementation(() => null)
  })
  afterEach(() => {
    media.restore()
    vi.restoreAllMocks()
  })

  it('fetches every file in turn and saves them as one zip under the given name', async () => {
    const { fetch } = fakeApi({
      [`GET ${BUCKET}/drums`]: { status: 200, body: 'DRUMS' },
      [`GET ${BUCKET}/bass`]: { status: 200, body: 'BASS' },
      [`GET ${BUCKET}/lyrics`]: { status: 200, body: 'la la' },
    })
    const onProgress = vi.fn()

    expect(await saveAll(FILES, 'Dm87 v5.zip', { onProgress })).toEqual({ ok: true })

    expect(fetch.mock.calls.map(([input]) => String(input))).toEqual([`${BUCKET}/drums`, `${BUCKET}/bass`, `${BUCKET}/lyrics`])
    expect(onProgress.mock.calls.map(([p]) => p)).toEqual([
      { index: 0, count: 3 },
      { index: 1, count: 3 },
      { index: 2, count: 3 },
    ])
    expect(click).toHaveBeenCalledTimes(1)
    const anchor = click.mock.contexts[0] as HTMLAnchorElement
    expect(anchor.download).toBe('Dm87 v5.zip')
    const saved = (media.createObjectURL.mock.calls[0] as unknown[])[0] as Blob
    const entries = await readZip(saved)
    expect(entries.map((e) => [e.name, new TextDecoder().decode(e.data)])).toEqual([
      // fakeApi answers JSON, so each body arrives quoted.
      ['01 Drums - Sam.wav', '"DRUMS"'],
      ['02 Bass - Kai.flac', '"BASS"'],
      ['Lyrics.txt', '"la la"'],
    ])
    expect(open).not.toHaveBeenCalled()
  })

  it('names the file that could not be fetched, and saves nothing and opens no tabs', async () => {
    fakeApi({
      [`GET ${BUCKET}/drums`]: { status: 200, body: 'DRUMS' },
      [`GET ${BUCKET}/bass`]: { status: 403, body: 'Request has expired' },
    })

    expect(await saveAll(FILES, 'Dm87 v5.zip')).toEqual({ ok: false, failed: '02 Bass - Kai.flac' })

    expect(click).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
  })

  it('names the file whose link could not be had', async () => {
    fakeApi({ [`GET ${BUCKET}/drums`]: { status: 200, body: 'DRUMS' } })
    const files = [FILES[0], { name: '02 Bass - Kai.flac', getUrl: async () => Promise.reject(new Error('HTTP 500')) }]

    expect(await saveAll(files, 'Dm87 v5.zip')).toEqual({ ok: false, failed: '02 Bass - Kai.flac' })
    expect(click).not.toHaveBeenCalled()
  })
})
