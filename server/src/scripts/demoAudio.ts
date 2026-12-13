// Puts the Dm87 demo project on a running instance through its public API,
// the way a browser would: sign in as a demo user, presign, POST to S3,
// confirm, then create the project or post a contribution. Sam's drums and
// 303 are version 1's stems; Kai's version keeps both and adds the bass. It
// decides each step from the project's current state, so running it again is
// safe.
//
//   npm run demo:audio -- <base-url> <folder-with-the-three-flac-files>
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ContributionDto, CreateUploadResponse, ProjectDto, RecordingDto } from '@exquisite-chorus/shared'
import { DEMO_PASSWORD } from '../models/seed.js'

export const PROJECT_TITLE = 'Dm87'
export const FILES = {
  drums: 'Dm87 1 Drums.flac',
  synth: 'Dm87 2 303.flac',
  bass: 'Dm87 5 Bass.flac',
} as const

const SAM = 'sam@example.com'
const KAI = 'kai@example.com'
const CONTENT_TYPE = 'audio/flac'

/** A step that failed, with the HTTP status (0 when the request never completed). */
export class DemoAudioError extends Error {
  readonly step: string
  readonly status: number

  constructor(step: string, status: number) {
    super(`Stopped at "${step}": ${status === 0 ? 'no response' : `HTTP ${status}`}`)
    this.step = step
    this.status = status
    this.name = 'DemoAudioError'
  }
}

type Log = (line: string) => void

interface Session {
  call<T>(step: string, method: string, apiPath: string, body?: unknown): Promise<T>
}

async function send(step: string, url: string, init: RequestInit): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    throw new DemoAudioError(step, 0)
  }
  if (!res.ok) throw new DemoAudioError(step, res.status)
  return res
}

async function signIn(base: string, email: string, step: string): Promise<Session> {
  const res = await send(step, `${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  })
  const cookie = res.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ')
  return {
    async call<T>(callStep: string, method: string, apiPath: string, body?: unknown): Promise<T> {
      const reply = await send(callStep, `${base}/api${apiPath}`, {
        method,
        headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return ((await reply.json()) as { data: T }).data
    },
  }
}

/**
 * The length of a FLAC file in milliseconds, read from its STREAMINFO header
 * (sample rate and total sample count), or undefined when the bytes aren't FLAC
 * or the header doesn't say. The app shows this as the track's length.
 */
export function flacDurationMs(bytes: Uint8Array): number | undefined {
  // "fLaC", then a 4-byte block header; STREAMINFO is always the first block.
  if (bytes.length < 26 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'fLaC' || (bytes[4]! & 0x7f) !== 0) {
    return undefined
  }
  const d = 8
  const sampleRate = (bytes[d + 10]! << 12) | (bytes[d + 11]! << 4) | (bytes[d + 12]! >> 4)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const totalSamples = (bytes[d + 13]! & 0x0f) * 2 ** 32 + view.getUint32(d + 14)
  if (sampleRate === 0 || totalSamples === 0) return undefined
  return Math.max(1, Math.round((totalSamples * 1000) / sampleRate))
}

/** Uploads one file, or reuses an unused recording of that name left by an earlier run. */
async function upload(session: Session, folder: string, name: string, log: Log): Promise<string> {
  const step = `upload ${name}`
  const mine = await session.call<RecordingDto[]>(step, 'GET', '/recordings?mine=true')
  const existing = mine.find((rec) => rec.name === name && !rec.inProject)
  if (existing) {
    log(`${step}: already uploaded`)
    return existing.id
  }
  const bytes = await readFile(path.join(folder, name))
  const target = await session.call<CreateUploadResponse>(step, 'POST', '/recordings', {
    contentType: CONTENT_TYPE,
    size: bytes.length,
    name,
  })
  const form = new FormData()
  for (const [field, value] of Object.entries(target.fields)) form.append(field, value)
  form.append('file', new Blob([bytes], { type: CONTENT_TYPE }), name)
  await send(step, target.url, { method: 'POST', body: form })
  const durationMs = flacDurationMs(bytes)
  await session.call<RecordingDto>(
    step,
    'POST',
    `/recordings/${target.recordingId}/confirm`,
    durationMs === undefined ? {} : { durationMs },
  )
  log(`${step}: done`)
  return target.recordingId
}

async function findProject(session: Session): Promise<ProjectDto | undefined> {
  const mine = await session.call<ProjectDto[]>('find Dm87', 'GET', '/projects?mine=true')
  return mine.find((project) => project.title === PROJECT_TITLE)
}

/** Runs whichever steps the instance still needs. Throws DemoAudioError at the first failed step. */
export async function runDemoAudio(baseUrl: string, folder: string, log: Log): Promise<void> {
  const base = baseUrl.replace(/\/+$/, '')
  for (const name of Object.values(FILES)) {
    const found = await stat(path.join(folder, name)).then((s) => s.isFile(), () => false)
    if (!found) throw new Error(`Missing file in ${folder}: ${name}`)
  }

  log('sign in as Sam')
  const sam = await signIn(base, SAM, 'sign in as Sam')
  let project = await findProject(sam)
  if (!project) {
    const drums = await upload(sam, folder, FILES.drums, log)
    const synth = await upload(sam, folder, FILES.synth, log)
    project = await sam.call<ProjectDto>('create Dm87', 'POST', '/projects', {
      title: PROJECT_TITLE,
      description: 'A drum and 303 groove in D minor that needs a bass line.',
      musicalKey: 'D minor',
      bpm: 87,
      needs: ['Bass'],
      stems: [
        { recordingId: drums, labels: ['Drums'] },
        { recordingId: synth, labels: ['Synth'], name: '303' },
      ],
    })
    log('create Dm87: version 1')
  }

  if (project.currentVersion >= 2) {
    log(`Dm87 already has version ${project.currentVersion}; nothing to do`)
    return
  }

  log('sign in as Kai')
  const kai = await signIn(base, KAI, 'sign in as Kai')
  const bass = await upload(kai, folder, FILES.bass, log)
  const versions = await kai.call<ContributionDto[]>('read Dm87 version 1', 'GET', `/projects/${project.id}/contributions`)
  const original = versions.find((version) => version.version === 1)
  const added = await kai.call<ContributionDto>('post Dm87 version 2', 'POST', `/projects/${project.id}/contributions`, {
    baseVersion: 1,
    // Every stem version 1 plays is named: Kai keeps the drums and the 303.
    baseStems: (original?.stems ?? []).map((stem) => ({ recordingId: stem.recordingId, action: 'keep' })),
    newStems: [{ recordingId: bass, labels: ['Bass'] }],
    needs: ['Guitar', 'Keys', 'Vocals', 'Lyrics'],
  })
  log(`post Dm87 version 2: version ${added.version}`)
}

async function main(): Promise<void> {
  const [baseUrl, folder] = process.argv.slice(2).filter((arg) => arg !== '--')
  if (!baseUrl || !folder) {
    console.error('Usage: npm run demo:audio -- <base-url> <folder-with-the-three-flac-files>')
    process.exitCode = 2
    return
  }
  try {
    await runDemoAudio(baseUrl, path.resolve(folder), (line) => console.log(line))
  } catch (err) {
    console.error(err instanceof Error ? err.message : 'Failed')
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
