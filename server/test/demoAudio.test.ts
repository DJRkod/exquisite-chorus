import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { mockClient } from 'aws-sdk-client-mock'
import bcrypt from 'bcryptjs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { DEMO_PASSWORD } from '../src/models/seed.js'
import { Recording } from '../src/recordings/recording.model.js'
import { DemoAudioError, FILES, flacDurationMs, runDemoAudio } from '../src/scripts/demoAudio.js'

const config = loadConfig({ NODE_ENV: 'test', S3_BUCKET: 'chorus-audio', AWS_REGION: 'us-east-2' })

let s3Server: http.Server
let appServer: http.Server
let baseUrl: string
let folder: string
let s3Posts = 0
const s3Mock = mockClient(S3Client)

function listen(server: http.Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`))
  })
}

async function writeFiles(dir: string, names: string[] = Object.values(FILES)) {
  for (const name of names) await writeFile(path.join(dir, name), Buffer.from(`fake flac ${name}`))
}

async function seedUsers() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 4)
  await User.create([
    { email: 'sam@example.com', displayName: 'Sam Adeyemi', passwordHash, skills: ['Drums'] },
    { email: 'kai@example.com', displayName: 'Kai Mendes', passwordHash, skills: ['Bass'] },
  ])
}

beforeAll(async () => {
  // A tiny stand-in for S3: accepts the presigned form POST and counts it.
  s3Server = http.createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      s3Posts += 1
      res.writeHead(204).end()
    })
  })
  const s3Url = await listen(s3Server)
  // The real presigner, pointed at the local stand-in instead of amazonaws.com.
  const s3 = new S3Client({
    region: 'us-east-2',
    endpoint: s3Url,
    forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  })
  await Promise.all([User.init(), Recording.init(), Project.init(), Contribution.init()])
  appServer = http.createServer(createApp(config, { clientDist: null, bcryptRounds: 4, s3 }))
  baseUrl = await listen(appServer)
})

afterAll(async () => {
  appServer.close()
  s3Server.close()
})

beforeEach(async () => {
  s3Posts = 0
  s3Mock.reset()
  s3Mock.on(HeadObjectCommand).resolves({ ContentLength: 100, ContentType: 'audio/flac' })
  // Confirm reads the stored object's first bytes; a FLAC file starts with fLaC.
  const flacHead = new TextEncoder().encode('fLaC')
  s3Mock.on(GetObjectCommand).resolves({ Body: { transformToByteArray: async () => flacHead } } as never)
  s3Mock.on(CopyObjectCommand).resolves({})
  s3Mock.on(DeleteObjectCommand).resolves({})
  folder = await mkdtemp(path.join(os.tmpdir(), 'dm87-'))
  await writeFiles(folder)
  await seedUsers()
})

async function cleanup() {
  await rm(folder, { recursive: true, force: true })
}

function collect() {
  const lines: string[] = []
  return { lines, log: (line: string) => lines.push(line) }
}

describe('runDemoAudio', () => {
  it('creates Dm87 with version 1 by Sam and version 2 by Kai', async () => {
    const { log, lines } = collect()
    await runDemoAudio(baseUrl, folder, log)

    const projects = await Project.find({ title: 'Dm87' })
    expect(projects).toHaveLength(1)
    const [project] = projects
    expect(project.currentVersion).toBe(2)
    // Kai's version needs the rest; Sam's original still needs bass.
    expect(project.needs).toEqual(['Vocals', 'Guitar', 'Bass', 'Keys', 'Lyrics'])
    expect(project.musicalKey).toBe('D minor')
    expect(project.bpm).toBe(87)

    expect(project.stems).toBe(true)

    const versions = await Contribution.find({ project: project._id }).sort({ version: 1 })
    expect(versions.map((v) => [v.version, v.parentVersion])).toEqual([[1, null], [2, 1]])
    expect(versions.map((v) => v.skillsAdded)).toEqual([['Drums', 'Synth'], ['Bass']])
    expect(versions.map((v) => v.needs)).toEqual([['Bass'], ['Guitar', 'Keys', 'Vocals', 'Lyrics']])
    const kai = await User.findOne({ email: 'kai@example.com' })
    expect(String(versions[1].contributor)).toBe(String(kai!._id))

    // Sam's drums and 303 are version 1's stems; Kai's version keeps both and adds the bass.
    const recordings = await Recording.find({ status: 'ready' })
    expect(recordings.map((r) => r.name).sort()).toEqual(Object.values(FILES).sort())
    const named = (id: unknown) => recordings.find((r) => String(r._id) === String(id))!.name
    const stems = versions.map((v) => v.stems!.map((s) => [named(s.recording), s.labels, s.name ?? null, s.addedIn]))
    const drums = [FILES.drums, ['Drums'], null, 1]
    const synth = [FILES.synth, ['Synth'], '303', 1]
    expect(stems).toEqual([[drums, synth], [drums, synth, [FILES.bass, ['Bass'], null, 2]]])
    expect(versions.every((v) => v.recording === undefined)).toBe(true)
    expect(s3Posts).toBe(3)
    expect(lines.join('\n')).not.toContain(DEMO_PASSWORD)
    await cleanup()
  })

  it('creates nothing on a second run and says version 2 exists', async () => {
    await runDemoAudio(baseUrl, folder, () => {})
    s3Posts = 0
    const { log, lines } = collect()
    await runDemoAudio(baseUrl, folder, log)

    expect(await Project.countDocuments({ title: 'Dm87' })).toBe(1)
    expect(await Contribution.countDocuments()).toBe(2)
    expect(await Recording.countDocuments()).toBe(3)
    expect(s3Posts).toBe(0)
    expect(lines.join('\n')).toContain('already has version 2')
    await cleanup()
  })

  it('finishes a run that stopped after version 1 without a second Dm87', async () => {
    // A missing file stops the run before it starts.
    const aside = path.join(folder, FILES.bass)
    await rm(aside)
    await expect(runDemoAudio(baseUrl, folder, () => {})).rejects.toThrow(FILES.bass)
    expect(await Project.countDocuments()).toBe(0)

    // Make the stop happen mid-run: a server-side failure for Kai's upload.
    await writeFiles(folder, [FILES.bass])
    const kai = await User.findOne({ email: 'kai@example.com' })
    await User.deleteOne({ _id: kai!._id })
    await expect(runDemoAudio(baseUrl, folder, () => {})).rejects.toMatchObject({ step: 'sign in as Kai', status: 401 })
    expect(await Project.countDocuments({ title: 'Dm87' })).toBe(1)
    expect((await Project.findOne({ title: 'Dm87' }))!.currentVersion).toBe(1)

    await User.create({
      email: 'kai@example.com',
      displayName: 'Kai Mendes',
      passwordHash: await bcrypt.hash(DEMO_PASSWORD, 4),
      skills: ['Bass'],
    })
    s3Posts = 0
    await runDemoAudio(baseUrl, folder, () => {})

    expect(await Project.countDocuments({ title: 'Dm87' })).toBe(1)
    const project = (await Project.findOne({ title: 'Dm87' }))!
    expect(project.currentVersion).toBe(2)
    expect((await Contribution.findOne({ project: project._id, version: 2 }))!.parentVersion).toBe(1)
    // Only Kai's bass went up on the last run; Sam's files were not uploaded again.
    expect(s3Posts).toBe(1)
    expect(await Recording.countDocuments({ name: FILES.drums })).toBe(1)
    await cleanup()
  })

  it('reuses uploads from a run that stopped before creating Dm87', async () => {
    const realFetch = globalThis.fetch
    const failCreate = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (init?.method === 'POST' && url.endsWith('/api/projects')) return Promise.resolve(new Response('{}', { status: 500 }))
      return realFetch(input, init)
    })
    await expect(runDemoAudio(baseUrl, folder, () => {})).rejects.toMatchObject({ status: 500 })
    failCreate.mockRestore()
    expect(await Project.countDocuments()).toBe(0)
    expect(s3Posts).toBe(2)

    s3Posts = 0
    const { log, lines } = collect()
    await runDemoAudio(baseUrl, folder, log)

    expect(await Project.countDocuments({ title: 'Dm87' })).toBe(1)
    for (const name of [FILES.drums, FILES.synth]) {
      expect(await Recording.countDocuments({ name })).toBe(1)
      expect(lines).toContain(`upload ${name}: already uploaded`)
    }
    // Only Kai's bass went up on the second run.
    expect(s3Posts).toBe(1)
    await cleanup()
  })

  it('stops before any request when a file is missing, naming it', async () => {
    await rm(path.join(folder, FILES.synth))
    await expect(runDemoAudio(baseUrl, folder, () => {})).rejects.toThrow(FILES.synth)
    expect(s3Posts).toBe(0)
    expect(await Recording.countDocuments()).toBe(0)
    // No sign-in happened: a login would have counted against the rate limiter and made a session.
    expect(await (await import('mongoose')).default.connection.db!.collection('sessions').countDocuments()).toBe(0)
    await cleanup()
  })

  it('stops on a failed sign-in with the status and never prints the password', async () => {
    await User.deleteMany({})
    const { log, lines } = collect()
    const err = await runDemoAudio(baseUrl, folder, log).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DemoAudioError)
    expect(err).toMatchObject({ step: 'sign in as Sam', status: 401 })
    expect((err as Error).message).toContain('401')
    expect(`${(err as Error).message}\n${lines.join('\n')}`).not.toContain(DEMO_PASSWORD)
    await cleanup()
  })
})

describe('flacDurationMs', () => {
  // A FLAC start: magic, a STREAMINFO block header, then STREAMINFO with the
  // sample rate (20 bits) and total samples (36 bits) packed at bytes 10-17.
  function flacHeader(sampleRate: number, totalSamples: number): Uint8Array {
    const bytes = new Uint8Array(42)
    bytes.set([0x66, 0x4c, 0x61, 0x43], 0)
    bytes.set([0x80, 0x00, 0x00, 0x22], 4)
    const d = 8
    bytes[d + 10] = (sampleRate >> 12) & 0xff
    bytes[d + 11] = (sampleRate >> 4) & 0xff
    bytes[d + 12] = ((sampleRate & 0x0f) << 4) | 0x02 // + stereo, 16-bit bits that the reader ignores
    bytes[d + 13] = 0xf0 | Math.floor(totalSamples / 2 ** 32)
    new DataView(bytes.buffer).setUint32(d + 14, totalSamples % 2 ** 32)
    return bytes
  }

  it('reads the length from the header', () => {
    expect(flacDurationMs(flacHeader(44100, 441000))).toBe(10000)
    expect(flacDurationMs(flacHeader(48000, 5_346_207))).toBe(111379)
  })

  it('gives no length for bytes that are not FLAC or have no sample count', () => {
    expect(flacDurationMs(new TextEncoder().encode('not a flac file at all, just text'))).toBeUndefined()
    expect(flacDurationMs(flacHeader(44100, 0))).toBeUndefined()
  })
})
