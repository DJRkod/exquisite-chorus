// The Dm87 conversion to stems: a dry run writes nothing, --apply builds every
// version's stems and keeps each old mix claimed on its version,
// --release-premixes lets exactly those go, and a Dm87 that differs from the
// expected versions is refused untouched.
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { CopyObjectCommand, DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { mockClient } from 'aws-sdk-client-mock'
import { Types } from 'mongoose'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { User } from '../src/auth/user.model.js'
import { Contribution, type ContributionFields } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { Recording } from '../src/recordings/recording.model.js'
import { convertDm87Stems, missingSettings, STEM_FILES } from '../src/scripts/convertDm87Stems.js'
import { s3Storage, type Storage } from '../src/storage/s3.js'

const BUCKET = 'chorus-audio'
const s3Mock = mockClient(S3Client)
let s3Server: http.Server
let s3Posts = 0
/** Answer the S3 form POST with this status from the given post on (1-based); 0 never fails. */
let failPostFrom = 0
let storage: Storage
let folder: string

/** A FLAC start: magic, a STREAMINFO block header, then the sample rate and total samples. */
function flacFile(seconds: number): Uint8Array {
  const sampleRate = 44100
  const totalSamples = seconds * sampleRate
  const bytes = new Uint8Array(42)
  bytes.set([0x66, 0x4c, 0x61, 0x43], 0)
  bytes.set([0x80, 0x00, 0x00, 0x22], 4)
  const d = 8
  bytes[d + 10] = (sampleRate >> 12) & 0xff
  bytes[d + 11] = (sampleRate >> 4) & 0xff
  bytes[d + 12] = ((sampleRate & 0x0f) << 4) | 0x02
  bytes[d + 13] = 0xf0 | Math.floor(totalSamples / 2 ** 32)
  new DataView(bytes.buffer).setUint32(d + 14, totalSamples % 2 ** 32)
  return bytes
}

beforeAll(async () => {
  // A tiny stand-in for S3: accepts the presigned form POST and counts it.
  s3Server = http.createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      s3Posts += 1
      res.writeHead(failPostFrom && s3Posts >= failPostFrom ? 500 : 204).end()
    })
  })
  await new Promise<void>((resolve) => s3Server.listen(0, '127.0.0.1', resolve))
  const s3 = new S3Client({
    region: 'us-east-2',
    endpoint: `http://127.0.0.1:${(s3Server.address() as AddressInfo).port}`,
    forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  })
  storage = s3Storage(s3, BUCKET)
  await Promise.all([User.init(), Recording.init(), Project.init(), Contribution.init()])
})

afterAll(() => {
  s3Server.close()
})

beforeEach(async () => {
  s3Posts = 0
  failPostFrom = 0
  s3Mock.reset()
  s3Mock.on(CopyObjectCommand).resolves({})
  s3Mock.on(DeleteObjectCommand).resolves({})
  folder = await mkdtemp(path.join(os.tmpdir(), 'dm87-stems-'))
  for (const name of Object.values(STEM_FILES)) await writeFile(path.join(folder, name), flacFile(111))
})

afterEach(async () => {
  await rm(folder, { recursive: true, force: true })
})

async function user(displayName: string) {
  return User.create({ email: `${displayName.replace(/\W/g, '').toLowerCase()}@example.com`, displayName, passwordHash: 'x', skills: [] })
}

function claimed(owner: Types.ObjectId, project: Types.ObjectId, extra: object = {}) {
  const uuid = new Types.ObjectId().toHexString()
  return Recording.create({
    owner,
    kind: 'audio',
    status: 'ready',
    pendingKey: `pending/${String(owner)}/${uuid}`,
    key: `audio/${String(owner)}/${uuid}`,
    contentType: 'audio/flac',
    size: 1000,
    durationMs: 111379,
    format: 'flac',
    project,
    ...extra,
  })
}

