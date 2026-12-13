// The outline backfill: a dry run counts and writes nothing, --apply fills in
// every ready audio recording without an outline, a rerun changes nothing,
// and failures are counted without printing what failed. A local HTTP server
// stands in for the presigned playback URLs; the decoder is a fake, except in
// the ffmpeg adapter's own test, which fakes the spawned process instead.
import { EventEmitter } from 'node:events'
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import { PassThrough } from 'node:stream'
import { S3Client } from '@aws-sdk/client-s3'
import { encodeOutline, isOutline, outlineFromChannels } from '@exquisite-chorus/shared/outline'
import { Types } from 'mongoose'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Recording, type RecordingFields } from '../src/recordings/recording.model.js'
import { backfillOutlines, ffmpegDecoder, missingSettings, type Decoder } from '../src/scripts/backfillOutlines.js'
import { s3Storage, type Storage } from '../src/storage/s3.js'

let server: http.Server
let storage: Storage
/** Object keys the stand-in answers with 500. */
let failingKeys = new Set<string>()

beforeAll(async () => {
  // Answers every presigned GET with the object's key as its bytes, so a decoder can tell files apart.
  server = http.createServer((req, res) => {
    const key = decodeURIComponent(new URL(req.url!, 'http://x').pathname.replace(/^\/chorus-audio\//, ''))
    if (failingKeys.has(key)) res.writeHead(500).end()
    else res.writeHead(200).end(key)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const s3 = new S3Client({
    region: 'us-east-2',
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  })
  storage = s3Storage(s3, 'chorus-audio')
  await Recording.init()
})

afterAll(() => {
  server.close()
})

beforeEach(() => {
  failingKeys = new Set()
})

const EXISTING = encodeOutline(new Uint8Array(256).fill(77))
const LEVELS = Uint8Array.from({ length: 256 }, (_, i) => i)

function recording(extra: Partial<RecordingFields> = {}) {
  const owner = new Types.ObjectId()
  const uuid = new Types.ObjectId().toHexString()
  return Recording.create({
    owner,
    kind: 'audio',
    status: 'ready',
    pendingKey: `pending/${String(owner)}/${uuid}`,
    key: `audio/${String(owner)}/${uuid}`,
    contentType: 'audio/flac',
    ...extra,
  })
}

/** Three to fill (one saved before kinds existed), one already filled, and four never touched. */
async function site() {
  const toFill = [await recording(), await recording({ kind: undefined }), await recording({ contentType: 'audio/webm' })]
  const filled = await recording({ outline: EXISTING })
  const others = [
    await recording({ kind: 'midi', contentType: 'audio/midi' }),
    await recording({ status: 'pending', key: undefined }),
    await recording({ status: 'deleting' }),
    await recording({ status: 'rejected', key: undefined }),
  ]
  return { toFill, filled, others }
}

/** A decoder that returns LEVELS and records the bytes of every file it was given. */
function fakeDecoder(decode?: (bytes: string) => Promise<Uint8Array>) {
  const seen: string[] = []
  const decoder: Decoder = {
    check: vi.fn(async () => {}),
    decode: vi.fn(async (file: string) => {
      const bytes = await readFile(file, 'utf8')
      seen.push(bytes)
      return decode ? decode(bytes) : LEVELS
    }),
  }
  return { decoder, seen }
}

async function outlines() {
  return Recording.find({}, { outline: 1 }).sort({ _id: 1 }).lean()
}

function run(mode: 'dry-run' | 'apply', decoder: Decoder) {
  const lines: string[] = []
  return backfillOutlines({ mode, storage, decoder, log: (line) => lines.push(line) }).then((report) => ({ report, lines }))
}

describe('backfillOutlines', () => {
  it('counts on a dry run, checks the decoder runs, and changes nothing', async () => {
    await site()
    const before = await outlines()
    const { decoder } = fakeDecoder()
    const { report, lines } = await run('dry-run', decoder)
    expect(report).toMatchObject({ toFill: 3, alreadyHave: 1, filled: 0, failed: 0 })
    expect(lines.join('\n')).toMatch(/3 to fill, 1 already have one/)
    expect(decoder.check).toHaveBeenCalled()
    expect(decoder.decode).not.toHaveBeenCalled()
    expect(await outlines()).toEqual(before)
  })

  it('fills in exactly the ready audio recordings without one, from their stored files', async () => {
    const { toFill, filled, others } = await site()
    const { decoder, seen } = fakeDecoder()
    const { report } = await run('apply', decoder)
    expect(report).toMatchObject({ toFill: 3, alreadyHave: 1, filled: 3, skipped: 0, failed: 0 })
    expect(seen.sort()).toEqual(toFill.map((rec) => rec.key).sort())
    for (const rec of toFill) {
      const outline = (await Recording.findById(rec._id).lean())!.outline
      expect(isOutline(outline)).toBe(true)
      expect(outline).toBe(encodeOutline(LEVELS))
    }
    expect((await Recording.findById(filled._id).lean())!.outline).toBe(EXISTING)
    for (const rec of others) expect((await Recording.findById(rec._id).lean())!.outline).toBeUndefined()
  })

  it('finds nothing to do when run again', async () => {
    await site()
    await run('apply', fakeDecoder().decoder)
    const before = await outlines()
    const { decoder } = fakeDecoder()
    const { report } = await run('apply', decoder)
    expect(report).toMatchObject({ toFill: 0, alreadyHave: 4, filled: 0 })
    expect(decoder.decode).not.toHaveBeenCalled()
    expect(await outlines()).toEqual(before)
  })

  it('counts a file that fails to download or decode, leaves it blank and fills the rest', async () => {
    const { toFill } = await site()
    failingKeys.add(toFill[0].key!)
    const { decoder } = fakeDecoder(async (bytes) => {
      if (bytes === toFill[1].key) throw new Error(`ffmpeg could not read ${os.tmpdir()}/x`)
      return LEVELS
    })
    const { report, lines } = await run('apply', decoder)
    expect(report).toMatchObject({ filled: 1, failed: 2 })
    expect((await Recording.findById(toFill[0]._id).lean())!.outline).toBeUndefined()
    expect((await Recording.findById(toFill[1]._id).lean())!.outline).toBeUndefined()
    expect((await Recording.findById(toFill[2]._id).lean())!.outline).toBe(encodeOutline(LEVELS))

    // Only counts: no ids, keys, file names, temporary paths or links.
    const output = lines.join('\n')
    for (const rec of toFill) {
      expect(output).not.toContain(String(rec._id))
      expect(output).not.toContain(rec.key!)
    }
    expect(output).not.toMatch(/audio\/|https?:|tmp|temp/i)
    expect(output).toMatch(/2 failed/)
  })

  it('leaves alone a recording given an outline while the backfill ran', async () => {
    const { toFill } = await site()
    const { decoder } = fakeDecoder(async (bytes) => {
      if (bytes === toFill[2].key) await Recording.updateOne({ _id: toFill[2]._id }, { outline: EXISTING })
      return LEVELS
    })
    const { report } = await run('apply', decoder)
    expect(report).toMatchObject({ filled: 2, skipped: 1, failed: 0 })
    expect((await Recording.findById(toFill[2]._id).lean())!.outline).toBe(EXISTING)
  })

  it('leaves alone a recording its owner started deleting while the backfill ran', async () => {
    const { toFill } = await site()
    const { decoder } = fakeDecoder(async (bytes) => {
      if (bytes === toFill[0].key) await Recording.updateOne({ _id: toFill[0]._id }, { status: 'deleting' })
      return LEVELS
    })
    const { report } = await run('apply', decoder)
    expect(report).toMatchObject({ filled: 2, skipped: 1, failed: 0 })
    expect((await Recording.findById(toFill[0]._id).lean())!.outline).toBeUndefined()
  })

  it('stops before changing anything when the decoder will not run', async () => {
    await site()
    const { decoder } = fakeDecoder()
    decoder.check = vi.fn(async () => {
      throw new Error('spawn ffmpeg ENOENT')
    })
    await expect(run('apply', decoder)).rejects.toThrow(/ffmpeg/)
    expect(decoder.decode).not.toHaveBeenCalled()
  })

  it('names missing settings without their values', () => {
    expect(missingSettings({ MONGODB_URI: 'mongodb://user:secret@host', S3_BUCKET: ' ' })).toEqual([
      'S3_BUCKET',
      'AWS_REGION',
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
    ])
  })
})

describe('ffmpegDecoder', () => {
  /** A spawned process whose stdout the test writes to, then closes with `code`. */
  function fakeSpawn(chunks: Buffer[], code: number) {
    const calls: { command: string; args: string[] }[] = []
    const spawn = (command: string, args: readonly string[]) => {
      calls.push({ command, args: [...args] })
      const child = Object.assign(new EventEmitter(), { stdout: new PassThrough() })
      child.stdout.on('end', () => setImmediate(() => child.emit('close', code)))
      queueMicrotask(() => {
        for (const chunk of chunks) child.stdout.write(chunk)
        child.stdout.end()
      })
      return child
    }
    return { spawn, calls }
  }

  it('averages the two channels ffmpeg streams, as the browser does, however the bytes are split', async () => {
    // ffmpeg's own mono mix sums channels at 1/sqrt(2), not the browser's average, so the
    // decoder asks for two channels (a mono file comes out twice) and averages them itself.
    const left = Float32Array.from({ length: 4000 }, (_, i) => (i < 2000 ? 0 : Math.sin(i / 3) * 0.5))
    const right = Float32Array.from({ length: 4000 }, (_, i) => (i < 3000 ? 0 : Math.sin(i / 5) * 0.9))
    const interleaved = new Float32Array(8000)
    left.forEach((v, i) => (interleaved[2 * i] = v))
    right.forEach((v, i) => (interleaved[2 * i + 1] = v))
    const bytes = Buffer.from(interleaved.buffer)
    // Split mid-sample and mid-frame so chunks don't line up with the 8-byte frames.
    const chunks = [bytes.subarray(0, 3), bytes.subarray(3, 5001), bytes.subarray(5001, 5004), bytes.subarray(5004)]
    const { spawn, calls } = fakeSpawn(chunks, 0)
    const levels = await ffmpegDecoder(spawn as never).decode('in.flac')
    expect(levels).toEqual(outlineFromChannels([left, right]))
    expect(calls[0].command).toBe('ffmpeg')
    expect(calls[0].args).toEqual(expect.arrayContaining(['-i', 'in.flac', '-ac', '2', '-f', 'f32le', 'pipe:1']))
  })

  it('rejects when ffmpeg exits with an error', async () => {
    const { spawn } = fakeSpawn([], 1)
    await expect(ffmpegDecoder(spawn as never).decode('in.flac')).rejects.toThrow()
  })
})
