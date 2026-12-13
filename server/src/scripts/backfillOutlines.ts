// Adds a loudness outline (what a waveform draws) to every ready audio
// recording uploaded before the browser measured one. Each file is fetched
// through a short-lived playback link into a temporary file, decoded with the
// ffmpeg command-line tool, mixed to mono and reduced with the same shared
// code the browser uses, so both kinds of outline match.
//
// A dry run by default: it checks that ffmpeg runs and prints how many
// recordings it would fill in, writing nothing. --apply fills them in one at
// a time. Each write happens only if the recording still has no outline and
// is still ready, so running it again, or twice at once, never writes twice.
// A file that can't be fetched or decoded is counted and left without one
// (it draws as a plain lane), and the run exits non-zero. It needs S3 read
// and recording writes only, and prints counts only: never ids, keys, file
// names, temporary paths or links.
//
//   npm run backfill:outlines                                         dry run
//   npm run backfill:outlines -- --apply                              write
//   npm run backfill:outlines -- [--apply] --env-file .env.production use another env file
import { spawn as nodeSpawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'
import { pathToFileURL } from 'node:url'
import { createOutlineAccumulator, encodeOutline } from '@exquisite-chorus/shared/outline'
import { loadConfig } from '../config.js'
import { connectDb, disconnectDb } from '../db.js'
import { loadSeedEnvFile } from '../models/seed.js'
import { AUDIO_KIND, Recording } from '../recordings/recording.model.js'
import { createS3Client, s3Storage, type Storage } from '../storage/s3.js'

/** Settings the backfill needs, all of them for both modes, so the dry run finds a gap before --apply. */
const REQUIRED_SETTINGS = ['MONGODB_URI', 'S3_BUCKET', 'AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'] as const

/** The names of required settings that are missing or blank; never their values. */
export function missingSettings(env: NodeJS.ProcessEnv): string[] {
  return REQUIRED_SETTINGS.filter((name) => !env[name]?.trim())
}

/** Turns a downloaded audio file into its 256 outline levels. */
export interface Decoder {
  /** Rejects when the decoder can't run at all. */
  check(): Promise<void>
  decode(file: string): Promise<Uint8Array>
}

type Spawn = (
  command: string,
  args: readonly string[],
  options: { stdio: ['ignore', 'pipe', 'ignore'] },
) => NodeJS.EventEmitter & { stdout: NodeJS.ReadableStream }

/** Runs ffmpeg with stdout piped and stderr dropped (it would name the temporary file). */
function runFfmpeg(spawn: Spawn, args: readonly string[], onData: (chunk: Buffer) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'ignore'] })
    child.stdout.on('data', onData)
    child.on('error', reject)
    child.on('close', (code: number | null) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`))))
  })
}

/** Bytes per stereo frame of 32-bit floats. */
const FRAME_BYTES = 8

/**
 * The ffmpeg decoder: the file's first audio stream as two channels of
 * 32-bit floats at the file's own rate (a mono file comes out on both),
 * averaged to mono here and streamed into the outline, so a whole file is
 * never held. ffmpeg's own mono mix sums the channels at 1/sqrt(2) rather
 * than averaging them as the browser does, which would draw backfilled
 * stereo files about 3 dB louder.
 */
export function ffmpegDecoder(spawn: Spawn = nodeSpawn as unknown as Spawn): Decoder {
  return {
    check: () => runFfmpeg(spawn, ['-version'], () => {}),
    async decode(file) {
      const accumulator = createOutlineAccumulator()
      let carry = Buffer.alloc(0)
      const args = ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-i', file, '-map', '0:a:0', '-ac', '2', '-f', 'f32le', '-c:a', 'pcm_f32le', 'pipe:1']
      await runFfmpeg(spawn, args, (chunk) => {
        // Chunks need not end on a frame boundary; keep the remainder for the next one.
        const bytes = carry.length ? Buffer.concat([carry, chunk]) : chunk
        const whole = bytes.length - (bytes.length % FRAME_BYTES)
        const stereo = new Float32Array(whole / 4)
        new Uint8Array(stereo.buffer).set(bytes.subarray(0, whole))
        const left = new Float32Array(stereo.length / 2)
        const right = new Float32Array(stereo.length / 2)
        for (let i = 0; i < left.length; i++) {
          left[i] = stereo[2 * i]
          right[i] = stereo[2 * i + 1]
        }
        accumulator.pushChannels([left, right])
        carry = Buffer.from(bytes.subarray(whole))
      })
      return accumulator.finish()
    },
  }
}

export type Mode = 'dry-run' | 'apply'

export interface BackfillReport {
  /** Ready audio recordings without an outline when the run started. */
  toFill: number
  /** Ready audio recordings that already had one. */
  alreadyHave: number
  filled: number
  /** Given an outline, or no longer ready, by the time it was written. */
  skipped: number
  /** Couldn't be fetched or decoded; left without an outline. */
  failed: number
}

const READY_AUDIO = { status: 'ready', kind: AUDIO_KIND, key: { $exists: true } } as const

/** Downloads `url` into `file`. */
async function download(url: string, file: string): Promise<void> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Download failed with status ${res.status}`)
  await pipeline(Readable.fromWeb(res.body as WebReadableStream), createWriteStream(file))
}

