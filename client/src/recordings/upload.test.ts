import { encodeOutline, outlineFromChannels } from '@exquisite-chorus/shared/outline'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { envelope, fakeApi, type Reply, type Routes } from '../test/fakeApi.ts'
import { fakeBuffer, FakeXHR, installMedia } from '../test/fakeMedia.ts'
import {
  AttachmentUploadError,
  checkAttachmentFile,
  checkAudioFile,
  EMPTY_FILE,
  measureDuration,
  NOT_AUDIO,
  pickAudio,
  pickSaved,
  postToS3,
  SESSION_EXPIRED,
  TOO_LARGE,
  UNREADABLE,
  UPLOAD_FAILED,
  uploadAttachments,
} from './upload.ts'

const XHR = FakeXHR as unknown as typeof XMLHttpRequest
const TARGET = {
  url: 'https://bucket.s3.example.com/',
  fields: { key: 'pending/u1/abc', 'Content-Type': 'audio/webm', Policy: 'p', 'X-Amz-Signature': 's' },
}
const READY = {
  id: 'r1',
  ownerId: 'u1',
  status: 'ready',
  contentType: 'audio/webm',
  size: 10,
  durationMs: 3200,
  createdAt: '2026-11-14T12:00:00.000Z',
}

beforeEach(() => {
  FakeXHR.instances = []
  FakeXHR.statuses = []
})

/** A minimal hand-built WAV header with no samples: enough for the format check. */
const WAV_HEAD = new TextEncoder().encode('RIFF$\u0000\u0000\u0000WAVEfmt ')

/** A Standard MIDI File: the MThd header, then one MTrk with a middle C on and off and the end of track. */
const MIDI = new Uint8Array([
  ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 0x60],
  ...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 12],
  ...[0, 0x90, 0x3c, 0x40, 0x60, 0x80, 0x3c, 0x40, 0, 0xff, 0x2f, 0],
])
/** The first bytes of a PNG image. */
const PNG_HEAD = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52])
const LYRICS = 'Verse one\nLa la la, the night is young\n'

/** A picked file; `size` makes it report that many bytes without allocating them. */
function picked(contents: BlobPart, name: string, type: string, size?: number): File {
  const file = new File([contents], name, { type })
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size })
  return file
}

