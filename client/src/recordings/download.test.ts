import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeApi, type Reply } from '../test/fakeApi.ts'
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

  describe('with a cancel', () => {
    it('stops fetching, saves nothing and says it was cancelled', async () => {
      const ctl = new AbortController()
      const { fetch } = fakeApi({
        [`GET ${BUCKET}/drums`]: { status: 200, body: 'DRUMS' },
        // The bass never arrives; the listener cancels while it downloads.
        [`GET ${BUCKET}/bass`]: () => {
          setTimeout(() => ctl.abort(), 0)
          return new Promise<Reply>(() => {})
        },
      })

      expect(await saveAll(FILES, 'Dm87 v5.zip', { signal: ctl.signal })).toEqual({ ok: false, cancelled: true })

      expect(fetch).toHaveBeenCalledTimes(2)
      expect(click).not.toHaveBeenCalled()
      expect(open).not.toHaveBeenCalled()
    })
  })

  describe('where the browser can write a file as it downloads', () => {
    /** A picked file: what was written where, and whether it was kept. */
    function fakeDisk({
      refuse = false,
      existing = '',
      pickerError = null as Error | null,
      writableError = null as Error | null,
      closeError = null as Error | null,
    } = {}) {
      const disk = { bytes: new Uint8Array(1 << 12), end: existing.length, closed: false, aborted: false, removed: false }
      disk.bytes.set(new TextEncoder().encode(existing))
      const stream = {
        write: vi.fn(async ({ position, data }: { position: number; data: Uint8Array }) => {
          disk.bytes.set(data, position)
          disk.end = Math.max(disk.end, position + data.length)
        }),
        close: vi.fn(async () => {
          if (closeError) throw closeError
          disk.closed = true
        }),
        abort: vi.fn(async () => void (disk.aborted = true)),
      }
      const handle = {
        getFile: async () => new Blob([disk.bytes.slice(0, disk.end)]),
        createWritable: async () => {
          if (writableError) throw writableError
          return stream
        },
        remove: async () => void (disk.removed = true),
      }
      const picker = vi.fn(async () => {
        if (refuse) throw new DOMException('The user aborted a request.', 'AbortError')
        if (pickerError) throw pickerError
        return handle
      })
      vi.stubGlobal('showSaveFilePicker', picker)
      return { disk, picker }
    }
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('asks where to save before anything is awaited, and writes the zip there as it downloads', async () => {
      const { disk, picker } = fakeDisk()
      const { fetch } = fakeApi({
        [`GET ${BUCKET}/drums`]: { status: 200, body: 'DRUMS' },
        [`GET ${BUCKET}/bass`]: { status: 200, body: 'BASS' },
        [`GET ${BUCKET}/lyrics`]: { status: 200, body: 'la la' },
      })

      const saving = saveAll(FILES, 'Dm87 v5.zip')
      // Still inside the click: the picker has opened, nothing is fetched yet.
      expect(picker).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: 'Dm87 v5.zip' }))
      expect(fetch).not.toHaveBeenCalled()
      expect(await saving).toEqual({ ok: true })

      expect(disk.closed).toBe(true)
      const entries = await readZip(new Blob([disk.bytes.slice(0, disk.end)]))
      expect(entries.map((e) => [e.name, new TextDecoder().decode(e.data)])).toEqual([
        ['01 Drums - Sam.wav', '"DRUMS"'],
        ['02 Bass - Kai.flac', '"BASS"'],
        ['Lyrics.txt', '"la la"'],
      ])
      // Nothing went through memory to an anchor.
      expect(click).not.toHaveBeenCalled()
      expect(media.createObjectURL).not.toHaveBeenCalled()
    })

    it('treats closing the picker as a cancel and fetches nothing', async () => {
      fakeDisk({ refuse: true })
      const { fetch } = fakeApi()
      expect(await saveAll(FILES, 'Dm87 v5.zip')).toEqual({ ok: false, cancelled: true })
      expect(fetch).not.toHaveBeenCalled()
      expect(click).not.toHaveBeenCalled()
    })

    const ALL_FILES = {
      [`GET ${BUCKET}/drums`]: { status: 200, body: 'DRUMS' },
      [`GET ${BUCKET}/bass`]: { status: 200, body: 'BASS' },
      [`GET ${BUCKET}/lyrics`]: { status: 200, body: 'la la' },
    }
    const savedThroughAnchor = async () => {
      expect(click).toHaveBeenCalledTimes(1)
      expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('Dm87 v5.zip')
      const entries = await readZip((media.createObjectURL.mock.calls[0] as unknown[])[0] as Blob)
      expect(entries.map((e) => e.name)).toEqual(['01 Drums - Sam.wav', '02 Bass - Kai.flac', 'Lyrics.txt'])
    }

    it('builds the zip in memory when the picker fails for another reason than closing it', async () => {
      fakeDisk({ pickerError: new DOMException('Not allowed', 'SecurityError') })
      fakeApi(ALL_FILES)
      expect(await saveAll(FILES, 'Dm87 v5.zip')).toEqual({ ok: true })
      await savedThroughAnchor()
    })

    it('builds the zip in memory when the picked file can’t be written, removing the empty file the picker made', async () => {
      const { disk } = fakeDisk({ writableError: new DOMException('Not allowed', 'NotAllowedError') })
      fakeApi(ALL_FILES)
      expect(await saveAll(FILES, 'Dm87 v5.zip')).toEqual({ ok: true })
      expect(disk.removed).toBe(true)
      await savedThroughAnchor()
    })

    it('names the zip and throws the file away when the disk refuses its end', async () => {
      const { disk } = fakeDisk({ closeError: new DOMException('Disk full', 'QuotaExceededError') })
      fakeApi(ALL_FILES)
      expect(await saveAll(FILES, 'Dm87 v5.zip')).toEqual({ ok: false, failed: 'Dm87 v5.zip' })
      expect(disk).toMatchObject({ aborted: true, removed: true, closed: false })
      expect(click).not.toHaveBeenCalled()
    })

    it('never deletes a file the listener picked to replace, when cancelled', async () => {
      const ctl = new AbortController()
      const { disk } = fakeDisk({ existing: 'last week’s mixes' })
      fakeApi({
        [`GET ${BUCKET}/drums`]: () => {
          setTimeout(() => ctl.abort(), 0)
          return new Promise<Reply>(() => {})
        },
      })
      expect(await saveAll(FILES, 'Dm87 v5.zip', { signal: ctl.signal })).toEqual({ ok: false, cancelled: true })
      expect(disk).toMatchObject({ aborted: true, removed: false, closed: false })
    })

    it('throws away the half-written file when cancelled or when a file fails', async () => {
      const ctl = new AbortController()
      const cancelledDisk = fakeDisk().disk
      fakeApi({
        [`GET ${BUCKET}/drums`]: { status: 200, body: 'DRUMS' },
        [`GET ${BUCKET}/bass`]: () => {
          setTimeout(() => ctl.abort(), 0)
          return new Promise<Reply>(() => {})
        },
      })
      expect(await saveAll(FILES, 'Dm87 v5.zip', { signal: ctl.signal })).toEqual({ ok: false, cancelled: true })
      expect(cancelledDisk).toMatchObject({ aborted: true, removed: true, closed: false })

      const failedDisk = fakeDisk().disk
      fakeApi({
        [`GET ${BUCKET}/drums`]: { status: 200, body: 'DRUMS' },
        [`GET ${BUCKET}/bass`]: { status: 403, body: 'Request has expired' },
      })
      expect(await saveAll(FILES, 'Dm87 v5.zip')).toEqual({ ok: false, failed: '02 Bass - Kai.flac' })
      expect(failedDisk).toMatchObject({ aborted: true, removed: true, closed: false })
    })
  })
})