/** One recording's outline from its stored file, through a temporary file removed afterwards. */
async function measure(storage: Storage, decoder: Decoder, key: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'outline-'))
  try {
    const file = path.join(dir, 'audio')
    await download((await storage.presignPlayback(key)).url, file)
    return encodeOutline(await decoder.decode(file))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export async function backfillOutlines({
  mode,
  storage,
  decoder = ffmpegDecoder(),
  log,
}: {
  mode: Mode
  storage: Storage
  decoder?: Decoder
  log: (line: string) => void
}): Promise<BackfillReport> {
  try {
    await decoder.check()
  } catch {
    throw new Error('ffmpeg did not run. Install it and check that `ffmpeg -version` works, then run this again.')
  }
  const [targets, alreadyHave] = await Promise.all([
    Recording.find({ ...READY_AUDIO, outline: { $exists: false } }, { key: 1 }).lean(),
    Recording.countDocuments({ ...READY_AUDIO, outline: { $exists: true } }),
  ])
  const report: BackfillReport = { toFill: targets.length, alreadyHave, filled: 0, skipped: 0, failed: 0 }
  log(`${report.toFill} to fill, ${alreadyHave} already have one.`)
  if (mode === 'dry-run') {
    log('Nothing was changed. Run again with --apply to fill them in.')
    return report
  }

  for (const [i, rec] of targets.entries()) {
    let outline: string
    try {
      outline = await measure(storage, decoder, rec.key!)
    } catch {
      report.failed++
      continue
    }
    const written = await Recording.updateOne({ _id: rec._id, status: 'ready', outline: { $exists: false } }, { $set: { outline } })
    if (written.modifiedCount === 1) report.filled++
    else report.skipped++
    if ((i + 1) % 10 === 0) log(`${i + 1} of ${targets.length} done.`)
  }
  log(`Filled in ${report.filled}, skipped ${report.skipped} (already had one or changed meanwhile), ${report.failed} failed.`)
  if (report.failed) log('The failed ones draw as a plain lane. Running --apply again retries them.')
  return report
}

/** A message with any link replaced, so an error can't print a connection string or a playback link. */
function withoutLinks(message: string): string {
  return message.replace(/[a-z][a-z\d+.-]*:\/\/\S+/gi, '<link>')
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--')
  try {
    loadSeedEnvFile(process.argv)
    const missing = missingSettings(process.env)
    if (missing.length) {
      console.error(`Missing environment variables: ${missing.join(', ')}`)
      process.exitCode = 1
      return
    }
    const config = loadConfig(process.env)
    await connectDb(config.mongodbUri)
    const report = await backfillOutlines({
      mode: args.includes('--apply') ? 'apply' : 'dry-run',
      storage: s3Storage(createS3Client(config), config.aws.bucket),
      log: (line) => console.log(line),
    })
    if (report.failed) process.exitCode = 1
  } catch (err) {
    console.error('Backfill stopped:', withoutLinks(err instanceof Error ? err.message : 'unknown error'))
    process.exitCode = 1
  } finally {
    await disconnectDb()
  }
}

// Run as a script, not on import.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