describe('checkAudioFile', () => {
  it('refuses non-audio types without reading the file', async () => {
    const video = picked(WAV_HEAD, 'clip.mp4', 'video/mp4')
    const slice = vi.spyOn(video, 'slice')
    expect(await checkAudioFile(video)).toBe(NOT_AUDIO)
    expect(await checkAudioFile(picked(WAV_HEAD, 'untyped', ''))).toBe(NOT_AUDIO)
    expect(slice).not.toHaveBeenCalled()
  })

  it('refuses files over 100 MB and empty files', async () => {
    expect(await checkAudioFile(picked(WAV_HEAD, 'huge.wav', 'audio/wav', 100 * 1024 * 1024 + 1))).toBe(TOO_LARGE)
    expect(TOO_LARGE).toBe('That file is over 100 MB. Pick a smaller one.')
    expect(await checkAudioFile(picked('', 'empty.wav', 'audio/wav'))).toBe(EMPTY_FILE)
  })

  it('refuses an audio-typed file whose contents are not audio', async () => {
    expect(await checkAudioFile(picked(PNG_HEAD, 'notaudio.wav', 'audio/wav'))).toBe(NOT_AUDIO)
  })

  it('points MIDI and text files to the MIDI and text picker', async () => {
    expect(await checkAudioFile(picked(MIDI, 'bass.mid', 'audio/midi'))).toBe(
      'That’s a MIDI file. Add it under MIDI and text files instead.',
    )
    expect(await checkAudioFile(picked(MIDI, 'bass.mid', ''))).toBe('That’s a MIDI file. Add it under MIDI and text files instead.')
    const textPointer = 'That’s a text file. Add it under MIDI and text files instead.'
    expect(await checkAudioFile(picked(LYRICS, 'lyrics.txt', 'text/plain'))).toBe(textPointer)
    expect(await checkAudioFile(picked('hello, this is not audio', 'notaudio.wav', 'audio/wav'))).toBe(textPointer)
  })

  it('says so when the picked file can no longer be read', async () => {
    const gone = picked(WAV_HEAD, 'moved.wav', 'audio/wav')
    vi.spyOn(gone, 'slice').mockReturnValue({ arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')) } as unknown as Blob)
    expect(await checkAudioFile(gone)).toBe(UNREADABLE)
  })

  it('accepts an audio header up to 100 MB', async () => {
    expect(await checkAudioFile(picked(WAV_HEAD, 'take.wav', 'audio/wav'))).toBeNull()
    expect(await checkAudioFile(picked(WAV_HEAD, 'max.wav', 'audio/wav', 100 * 1024 * 1024))).toBeNull()
  })
})

describe('checkAttachmentFile', () => {
  it('accepts a MIDI file and a plain text file by their contents', async () => {
    expect(await checkAttachmentFile(picked(MIDI, 'bass.mid', 'audio/midi'))).toEqual({ kind: 'midi' })
    expect(await checkAttachmentFile(picked(MIDI, 'Bass Line.MIDI', ''))).toEqual({ kind: 'midi' })
    expect(await checkAttachmentFile(picked(LYRICS, 'lyrics.txt', 'text/plain'))).toEqual({ kind: 'text' })
  })

  it('refuses a file whose name and contents disagree, naming what was expected', async () => {
    expect(await checkAttachmentFile(picked(PNG_HEAD, 'photo.mid', 'audio/midi'))).toEqual({ error: 'That isn’t a MIDI file.' })
    expect(await checkAttachmentFile(picked(new Uint8Array([0, 1, 2, 0xff, 0xfe]), 'data.txt', 'text/plain'))).toEqual({
      error: 'Text files must be plain UTF-8 text up to 100 KB.',
    })
  })

  it('refuses other files with the kinds it takes', async () => {
    expect(await checkAttachmentFile(picked(WAV_HEAD, 'take.wav', 'audio/wav'))).toEqual({
      error: 'Pick a MIDI (.mid) or text (.txt) file.',
    })
  })

  it('refuses files over the limit for their kind', async () => {
    expect(await checkAttachmentFile(picked(MIDI, 'long.mid', 'audio/midi', 2 * 1024 * 1024))).toEqual({
      error: 'That MIDI file is over 1 MB.',
    })
    expect(await checkAttachmentFile(picked(MIDI, 'max.mid', 'audio/midi', 1024 * 1024))).toEqual({ kind: 'midi' })
    expect(await checkAttachmentFile(picked(LYRICS, 'long.txt', 'text/plain', 100 * 1024 + 1))).toEqual({
      error: 'Text files must be plain UTF-8 text up to 100 KB.',
    })
  })

  it('refuses empty and unreadable files', async () => {
    expect(await checkAttachmentFile(picked('', 'empty.txt', 'text/plain'))).toEqual({ error: EMPTY_FILE })
    const gone = picked(MIDI, 'moved.mid', 'audio/midi')
    vi.spyOn(gone, 'slice').mockReturnValue({ arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')) } as unknown as Blob)
    expect(await checkAttachmentFile(gone)).toEqual({ error: UNREADABLE })
  })
})

describe('postToS3', () => {
  it('posts every field in order and the file last, reporting progress', async () => {
    const onProgress = vi.fn()
    const blob = new Blob(['abc'], { type: 'audio/webm' })

    await postToS3(TARGET, blob, { onProgress, XHR })

    const xhr = FakeXHR.instances[0]
    expect(xhr.method).toBe('POST')
    expect(xhr.url).toBe(TARGET.url)
    const names = [...xhr.body!.keys()]
    expect(names).toEqual(['key', 'Content-Type', 'Policy', 'X-Amz-Signature', 'file'])
    expect(xhr.body!.get('Content-Type')).toBe('audio/webm')
    expect(onProgress.mock.calls.map(([p]) => p)).toEqual([50, 100])
  })

  it('rejects when S3 refuses the upload or the network fails', async () => {
    FakeXHR.statuses = [403, 0]
    const blob = new Blob(['abc'], { type: 'audio/webm' })
    await expect(postToS3(TARGET, blob, { XHR })).rejects.toThrow()
    await expect(postToS3(TARGET, blob, { XHR })).rejects.toThrow()
  })

  it('sets a size-scaled timeout and rejects when the upload stalls', async () => {
    FakeXHR.statuses = [-1]
    const blob = new Blob([new Uint8Array(2 * 1024 * 1024)], { type: 'audio/webm' })
    await expect(postToS3(TARGET, blob, { XHR })).rejects.toThrow(UPLOAD_FAILED)
    // 120 s base plus 30 s per MB.
    expect(FakeXHR.instances[0].timeout).toBe(180_000)
  })
})

describe('measureDuration', () => {
  function fakeAudio(duration: number, event = 'loadedmetadata') {
    const audio = new EventTarget() as EventTarget & { src: string; preload: string; duration: number; load: () => void }
    audio.duration = duration
    audio.load = () => queueMicrotask(() => audio.dispatchEvent(new Event(event)))
    return audio as unknown as HTMLAudioElement
  }
  const urls = { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }
  const blob = new Blob(['abc'], { type: 'audio/mpeg' })

  it('reads the duration from metadata without decoding', async () => {
    const decode = vi.fn()
    expect(await measureDuration(blob, { ...urls, createAudio: () => fakeAudio(3.2004), decode })).toBe(3200)
    expect(decode).not.toHaveBeenCalled()
  })

  it('falls back to decoding when metadata reports Infinity', async () => {
    const decode = vi.fn().mockResolvedValue(4.5)
    expect(await measureDuration(blob, { ...urls, createAudio: () => fakeAudio(Infinity), decode })).toBe(4500)
  })

  it('gives up quietly when decoding fails too', async () => {
    const decode = vi.fn().mockRejectedValue(new Error('bad'))
    expect(await measureDuration(blob, { ...urls, createAudio: () => fakeAudio(NaN, 'error'), decode })).toBeUndefined()
  })
})

describe('uploadAttachments', () => {
  const files = [
    { file: picked(MIDI, 'bass.mid', 'audio/midi'), kind: 'midi' as const },
    { file: picked(LYRICS, 'lyrics.txt', 'text/plain'), kind: 'text' as const },
    { file: picked(MIDI, 'keys.mid', ''), kind: 'midi' as const },
  ]

  /** Presigns a1, a2, … in turn; each confirm answers from `confirms`, else 200. */
  function attachmentApi(confirms: Record<string, Reply[]> = {}) {
    let created = 0
    const routes: Routes = {
      'POST /api/recordings': () => envelope(201, 'Upload URL created', { recordingId: `a${++created}`, ...TARGET }),
    }
    for (const id of ['a1', 'a2', 'a3', 'a4']) {
      const replies = [...(confirms[id] ?? [])]
      routes[`POST /api/recordings/${id}/confirm`] = () => replies.shift() ?? envelope(200, 'OK', { ...READY, id })
    }
    return fakeApi(routes)
  }
  const created = (fetch: ReturnType<typeof fakeApi>['fetch']) =>
    fetch.mock.calls.filter(([input]) => String(input) === '/api/recordings').map(([, init]) => JSON.parse(String(init?.body)))

  it('uploads each file in order with its kind, reporting which file and how far', async () => {
    const { fetch } = attachmentApi()
    const onProgress = vi.fn()

    expect(await uploadAttachments(files, undefined, { XHR, onProgress })).toEqual(['a1', 'a2', 'a3'])

    expect(created(fetch)).toEqual([
      expect.objectContaining({ kind: 'midi', name: 'bass.mid', size: MIDI.length }),
      expect.objectContaining({ kind: 'text', name: 'lyrics.txt', size: new TextEncoder().encode(LYRICS).length }),
      expect.objectContaining({ kind: 'midi', name: 'keys.mid', size: MIDI.length }),
    ])
    const confirmBodies = fetch.mock.calls.filter(([input]) => String(input).endsWith('/confirm')).map(([, init]) => JSON.parse(String(init?.body)))
    expect(confirmBodies).toEqual([{}, {}, {}])
    expect(onProgress).toHaveBeenCalledWith({ index: 1, count: 3, percent: 50 })
    expect(onProgress.mock.calls.map(([p]) => `${p.index + 1}/${p.count} ${p.percent}%`)).toEqual([
      '1/3 0%',
      '1/3 50%',
      '1/3 100%',
      '2/3 0%',
      '2/3 50%',
      '2/3 100%',
      '3/3 0%',
      '3/3 50%',
      '3/3 100%',
    ])
  })

  it('resumes a failed confirm at that file without uploading earlier files again', async () => {
    const { fetch } = attachmentApi({ a2: [envelope(500, 'Saving failed on the server')] })

    const err = await uploadAttachments(files, undefined, { XHR }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(AttachmentUploadError)
    expect((err as AttachmentUploadError).message).toBe('Saving failed on the server')
    expect((err as AttachmentUploadError).sessionExpired).toBe(false)
    expect(created(fetch)).toHaveLength(2)
    expect(FakeXHR.instances).toHaveLength(2)

    fetch.mockClear()
    FakeXHR.instances = []
    const onProgress = vi.fn()
    const ids = await uploadAttachments(files, (err as AttachmentUploadError).resume, { XHR, onProgress })

    expect(ids).toEqual(['a1', 'a2', 'a3'])
    expect(fetch.mock.calls.map(([input]) => String(input))).toEqual([
      '/api/recordings/a2/confirm',
      '/api/recordings',
      '/api/recordings/a3/confirm',
    ])
    expect(FakeXHR.instances).toHaveLength(1)
    expect(onProgress.mock.calls[0][0]).toEqual({ index: 1, count: 3, percent: 100 })
  })

  it('keeps the resume point when the session expires mid-upload', async () => {
    const { fetch, routes } = attachmentApi()
    routes['POST /api/recordings/a2/confirm'] = envelope(401, 'Not signed in')

    const err = await uploadAttachments(files, undefined, { XHR }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(AttachmentUploadError)
    expect((err as AttachmentUploadError).message).toBe(SESSION_EXPIRED)
    expect((err as AttachmentUploadError).sessionExpired).toBe(true)

    routes['POST /api/recordings/a2/confirm'] = envelope(200, 'OK', { ...READY, id: 'a2' })
    fetch.mockClear()
    expect(await uploadAttachments(files, (err as AttachmentUploadError).resume, { XHR })).toEqual(['a1', 'a2', 'a3'])
    expect(created(fetch)).toHaveLength(1)
  })

  it('flags an expired session when presigning answers 401, without uploading', async () => {
    fakeApi({ 'POST /api/recordings': envelope(401, 'Not signed in') })
    const err = await uploadAttachments(files, undefined, { XHR }).catch((e: unknown) => e)
    expect((err as AttachmentUploadError).message).toBe(SESSION_EXPIRED)
    expect((err as AttachmentUploadError).sessionExpired).toBe(true)
    expect((err as AttachmentUploadError).resume).toEqual({ confirmed: [], next: { step: 'upload' } })
    expect(FakeXHR.instances).toHaveLength(0)
  })

  it('starts a file over when confirm rejects its upload (422) or finds it cleaned up (404)', async () => {
    attachmentApi({ a1: [envelope(422, 'The upload did not match')] })
    const rejected = await uploadAttachments(files, undefined, { XHR }).catch((e: unknown) => e)
    expect((rejected as AttachmentUploadError).message).toBe('The upload did not match')
    expect((rejected as AttachmentUploadError).sessionExpired).toBe(false)
    expect((rejected as AttachmentUploadError).resume).toEqual({ confirmed: [], next: { step: 'upload' } })

    attachmentApi({ a1: [envelope(404, 'Recording not found')] })
    const gone = await uploadAttachments(files, { confirmed: [], next: { step: 'confirm', recordingId: 'a1' } }, { XHR }).catch(
      (e: unknown) => e,
    )
    expect((gone as AttachmentUploadError).resume).toEqual({ confirmed: [], next: { step: 'upload' } })
  })

  it('uploads a file again when its S3 upload failed', async () => {
    const { fetch } = attachmentApi()
    FakeXHR.statuses = [204, 500]

    const err = await uploadAttachments(files, undefined, { XHR }).catch((e: unknown) => e)
    expect((err as AttachmentUploadError).message).toBe(UPLOAD_FAILED)

    fetch.mockClear()
    expect(await uploadAttachments(files, (err as AttachmentUploadError).resume, { XHR })).toEqual(['a1', 'a3', 'a4'])
    expect(created(fetch).map((body) => body.name)).toEqual(['lyrics.txt', 'keys.mid'])
  })
})

describe('uploading stems', () => {
  const stem = (name: string, durationMs: number) => ({
    file: picked(WAV_HEAD, name, 'audio/wav'),
    kind: 'audio' as const,
    contentType: 'audio/wav',
    durationMs,
    labels: ['Bass' as const],
  })
  const stems = [stem('drums.wav', 180_000), stem('bass.wav', 179_500), stem('keys.wav', 120_000)]

  function stemApi() {
    let created = 0
    const routes: Routes = {
      'POST /api/recordings': () => envelope(201, 'Upload URL created', { recordingId: `s${++created}`, ...TARGET }),
    }
    for (const id of ['s1', 's2', 's3', 's4']) routes[`POST /api/recordings/${id}/confirm`] = envelope(200, 'OK', { ...READY, id })
    return fakeApi(routes)
  }
  const bodiesOf = (fetch: ReturnType<typeof fakeApi>['fetch'], match: (url: string) => boolean) =>
    fetch.mock.calls.filter(([input]) => match(String(input))).map(([, init]) => JSON.parse(String(init?.body)))

  it('presigns each stem as audio with its own type and name, and confirms it with its measured length', async () => {
    const { fetch } = stemApi()

    expect(await uploadAttachments(stems, undefined, { XHR })).toEqual(['s1', 's2', 's3'])

    expect(bodiesOf(fetch, (url) => url === '/api/recordings')).toEqual([
      { contentType: 'audio/wav', size: WAV_HEAD.length, name: 'drums.wav' },
      { contentType: 'audio/wav', size: WAV_HEAD.length, name: 'bass.wav' },
      { contentType: 'audio/wav', size: WAV_HEAD.length, name: 'keys.wav' },
    ])
    expect(bodiesOf(fetch, (url) => url.endsWith('/confirm'))).toEqual([
      { durationMs: 180_000 },
      { durationMs: 179_500 },
      { durationMs: 120_000 },
    ])
  })

  it('resumes a failed second stem from the second, keeping the first stem’s recording', async () => {
    const { fetch } = stemApi()
    FakeXHR.statuses = [204, 500]

    const err = await uploadAttachments(stems, undefined, { XHR }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(AttachmentUploadError)
    expect((err as AttachmentUploadError).resume).toEqual({ confirmed: ['s1'], next: { step: 'upload' } })

    fetch.mockClear()
    expect(await uploadAttachments(stems, (err as AttachmentUploadError).resume, { XHR })).toEqual(['s1', 's3', 's4'])
    expect(bodiesOf(fetch, (url) => url === '/api/recordings').map((body) => body.name)).toEqual(['bass.wav', 'keys.wav'])
  })

  it('confirms audio with its length and outline, and MIDI with neither, resending the outline on a retried confirm', async () => {
    const outline = encodeOutline(new Uint8Array(256).fill(7))
    const files = [
      { ...stem('drums.wav', 180_000), outline },
      { file: picked(MIDI, 'bass.mid', 'audio/midi'), kind: 'midi' as const },
    ]
    const { fetch, routes } = stemApi()
    const replies = [envelope(500, 'Server error')]
    routes['POST /api/recordings/s1/confirm'] = () => replies.shift() ?? envelope(200, 'OK', { ...READY, id: 's1' })

    const err = await uploadAttachments(files, undefined, { XHR }).catch((e: unknown) => e)
    expect((err as AttachmentUploadError).resume).toEqual({ confirmed: [], next: { step: 'confirm', recordingId: 's1' } })
    expect(await uploadAttachments(files, (err as AttachmentUploadError).resume, { XHR })).toEqual(['s1', 's2'])

    expect(bodiesOf(fetch, (url) => url.endsWith('/confirm'))).toEqual([
      { durationMs: 180_000, outline },
      { durationMs: 180_000, outline },
      {},
    ])
  })

  it('flags the daily limit on a later stem and keeps the stems already sent', async () => {
    const { routes } = stemApi()
    let presigns = 0
    routes['POST /api/recordings'] = () =>
      ++presigns === 1
        ? envelope(201, 'Upload URL created', { recordingId: 's1', ...TARGET })
        : envelope(429, 'You can upload more tomorrow')

    const err = await uploadAttachments(stems, undefined, { XHR }).catch((e: unknown) => e)

    expect((err as AttachmentUploadError).dailyLimit).toBe(true)
    expect((err as AttachmentUploadError).message).toBe('You can upload more tomorrow')
    expect((err as AttachmentUploadError).resume.confirmed).toEqual(['s1'])
  })
})

describe('pickAudio', () => {
  let media: ReturnType<typeof installMedia>
  beforeEach(() => {
    media = installMedia({ durationSeconds: 61.5 })
  })
  afterEach(() => media.restore())

  /** Two seconds of a quiet start then a loud end, in two channels. */
  const SAMPLES = [
    [0, 0, 0, 0.5, -0.9, 0.7],
    [0, 0, 0.001, 0.5, -0.8, 0.6],
  ]
  const outlineOf = (channels: number[][]) => encodeOutline(outlineFromChannels(channels.map((c) => Float32Array.from(c))))

  /** A decoder whose calls wait until the test settles them, in order. */
  function heldDecoder() {
    const calls: { resolve: (buffer: AudioBuffer) => void; reject: (err: Error) => void }[] = []
    const decodeAudio = vi.fn(
      () => new Promise<AudioBuffer>((resolve, reject) => calls.push({ resolve, reject })),
    )
    return { decodeAudio, calls }
  }

  /** A picked WAV whose full read (not the header checks, which slice it) is spied on. */
  function spiedFile(name: string) {
    const file = picked(WAV_HEAD, name, 'audio/wav')
    const read = vi.spyOn(file, 'arrayBuffer')
    return { file, read }
  }

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('checks a picked audio file and measures its length, upload type and outline', async () => {
    const file = picked(WAV_HEAD, 'drums.wav', 'audio/wav')
    const decodeAudio = vi.fn(async () => fakeBuffer(SAMPLES, 2))
    expect(await pickAudio(file, { decodeAudio })).toEqual({
      file,
      kind: 'audio',
      contentType: 'audio/wav',
      durationMs: 61_500,
      outline: outlineOf(SAMPLES),
    })
    expect(decodeAudio).toHaveBeenCalledTimes(1)
  })

  it('decodes with an offline Web Audio context by default, and goes without an outline where there is none', async () => {
    const file = picked(WAV_HEAD, 'drums.wav', 'audio/wav')
    expect(await pickAudio(file)).not.toHaveProperty('outline')

    const decodeAudioData = vi.fn(async () => fakeBuffer(SAMPLES, 2))
    vi.stubGlobal(
      'OfflineAudioContext',
      vi.fn(function () {
        return { decodeAudioData }
      }),
    )
    expect(await pickAudio(file)).toMatchObject({ durationMs: 61_500, outline: outlineOf(SAMPLES) })
    expect(decodeAudioData).toHaveBeenCalledTimes(1)
  })

  it('still picks a file the browser cannot decode, with its length and no outline', async () => {
    const file = picked(WAV_HEAD, 'drums.wav', 'audio/wav')
    const decodeAudio = vi.fn(async () => {
      throw new Error('EncodingError')
    })
    expect(await pickAudio(file, { decodeAudio })).toEqual({ file, kind: 'audio', contentType: 'audio/wav', durationMs: 61_500 })
  })

  it('still picks a file with neither a metadata length nor a working decode', async () => {
    media.restore()
    media = installMedia({ durationSeconds: Infinity })
    const decodeAudio = vi.fn(async () => {
      throw new Error('EncodingError')
    })
    const file = picked(WAV_HEAD, 'take.wav', 'audio/wav')
    expect(await pickAudio(file, { decodeAudio })).toEqual({ file, kind: 'audio', contentType: 'audio/wav' })
  })

  it('takes both length and outline from one decode when metadata has no length', async () => {
    media.restore()
    media = installMedia({ durationSeconds: Infinity })
    const decodeAudio = vi.fn(async () => fakeBuffer(SAMPLES, 4.25))
    const result = await pickAudio(picked(WAV_HEAD, 'take.wav', 'audio/wav'), { decodeAudio })
    expect(result).toMatchObject({ durationMs: 4250, outline: outlineOf(SAMPLES) })
    expect(decodeAudio).toHaveBeenCalledTimes(1)
  })

  it('reads and decodes picked files one at a time, a failure not blocking the next', async () => {
    const { decodeAudio, calls } = heldDecoder()
    const first = spiedFile('drums.wav')
    const second = spiedFile('bass.wav')
    const picks = [pickAudio(first.file, { decodeAudio }), pickAudio(second.file, { decodeAudio })]

    await flush()
    expect(first.read).toHaveBeenCalledTimes(1)
    expect(second.read).not.toHaveBeenCalled()

    calls[0].reject(new Error('EncodingError'))
    await flush()
    expect(second.read).toHaveBeenCalledTimes(1)
    calls[1].resolve(fakeBuffer(SAMPLES, 2))

    const [a, b] = await Promise.all(picks)
    expect(a).not.toHaveProperty('outline')
    expect(b).toMatchObject({ outline: outlineOf(SAMPLES) })
  })

  it('keeps the next file waiting while a decode that outlived its timeout is still running', async () => {
    const { decodeAudio, calls } = heldDecoder()
    const first = spiedFile('drums.wav')
    const second = spiedFile('bass.wav')
    const deps = { decodeAudio, decodeTimeoutMs: 30 }
    const firstPick = pickAudio(first.file, deps)
    const secondPick = pickAudio(second.file, deps)

    // The first pick gives up on its outline after 30 ms, but its decode is still running.
    expect(await firstPick).not.toHaveProperty('outline')
    expect(second.read).not.toHaveBeenCalled()

    calls[0].resolve(fakeBuffer(SAMPLES, 2))
    await flush()
    expect(second.read).toHaveBeenCalledTimes(1)
    calls[1].resolve(fakeBuffer(SAMPLES, 2))
    expect(await secondPick).toMatchObject({ outline: outlineOf(SAMPLES) })
  })

  it('gives up on a decode that never settles, and the next file still decodes', async () => {
    const decodeAudio = vi
      .fn<(data: ArrayBuffer) => Promise<AudioBuffer>>()
      .mockReturnValueOnce(new Promise<AudioBuffer>(() => {}))
      .mockResolvedValueOnce(fakeBuffer(SAMPLES, 2))
    const deps = { decodeAudio, decodeTimeoutMs: 20 }
    const [stuck, next] = await Promise.all([
      pickAudio(picked(WAV_HEAD, 'drums.wav', 'audio/wav'), deps),
      pickAudio(picked(WAV_HEAD, 'bass.wav', 'audio/wav'), deps),
    ])
    expect(stuck).toMatchObject({ durationMs: 61_500 })
    expect(stuck).not.toHaveProperty('outline')
    expect(next).toMatchObject({ outline: outlineOf(SAMPLES) })
  })

  it('answers the same message as the audio check for a file it refuses', async () => {
    expect(await pickAudio(picked(MIDI, 'bass.mid', 'audio/midi'))).toEqual({
      error: 'That’s a MIDI file. Add it under MIDI and text files instead.',
    })
  })
})

afterEach(() => {
  FakeXHR.statuses = []
})

describe('saved recordings and saving', () => {
  const flacFile = () => new File(['fLaC-bytes'], 'shaker.flac', { type: 'audio/flac' })
  const upload = { file: flacFile(), kind: 'audio' as const, contentType: 'audio/flac' }
  const saved = pickSaved({ id: 's1', name: 'riff.flac', contentType: 'audio/flac', durationMs: 111_000, outline: null })

  function api() {
    return fakeApi({
      'POST /api/recordings': envelope(201, 'Upload URL created', { recordingId: 'r1', ...TARGET }),
      'POST /api/recordings/r1/confirm': envelope(200, 'OK', READY),
    })
  }
  const created = (fetch: ReturnType<typeof fakeApi>['fetch']) =>
    fetch.mock.calls.filter(([input]) => String(input) === '/api/recordings').map(([, init]) => JSON.parse(String(init?.body)))

  it('uploads only the picked file, passing the saved recording through, and returns both ids in order', async () => {
    const { fetch } = api()
    expect(await uploadAttachments([saved, upload], undefined, { XHR })).toEqual(['s1', 'r1'])
    expect(created(fetch)).toEqual([expect.objectContaining({ name: 'shaker.flac' })])
    expect(FakeXHR.instances).toHaveLength(1)
  })

  it('uploads nothing for a list of saved recordings only', async () => {
    const { fetch } = api()
    expect(await uploadAttachments([saved], undefined, { XHR })).toEqual(['s1'])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('asks the server to save each file when saving', async () => {
    const { fetch } = api()
    await uploadAttachments([upload], undefined, { XHR, save: true })
    expect(created(fetch)).toEqual([expect.objectContaining({ save: true, name: 'shaker.flac' })])
  })
})