/** Dm87 as it is live: four mix versions, v3 deleted, v5 a 12-second bass with a MIDI file. */
async function liveDm87(changes: { extraVersion?: boolean; v4Parent?: number; v2Author?: string; v2Unstored?: boolean } = {}) {
  const [cs, nine, rab, uiuc] = [await user('CS'), await user('409'), await user('RAB'), await user('UIUC Web')]
  const project = await Project.create({ owner: cs._id, title: 'Dm87', needs: ['Bass', 'Guitar'], currentVersion: changes.extraVersion ? 6 : 5 })
  const id = project._id
  const mixOne = await claimed(cs._id, id)
  const mixTwo = await claimed(nine._id, id)
  const mixFour = await claimed(rab._id, id)
  const bassFive = await claimed(uiuc._id, id, { contentType: 'audio/wav', format: 'wav', durationMs: 12000 })
  const midi = await claimed(uiuc._id, id, { kind: 'midi', contentType: 'audio/midi', format: 'midi', name: 'selekt-bass.mid', durationMs: undefined })
  const v2Author = changes.v2Author ? await user(changes.v2Author) : nine
  const rows: Partial<ContributionFields>[] = [
    { project: id, contributor: cs._id, version: 1, parentVersion: null, note: 'Original track', recording: mixOne._id, needs: ['Bass'], skillsAdded: [] },
    // v2Unstored: saved before versions stored needs or added parts, so it derives its needs from v1's.
    changes.v2Unstored
      ? { project: id, contributor: v2Author._id, version: 2, parentVersion: 1, approved: true, recording: mixTwo._id, skillsAdded: [] }
      : { project: id, contributor: v2Author._id, version: 2, parentVersion: 1, approved: true, recording: mixTwo._id, skillsAdded: ['Bass'], needs: ['Guitar'] },
    { project: id, contributor: rab._id, version: 4, parentVersion: changes.v4Parent ?? 2, note: 'Added a little guitar solo.', recording: mixFour._id, skillsAdded: ['Electric guitar'], needs: [] },
    { project: id, contributor: uiuc._id, version: 5, parentVersion: 1, recording: bassFive._id, attachments: [midi._id], skillsAdded: ['Bass'], needs: ['Guitar'] },
    ...(changes.extraVersion
      ? [{ project: id, contributor: cs._id, version: 6, parentVersion: 5, recording: (await claimed(cs._id, id))._id, skillsAdded: ['Keys' as const] }]
      : []),
  ]
  await Contribution.create(rows)
  return { id, users: { cs, nine, rab, uiuc }, premixes: [mixOne._id, mixTwo._id, mixFour._id], bassFive: bassFive._id, midi: midi._id }
}

async function snapshot() {
  return {
    projects: await Project.collection.find().toArray(),
    versions: await Contribution.collection.find().sort({ version: 1 }).toArray(),
    recordings: await Recording.collection.find().sort({ _id: 1 }).toArray(),
  }
}

function collect() {
  const lines: string[] = []
  return { lines, log: (line: string) => lines.push(line) }
}

const run = (mode: 'dry-run' | 'apply' | 'release-premixes', log: (line: string) => void = () => {}) =>
  convertDm87Stems({ folder, mode, storage, log })

async function versionsOf(id: Types.ObjectId) {
  return Contribution.find({ project: id }).sort({ version: 1 }).lean()
}

describe('convertDm87Stems', () => {
  it('writes nothing on a dry run and says so', async () => {
    await liveDm87()
    const before = await snapshot()
    const { lines, log } = collect()
    const report = await run('dry-run', log)
    expect(report).toMatchObject({ versions: [1, 2, 4, 5], toUpload: 4, alreadyUploaded: 0 })
    expect(lines.join('\n')).toMatch(/nothing is written/i)
    expect(await snapshot()).toEqual(before)
    expect(s3Posts).toBe(0)
  })

  it('gives every version its stems with --apply, and flags the project', async () => {
    const { id, users, bassFive, midi } = await liveDm87()
    const before = await versionsOf(id)
    await run('apply')

    expect((await Project.findById(id).lean())!.stems).toBe(true)
    const versions = await versionsOf(id)
    const stems = await Recording.find({ name: { $in: Object.values(STEM_FILES) } }).lean()
    expect(stems).toHaveLength(4)
    const rec = (file: string) => stems.find((r) => r.name === file)!
    const drums = rec(STEM_FILES.drums)
    const synth = rec(STEM_FILES.synth)
    const bass = rec(STEM_FILES.bass)
    const solo = rec(STEM_FILES.guitarSolo)
    for (const [r, owner] of [[drums, users.cs], [synth, users.cs], [bass, users.nine], [solo, users.rab]] as const) {
      expect(r).toMatchObject({ status: 'ready', contentType: 'audio/flac', format: 'flac', size: 42, durationMs: 111000, kind: 'audio' })
      expect(String(r.owner)).toBe(String(owner._id))
      expect(String(r.project)).toBe(String(id))
    }

    const summary = versions.map((v) => ({
      version: v.version,
      recording: v.recording,
      skillsAdded: v.skillsAdded,
      stems: v.stems!.map((s) => [String(s.recording), s.labels, s.name ?? null, String(s.player), s.addedIn, s.volume, s.muted]),
    }))
    const drumsStem = [String(drums._id), ['Drums'], null, String(users.cs._id), 1, 1, false]
    const synthStem = [String(synth._id), ['Synth'], '303', String(users.cs._id), 1, 1, false]
    const bassStem = [String(bass._id), ['Bass'], null, String(users.nine._id), 2, 1, false]
    expect(summary).toEqual([
      { version: 1, recording: undefined, skillsAdded: ['Drums', 'Synth'], stems: [drumsStem, synthStem] },
      { version: 2, recording: undefined, skillsAdded: ['Bass'], stems: [drumsStem, synthStem, bassStem] },
      {
        version: 4,
        recording: undefined,
        skillsAdded: ['Electric guitar'],
        stems: [drumsStem, synthStem, bassStem, [String(solo._id), ['Electric guitar'], 'Guitar solo', String(users.rab._id), 4, 1, false]],
      },
      {
        version: 5,
        recording: undefined,
        skillsAdded: ['Bass'],
        stems: [drumsStem, synthStem, [String(bassFive), ['Bass'], null, String(users.uiuc._id), 5, 1, false]],
      },
    ])
    expect(versions[3].attachments!.map(String)).toEqual([String(midi)])
    // v5's own bass is reused in place, still claimed for Dm87.
    expect(String((await Recording.findById(bassFive).lean())!.project)).toBe(String(id))

    // Each version keeps its number, author, note, approval, parent and needs.
    const kept = (vs: typeof before) => vs.map((v) => [v.version, String(v.contributor), v.note, v.approved, v.parentVersion, v.needs])
    expect(kept(versions)).toEqual(kept(before))
    expect(s3Posts).toBe(4)
  })

  it('gives every stem it plays a length', async () => {
    const { id } = await liveDm87()
    await run('apply')
    const ids = (await versionsOf(id)).flatMap((v) => v.stems!.map((s) => s.recording))
    const recordings = await Recording.find({ _id: { $in: ids } }).lean()
    expect(recordings).toHaveLength(5)
    for (const r of recordings) expect(r.durationMs).toBeGreaterThan(0)
  })

  it('keeps the old mixes claimed on --apply and releases them only with --release-premixes', async () => {
    const { id, premixes, bassFive, midi } = await liveDm87()
    await run('apply')
    for (const premix of premixes) {
      expect(await Recording.findById(premix).lean()).toMatchObject({ status: 'ready', project: id })
    }

    const { lines, log } = collect()
    const report = await run('release-premixes', log)
    expect(report.premixesReleased).toBe(3)
    for (const premix of premixes) {
      const released = (await Recording.findById(premix).lean())!
      expect(released.status).toBe('deleting')
      expect(released.project).toBeUndefined()
      expect(released.sweepAt).toBeInstanceOf(Date)
    }
    // Every recording a version still plays or attaches stays claimed.
    for (const used of [bassFive, midi]) expect((await Recording.findById(used).lean())!.status).toBe('ready')
    expect(await Recording.countDocuments({ project: id, status: 'ready' })).toBe(6)
    expect(lines.join('\n')).toContain('3')
    // The link to each old mix goes with it.
    expect((await versionsOf(id)).map((v) => v.premix)).toEqual([undefined, undefined, undefined, undefined])
  })

  it('keeps each version’s old mix on it with --apply, and says which versions keep one', async () => {
    const { id, premixes } = await liveDm87()
    const { lines, log } = collect()
    await run('dry-run', log)
    await run('apply', log)
    // v5's own recording becomes its stem, so it keeps no old mix.
    expect((await versionsOf(id)).map((v) => v.premix && String(v.premix))).toEqual([...premixes.map(String), undefined])
    expect(lines.filter((line) => /old mix/i.test(line) && line.includes('v1, v2, v4'))).toHaveLength(2)
  })

  it('releases only the kept old mixes after a later version was added', async () => {
    const { id, users, premixes } = await liveDm87()
    await run('apply')
    // Someone sends v6 on the stems project, and a send in flight has claimed a file it has not saved yet.
    const v4 = (await Contribution.findOne({ project: id, version: 4 }).lean())!
    const keys = await claimed(users.cs._id, id)
    await Contribution.create({
      project: id, contributor: users.cs._id, version: 6, parentVersion: 4, skillsAdded: ['Keys'],
      stems: [...v4.stems!, { recording: keys._id, labels: ['Keys'], player: users.cs._id, addedIn: 6, edits: [], volume: 1, muted: false }],
    })
    await Project.updateOne({ _id: id }, { $set: { currentVersion: 6 } })
    const inFlight = await claimed(users.nine._id, id)

    const report = await run('release-premixes')
    expect(report.premixesReleased).toBe(3)
    for (const premix of premixes) expect((await Recording.findById(premix).lean())!.status).toBe('deleting')
    for (const kept of [keys._id, inFlight._id]) {
      expect(await Recording.findById(kept).lean()).toMatchObject({ status: 'ready', project: id })
    }
  })

  it('releases the old mixes of the versions that are left after one was deleted', async () => {
    const { id, premixes } = await liveDm87()
    await run('apply')
    await Contribution.deleteOne({ project: id, version: 4 })

    const report = await run('release-premixes')
    expect(report.premixesReleased).toBe(2)
    for (const premix of premixes.slice(0, 2)) expect((await Recording.findById(premix).lean())!.status).toBe('deleting')
  })

  it('leaves a converted version’s saved balance and finished mix alone when --apply runs again', async () => {
    const { id, users } = await liveDm87()
    await run('apply')
    const v2 = (await Contribution.findOne({ project: id, version: 2 }).lean())!
    const master = await claimed(users.nine._id, id)
    await Contribution.updateOne(
      { _id: v2._id },
      { $set: { 'stems.0.volume': 0.3, 'stems.1.muted': true, finishedMix: { recording: master._id, tags: ['Mastering'] }, skillsAdded: ['Bass', 'Mastering'] } },
    )
    const before = await Contribution.findById(v2._id).lean()

    const { lines, log } = collect()
    const report = await run('apply', log)
    expect(await Contribution.findById(v2._id).lean()).toEqual(before)
    expect(report.versionsConverted).toBe(0)
    expect(lines.join('\n')).toMatch(/already play stems/i)
  })

  it('stores the needs a version derived before --apply changes what it added', async () => {
    const { id } = await liveDm87({ v2Unstored: true })
    await run('apply')
    // v1 needs Bass; v2 added nothing before, so it still needs Bass, whatever its stems now add.
    expect((await Contribution.findOne({ project: id, version: 2 }).lean())!.needs).toEqual(['Bass'])
  })

  it('refuses to release the old mixes before --apply', async () => {
    await liveDm87()
    const before = await snapshot()
    await expect(run('release-premixes')).rejects.toThrow(/--apply/)
    expect(await snapshot()).toEqual(before)
  })

  it('refuses a Dm87 with an extra version, naming it, and writes nothing', async () => {
    await liveDm87({ extraVersion: true })
    const before = await snapshot()
    await expect(run('apply')).rejects.toThrow(/\bv6\b/)
    expect(await snapshot()).toEqual(before)
    expect(s3Posts).toBe(0)
  })

  it('refuses a version with an unexpected parent or author and writes nothing', async () => {
    await liveDm87({ v4Parent: 1 })
    const before = await snapshot()
    await expect(run('apply')).rejects.toThrow(/v4/)
    expect(await snapshot()).toEqual(before)

    await Promise.all([User.deleteMany({}), Project.deleteMany({}), Contribution.deleteMany({}), Recording.deleteMany({})])
    await liveDm87({ v2Author: 'Someone Else' })
    const again = await snapshot()
    await expect(run('apply')).rejects.toThrow(/v2/)
    expect(await snapshot()).toEqual(again)
    expect(s3Posts).toBe(0)
  })

  it('refuses when Dm87 is missing a stem file, before any upload', async () => {
    await liveDm87()
    await rm(path.join(folder, STEM_FILES.guitarSolo))
    await expect(run('apply')).rejects.toThrow(STEM_FILES.guitarSolo)
    expect(s3Posts).toBe(0)
  })

  it('finishes a run that failed partway without duplicating recordings', async () => {
    const { id } = await liveDm87()
    failPostFrom = 3
    await expect(run('apply')).rejects.toThrow()
    expect(await Recording.countDocuments({ name: { $in: Object.values(STEM_FILES) }, status: 'ready' })).toBe(2)

    failPostFrom = 0
    s3Posts = 0
    const report = await run('apply')
    expect(report).toMatchObject({ toUpload: 2, alreadyUploaded: 2 })
    expect(s3Posts).toBe(2)
    for (const name of Object.values(STEM_FILES)) {
      expect(await Recording.countDocuments({ name, status: 'ready' })).toBe(1)
    }
    expect((await Project.findById(id).lean())!.stems).toBe(true)

    // A third run uploads nothing and leaves everything as it was.
    const before = await snapshot()
    s3Posts = 0
    expect(await run('apply')).toMatchObject({ toUpload: 0, alreadyUploaded: 4 })
    expect(s3Posts).toBe(0)
    const after = await snapshot()
    expect(after.recordings).toEqual(before.recordings)
    expect(after.versions.map((v) => v.stems)).toEqual(before.versions.map((v) => v.stems))
  })

  it('prints counts and version numbers, never a link, key, bucket or id', async () => {
    await liveDm87()
    const { lines, log } = collect()
    await run('dry-run', log)
    await run('apply', log)
    await run('release-premixes', log)
    const output = lines.join('\n')
    expect(output).toContain('1, 2, 4, 5')
    expect(output).not.toMatch(/:\/\/|audio\/|pending\/|chorus-audio|amazonaws|mongodb|[0-9a-f]{24}/i)
  })
})

describe('missingSettings', () => {
  it('names the missing database and storage settings, never their values', () => {
    expect(missingSettings({ MONGODB_URI: 'mongodb://secret@host/db', S3_BUCKET: 'b' })).toEqual([
      'AWS_REGION',
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
    ])
    expect(missingSettings({})).toContain('MONGODB_URI')
  })
})
