// Model-layer tests: the shared vocabulary, the Project and Contribution
// schemas, user skills, and the demo seed data. Everything runs against the
// in-memory MongoDB from test/setup.ts; seeding is exercised directly through
// seedDatabase() the way the routes will use it.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Types } from 'mongoose'
import request from 'supertest'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Skill } from '@exquisite-chorus/shared'
import {
  GENRES,
  KEY_NOTE_NAMES,
  MOODS,
  MUSICAL_KEYS,
  SKILL_CATEGORIES,
  SKILLS,
} from '@exquisite-chorus/shared/vocabulary'
import { createApp } from '../src/app.js'
import { User, toPublicUser } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { Contribution, ORIGINAL_TRACK_NOTE, toContributionDto } from '../src/models/contribution.model.js'
import { Project, toProjectDto } from '../src/models/project.model.js'
import { DEMO_PASSWORD, loadSeedEnvFile, seedDatabase } from '../src/models/seed.js'
import { Recording, toRecordingDto } from '../src/recordings/recording.model.js'

const config = loadConfig({ NODE_ENV: 'test', APP_ORIGIN: 'http://localhost:5173' })

beforeAll(async () => {
  // Build the unique indexes so duplicate versions hit a real E11000.
  await User.init()
  await Project.init()
  await Contribution.init()
})

describe('shared vocabulary', () => {
  it('has no duplicate skills, genres, moods, or keys', () => {
    expect(new Set(SKILLS).size).toBe(SKILLS.length)
    expect(new Set(GENRES).size).toBe(GENRES.length)
    expect(new Set(MOODS).size).toBe(MOODS.length)
    expect(new Set(MUSICAL_KEYS).size).toBe(MUSICAL_KEYS.length)
  })

  it('lists every skill under exactly one category', () => {
    const categorized = Object.values(SKILL_CATEGORIES).flat()
    expect([...categorized].sort()).toEqual([...SKILLS].sort())
  })

  it('covers all 12 notes in major and minor', () => {
    expect(MUSICAL_KEYS).toHaveLength(KEY_NOTE_NAMES.length * 2)
    for (const note of KEY_NOTE_NAMES) {
      expect(MUSICAL_KEYS).toContain(`${note} major`)
      expect(MUSICAL_KEYS).toContain(`${note} minor`)
    }
    // Spellings the prototype shows on its cards.
    expect(MUSICAL_KEYS).toContain('G major')
    expect(MUSICAL_KEYS).toContain('F♯ minor')
    expect(MUSICAL_KEYS).toContain('E♭ major')
  })
})

describe('Project model', () => {
  function projectInput(overrides: Record<string, unknown> = {}) {
    return {
      title: 'Porch Chords',
      description: 'Fingerpicked acoustic, recorded on my porch.',
      bpm: 92,
      musicalKey: 'G major',
      genres: ['Folk'],
      moods: ['Mellow'],
      needs: ['Bass', 'Vocals'] as Skill[],
      ...overrides,
    }
  }

  it('saves a fully tagged project with open status and version 1', async () => {
    const owner = await User.create({
      email: 'maya@example.com',
      displayName: 'Maya Okafor',
      passwordHash: 'x',
    })
    const project = await Project.create({ ...projectInput(), owner: owner._id })
    expect(project.status).toBe('open')
    expect(project.currentVersion).toBe(1)
    expect(project.needs).toEqual(['Bass', 'Vocals'])
  })

  it.each([
    ['an unknown genre', { genres: ['Folk', 'Polka'] }],
    ['an unknown mood', { moods: ['Wistful'] }],
    ['an unknown key', { musicalKey: 'H minor' }],
    ['an out-of-range bpm', { bpm: 401 }],
    ['a non-integer bpm', { bpm: 92.5 }],
    ['an unknown needed skill', { needs: ['Triangle'] }],
    ['a missing title', { title: undefined }],
    ['an over-long title', { title: 'x'.repeat(141) }],
  ])('rejects %s with a validation error', async (_name, overrides) => {
    const owner = await User.create({
      email: 'owner@example.com',
      displayName: 'Owner',
      passwordHash: 'x',
    })
    // Invalid data must be stopped by the schema, not by the compiler.
    await expect(Project.create({ ...projectInput(), owner: owner._id, ...overrides } as never)).rejects.toThrow()
  })

  it('serializes to the client shape with nulls for missing tags', async () => {
    const owner = await User.create({
      email: 'theo@example.com',
      displayName: 'Theo Lindqvist',
      passwordHash: 'x',
    })
    const saved = await Project.create({
      owner: owner._id,
      title: 'Night Bus',
      needs: ['Keys'],
    })
    const dto = toProjectDto(saved, 'Theo Lindqvist')
    expect(dto).toMatchObject({
      ownerId: String(owner._id),
      ownerDisplayName: 'Theo Lindqvist',
      title: 'Night Bus',
      description: null,
      bpm: null,
      musicalKey: null,
      genres: [],
      genreNote: null,
      moods: [],
      moodNote: null,
      needs: ['Keys'],
      status: 'open',
      currentVersion: 1,
    })
    expect(dto.id).toBe(String(saved._id))
    expect(() => new Date(dto.createdAt)).not.toThrow()
  })

  it('serializes genre and mood lists', async () => {
    const owner = await User.create({ email: 'lists@example.com', displayName: 'Lists', passwordHash: 'x' })
    const saved = await Project.create({ ...projectInput({ genres: ['Folk', 'Ambient'], moods: ['Hopeful'] }), owner: owner._id })
    expect(toProjectDto(saved)).toMatchObject({ genres: ['Folk', 'Ambient'], moods: ['Hopeful'] })
  })

  async function insertLegacy(fields: Record<string, unknown>) {
    const owner = await User.create({ email: 'legacy@example.com', displayName: 'Legacy', passwordHash: 'x' })
    const now = new Date()
    const { insertedId } = await Project.collection.insertOne({
      owner: owner._id, title: 'Old Song', needs: ['Bass'], status: 'open', currentVersion: 1,
      createdAt: now, updatedAt: now, ...fields,
    })
    return insertedId
  }

  it('reads a single stored genre and mood as one-item lists, lean and hydrated', async () => {
    const id = await insertLegacy({ genre: 'Rock', mood: 'Epic' })
    const lean = await Project.findById(id).lean()
    const hydrated = await Project.findById(id)
    for (const project of [lean!, hydrated!]) {
      const dto = toProjectDto(project)
      expect(dto).toMatchObject({ genres: ['Rock'], moods: ['Epic'] })
      expect(dto).not.toHaveProperty('genre')
      expect(dto).not.toHaveProperty('mood')
    }
  })

  it('keeps the description of a single stored Other genre', async () => {
    const id = await insertLegacy({ genre: 'Other', genreNote: 'Shoegaze' })
    expect(toProjectDto((await Project.findById(id).lean())!)).toMatchObject({ genres: ['Other'], genreNote: 'Shoegaze', moods: [], moodNote: null })
  })
})

describe('Contribution model', () => {
  async function projectWithContributor() {
    const owner = await User.create({
      email: 'ana@example.com',
      displayName: 'Ana Ruiz',
      passwordHash: 'x',
    })
    const project = await Project.create({ owner: owner._id, title: 'Copper Wire', needs: ['Vocals'] })
    return { owner, project }
  }

  it('keeps one document per project and version', async () => {
    const { owner, project } = await projectWithContributor()
    await Contribution.create({ project: project._id, contributor: owner._id, version: 1, note: ORIGINAL_TRACK_NOTE })
    await Contribution.create({ project: project._id, contributor: owner._id, version: 2, note: 'Added arp' })

    const again = Contribution.create({ project: project._id, contributor: owner._id, version: 2, note: 'Duplicate' })
    await expect(again).rejects.toMatchObject({ code: 11000 })
  })

  it('persists branching metadata and defaults legacy versions in the DTO', async () => {
    const { owner, project } = await projectWithContributor()
    const original = await Contribution.create({ project: project._id, contributor: owner._id, version: 1 })
    const legacy = await Contribution.create({ project: project._id, contributor: owner._id, version: 2 })
    const branch = await Contribution.create({ project: project._id, contributor: owner._id, version: 3, parentVersion: 1, approved: true, skillsAdded: ['Bass'] })
    const stored = await Contribution.findById(branch._id).lean().orFail()
    expect(stored).toMatchObject({ parentVersion: 1, approved: true, skillsAdded: ['Bass'] })
    expect(toContributionDto(stored)).toMatchObject({ version: 3, parentVersion: 1, approved: true, skillsAdded: ['Bass'] })
    // Test absent fields on old lean documents, not just Mongoose defaults.
    const { parentVersion: _parent, approved: _approved, skillsAdded: _skills, ...old } = legacy.toObject()
    expect(toContributionDto(old)).toMatchObject({ version: 2, parentVersion: 1, approved: false, skillsAdded: [] })
    expect(toContributionDto(original)).toMatchObject({ version: 1, parentVersion: null, approved: false, skillsAdded: [] })
  })

  it('rejects invalid parent numbers and unknown added skills', async () => {
    const { owner, project } = await projectWithContributor()
    const base = { project: project._id, contributor: owner._id, version: 3 }
    for (const parentVersion of [0, 1.5, 3, 4, null]) {
      await expect(Contribution.create({ ...base, parentVersion })).rejects.toThrow()
    }
    await expect(Contribution.create({ ...base, version: 1, parentVersion: 1 })).rejects.toThrow()
    await expect(Contribution.create({ ...base, parentVersion: 1, skillsAdded: ['Triangle'] } as never)).rejects.toThrow()
  })

  it('stores the stated contribution levels and returns null for the ones left out', async () => {
    const { owner, project } = await projectWithContributor()
    const stated = await Contribution.create({ project: project._id, contributor: owner._id, version: 1, parentVersion: null, effects: 'Heavy', ai: 'Full' })
    const stored = await Contribution.findById(stated._id).lean().orFail()
    expect(stored).toMatchObject({ effects: 'Heavy', ai: 'Full' })
    expect(stored).not.toHaveProperty('postProcessing')
    expect(toContributionDto(stored)).toMatchObject({ postProcessing: null, effects: 'Heavy', ai: 'Full' })
  })

  it('reads a version saved before the levels existed as not stated', async () => {
    const { owner, project } = await projectWithContributor()
    await Contribution.collection.insertOne({ project: project._id, contributor: owner._id, version: 1, createdAt: new Date(), updatedAt: new Date() })
    const legacy = await Contribution.findOne({ project: project._id }).lean().orFail()
    expect(toContributionDto(legacy)).toMatchObject({ postProcessing: null, effects: null, ai: null })
  })

  it('rejects a level that is not a step of its scale', async () => {
    const { owner, project } = await projectWithContributor()
    const base = { project: project._id, contributor: owner._id, version: 1, parentVersion: null }
    for (const level of [{ effects: 'Medium' }, { ai: 'Raw' }, { postProcessing: 'Full' }]) {
      await expect(Contribution.create({ ...base, ...level } as never)).rejects.toThrow()
    }
  })

  it('rejects version 0 and an over-long note', async () => {
    const { owner, project } = await projectWithContributor()
    await expect(
      Contribution.create({ project: project._id, contributor: owner._id, version: 0 }),
    ).rejects.toThrow()
    await expect(
      Contribution.create({
        project: project._id,
        contributor: owner._id,
        version: 1,
        note: 'x'.repeat(501),
      }),
    ).rejects.toThrow()
  })
})

describe('Recording model', () => {
  const owner = new Types.ObjectId()
  const base = {
    _id: new Types.ObjectId(),
    owner,
    status: 'ready' as const,
    contentType: 'audio/flac',
    size: 1000,
    name: 'riff.flac',
    createdAt: new Date(),
    sweepAt: new Date(Date.now() + 1000),
  }

  it("tells only the owner a recording is saved, and gives a saved one no removal time", () => {
    const saved = { ...base, saved: true }
    const mine = toRecordingDto(saved, { viewerId: String(owner) })
    expect(mine.saved).toBe(true)
    expect(mine).not.toHaveProperty('deleteAfter')
    const theirs = toRecordingDto(saved, { viewerId: String(new Types.ObjectId()) })
    expect(theirs).not.toHaveProperty('saved')
    expect(theirs).not.toHaveProperty('name')
  })

  it('still gives a leftover its removal time, as unsaved', () => {
    const leftover = toRecordingDto(base, { viewerId: String(owner) })
    expect(leftover).not.toHaveProperty('saved')
    expect(leftover.deleteAfter).toBe(base.sweepAt.toISOString())
  })
})

describe('user skills', () => {
  it('round-trips skills through the public user shape', async () => {
    const user = await User.create({
      email: 'riley@example.com',
      displayName: 'Riley Chen',
      passwordHash: 'x',
      skills: ['Bass', 'Vocals'],
    })
    expect(toPublicUser(user)).toMatchObject({ displayName: 'Riley Chen', skills: ['Bass', 'Vocals'] })
  })

  it('defaults skills to an empty list and rejects unknown skills', async () => {
    const user = await User.create({
      email: 'dev@example.com',
      displayName: 'Dev Patel',
      passwordHash: 'x',
    })
    expect(user.skills).toEqual([])

    await expect(
      User.create({
        email: 'triangle@example.com',
        displayName: 'Triangle Player',
        passwordHash: 'x',
        skills: ['Triangle'],
        // Invalid data must be stopped by the schema, not by the compiler.
      } as never),
    ).rejects.toThrow()
  })
})

describe('sign-up with skills', () => {
  // The same app shape as auth.test.ts: a private route proves the session,
  // and skills ride along on the real sign-up endpoint.
  function makeApp() {
    return createApp(config, { clientDist: null, bcryptRounds: 4 })
  }

  it('stores chosen skills', async () => {
    const res = await request(makeApp())
      .post('/api/auth/signup')
      .send({
        email: 'riley@example.com',
        password: 'correct horse',
        displayName: 'Riley Chen',
        skills: ['Bass', 'Vocals'],
      })
    expect(res.status).toBe(201)

    const stored = await User.findOne({ email: 'riley@example.com' }).lean()
    expect(stored?.skills).toEqual(['Bass', 'Vocals'])
  })

  it('accepts a sign-up without skills and stores an empty list', async () => {
    const res = await request(makeApp())
      .post('/api/auth/signup')
      .send({ email: 'plain@example.com', password: 'correct horse', displayName: 'Plain' })
    expect(res.status).toBe(201)
    expect((await User.findOne({ email: 'plain@example.com' }).lean())?.skills).toEqual([])
  })

  it('rejects a skill outside the vocabulary and creates no user', async () => {
    const res = await request(makeApp())
      .post('/api/auth/signup')
      .send({
        email: 'triangle@example.com',
        password: 'correct horse',
        displayName: 'Triangle Player',
        skills: ['Triangle'],
      })
    expect(res.status).toBe(400)
    expect(await User.countDocuments()).toBe(0)
  })
})

describe('demo seed data', () => {
  const HOUR = 60 * 60 * 1000

  it('inserts the prototype content, matching counts and histories', async () => {
    const fixedNow = new Date('2026-11-17T12:00:00Z').getTime()
    const summary = await seedDatabase(fixedNow)
    expect(summary).toEqual({ users: 12, projects: 7, contributions: 11 })

    const riley = await User.findOne({ email: 'riley@example.com' })
    expect(riley?.skills).toEqual(['Bass', 'Vocals'])

    const porch = await Project.findOne({ title: 'Porch Chords' })
    expect(porch).toMatchObject({
      bpm: 92,
      musicalKey: 'G major',
      genres: ['Folk'],
      moods: ['Mellow'],
      needs: ['Bass', 'Vocals'],
      currentVersion: 2,
    })

    const history = await Contribution.find({ project: porch!._id }).sort({ version: 1 })
    expect(history.map((c) => [c.version, c.note])).toEqual([
      [1, ORIGINAL_TRACK_NOTE],
      [2, 'Added brushed drums'],
    ])

    const copper = await Project.findOne({ title: 'Copper Wire' })
    expect(copper?.currentVersion).toBe(3)
    // Created with version 1 four days ago; active again five hours ago with v3.
    expect(copper!.createdAt.getTime()).toBe(fixedNow - 96 * HOUR)
    expect(copper!.updatedAt.getTime()).toBe(fixedNow - 5 * HOUR)
    const v3 = await Contribution.findOne({ project: copper!._id, version: 3 })
    expect(v3!.createdAt.getTime()).toBe(fixedNow - 5 * HOUR)
  })

  it('makes every demo project a stems project, so the app can send new versions to it', async () => {
    await seedDatabase()
    expect(await Project.countDocuments({ stems: { $ne: true } })).toBe(0)
    // The demo versions carry no audio: each plays an empty list of stems.
    const versions = await Contribution.find().lean()
    expect(versions.map((v) => v.stems)).toEqual(versions.map(() => []))
  })

  it('sorts the open-project feed by most recent activity', async () => {
    await seedDatabase()
    // The feed sort the routes will use; _id breaks ties (the recordings
    // list convention), e.g. Porch Chords v2 and Basement Waltz are both
    // two days old.
    const feed = await Project.find({ status: 'open' }).sort({ updatedAt: -1, _id: -1 })
    expect(feed.map((p) => p.title)).toEqual([
      'Copper Wire', // 5 hours ago
      'Static Garden', // 12 hours ago
      'Night Bus', // 1 day ago
      'Basement Waltz', // 2 days ago (later id than Porch Chords)
      'Porch Chords', // 2 days ago (its latest version)
      'Low Tide', // 4 days ago (its latest version)
      'Second Wind', // 1 week ago
    ])
  })

  it('is idempotent: running it twice changes nothing', async () => {
    await seedDatabase()
    const again = await seedDatabase()
    expect(again).toEqual({ users: 12, projects: 7, contributions: 11 })
    expect(await User.countDocuments()).toBe(12)
    expect(await Project.countDocuments()).toBe(7)
    expect(await Contribution.countDocuments()).toBe(11)
  })

  it('gives every demo account the shared demo password', async () => {
    await seedDatabase()
    const maya = await User.findOne({ email: 'maya@example.com' })
    const { default: bcrypt } = await import('bcryptjs')
    expect(await bcrypt.compare(DEMO_PASSWORD, maya!.passwordHash)).toBe(true)
  })

  // Recordings uploaded on the live site by demo users (the demo stems) must
  // survive a re-seed, so the seed resets demo accounts in place.
  async function demoIds() {
    const users = await User.find({ email: /@example\.com$/ }).lean()
    return new Map(users.map((user) => [user.email, String(user._id)]))
  }

  function readyRecording(owner: Types.ObjectId, name: string) {
    return Recording.create({
      owner,
      status: 'ready',
      pendingKey: `pending/${String(owner)}/${name}`,
      key: `audio/${String(owner)}/${name}`,
      contentType: 'audio/flac',
      size: 1000,
    })
  }

  it('keeps every demo account id when it runs again', async () => {
    await seedDatabase()
    const before = await demoIds()
    await seedDatabase()
    expect(await demoIds()).toEqual(before)
  })

  it("keeps a demo user's uploaded recording owned by that user", async () => {
    await seedDatabase()
    const sam = await User.findOne({ email: 'sam@example.com' })
    const drums = await readyRecording(sam!._id, 'drums')

    await seedDatabase()

    const kept = await Recording.findById(drums._id).populate<{ owner: { displayName: string } }>('owner')
    expect(kept?.owner.displayName).toBe('Sam Adeyemi')
  })

  it('releases recordings used by the seed projects it replaces, so their owners can delete them', async () => {
    await seedDatabase()
    const sam = await User.findOne({ email: 'sam@example.com' })
    const real = await User.create({ email: 'guest@uiuc.test', displayName: 'Guest', passwordHash: 'x' })
    const demoProject = await Project.findOne({ owner: sam!._id, title: 'Low Tide' })
    const realProject = await Project.create({ owner: real._id, title: 'Guest Song', needs: ['Bass'] })
    // Sam's original and a guest's mix on a seed project are released; Sam's
    // mix on the guest's project is not on seed content and stays attached.
    const samOriginal = await readyRecording(sam!._id, 'original')
    const guestMix = await readyRecording(real._id, 'mix')
    const samMix = await readyRecording(sam!._id, 'guest-mix')
    const keptRealOriginal = await readyRecording(real._id, 'real-original')
    const guestStem = await readyRecording(real._id, 'stem')
    const guestFinishedMix = await readyRecording(real._id, 'finished-mix')
    await Recording.updateOne({ _id: samOriginal._id }, { project: demoProject!._id })
    await Recording.updateOne({ _id: guestMix._id }, { project: demoProject!._id })
    await Recording.updateMany({ _id: { $in: [guestStem._id, guestFinishedMix._id] } }, { project: demoProject!._id })
    await Recording.updateOne({ _id: samMix._id }, { project: realProject._id })
    await Recording.updateOne({ _id: keptRealOriginal._id }, { project: realProject._id })
    await Contribution.create([
      { project: demoProject!._id, contributor: real._id, version: 90, parentVersion: 1, recording: guestMix._id },
      {
        project: demoProject!._id, contributor: real._id, version: 91, parentVersion: 1,
        stems: [{ recording: guestStem._id, labels: ['Bass'], player: real._id, addedIn: 91, volume: 1, muted: false }],
        finishedMix: { recording: guestFinishedMix._id, tags: ['Mastering'] },
      },
      { project: realProject._id, contributor: real._id, version: 1, parentVersion: null, recording: keptRealOriginal._id },
      { project: realProject._id, contributor: sam!._id, version: 2, parentVersion: 1, recording: samMix._id },
    ])

    await seedDatabase()

    for (const released of [samOriginal, guestMix, guestStem, guestFinishedMix]) {
      expect((await Recording.findById(released._id).lean())?.project).toBeUndefined()
    }
    for (const kept of [samMix, keptRealOriginal]) {
      expect((await Recording.findById(kept._id).lean())?.project).toEqual(realProject._id)
    }
  })

  it('leaves a project made through the app, its contribution and its recording unchanged', async () => {
    await seedDatabase()
    const sam = await User.findOne({ email: 'sam@example.com' })
    const kai = await User.findOne({ email: 'kai@example.com' })
    const appProject = await Project.create({ owner: sam!._id, title: 'Dm87', needs: ['Bass'] })
    const recording = await readyRecording(kai!._id, 'dm87-v2')
    await Recording.updateOne({ _id: recording._id }, { project: appProject._id })
    const contribution = await Contribution.create({
      project: appProject._id,
      contributor: kai!._id,
      version: 2,
      parentVersion: 1,
      recording: recording._id,
    })

    await seedDatabase()

    expect(await Project.findById(appProject._id).lean()).toMatchObject({ title: 'Dm87', owner: sam!._id })
    expect(await Contribution.findById(contribution._id).lean()).toMatchObject({ version: 2, recording: recording._id })
    expect((await Recording.findById(recording._id).lean())?.project).toEqual(appProject._id)
    expect(await Project.countDocuments({ title: { $ne: 'Dm87' } })).toBe(7)
    expect(await Contribution.countDocuments({ project: { $ne: appProject._id } })).toBe(11)
  })

  it("leaves a real user's account, project and recording alone", async () => {
    const real = await User.create({ email: 'real@uiuc.test', displayName: 'Real Person', passwordHash: 'x' })
    const project = await Project.create({ owner: real._id, title: 'Real Song', needs: ['Bass'] })
    const recording = await readyRecording(real._id, 'take1')

    await seedDatabase()
    await seedDatabase()

    expect(await User.findById(real._id).lean()).toMatchObject({ displayName: 'Real Person', passwordHash: 'x' })
    expect(await Project.findById(project._id).lean()).toMatchObject({ title: 'Real Song' })
    expect(await Recording.findById(recording._id).lean()).toMatchObject({ key: 'audio/' + String(real._id) + '/take1' })
  })

  it('restores an edited demo account to its seed name, skills and password', async () => {
    await seedDatabase()
    await User.updateOne(
      { email: 'riley@example.com' },
      { displayName: 'Changed', skills: ['Drums'], passwordHash: 'changed' },
    )

    await seedDatabase()

    const riley = await User.findOne({ email: 'riley@example.com' }).lean()
    expect(riley).toMatchObject({ displayName: 'Riley Chen', skills: ['Bass', 'Vocals'] })
    const { default: bcrypt } = await import('bcryptjs')
    expect(await bcrypt.compare(DEMO_PASSWORD, riley!.passwordHash)).toBe(true)
  })

  it('creates missing demo accounts and keeps the ids of the ones already there', async () => {
    const kai = await User.create({ email: 'kai@example.com', displayName: 'Kai', passwordHash: 'x' })

    const summary = await seedDatabase()

    expect(summary.users).toBe(12)
    expect(await User.countDocuments()).toBe(12)
    expect(String((await User.findOne({ email: 'kai@example.com' }))!._id)).toBe(String(kai._id))
  })
})

describe('seed env file', () => {
  function tempEnvFile(contents: string) {
    const dir = mkdtempSync(join(tmpdir(), 'seed-env-'))
    writeFileSync(join(dir, 'custom.env'), contents)
    return dir
  }

  it('fails with a clear message for a file that does not exist, without touching process env', () => {
    const env: NodeJS.ProcessEnv = {}
    const dir = mkdtempSync(join(tmpdir(), 'seed-env-'))
    expect(() => loadSeedEnvFile(['--env-file', 'missing.env'], { ...env, INIT_CWD: dir }, env)).toThrow(
      /Env file not found: .*missing\.env/,
    )
    expect(env).toEqual({})
  })

  it('loads a relative path from INIT_CWD', () => {
    const dir = tempEnvFile('MONGODB_URI=mongodb://example.invalid/demo\n')
    const env: NodeJS.ProcessEnv = {}
    loadSeedEnvFile(['--env-file', 'custom.env'], { INIT_CWD: dir }, env)
    expect(env.MONGODB_URI).toBe('mongodb://example.invalid/demo')
  })

  it('loads an absolute path', () => {
    const dir = tempEnvFile('MONGODB_URI=mongodb://example.invalid/abs\n')
    const env: NodeJS.ProcessEnv = {}
    loadSeedEnvFile(['--env-file', join(dir, 'custom.env')], {}, env)
    expect(env.MONGODB_URI).toBe('mongodb://example.invalid/abs')
  })

  it('lets the named file win over a database URI already set in the shell', () => {
    const dir = tempEnvFile('MONGODB_URI=mongodb://example.invalid/from-file\n')
    const env: NodeJS.ProcessEnv = { MONGODB_URI: 'mongodb://example.invalid/from-shell' }
    loadSeedEnvFile(['--env-file', join(dir, 'custom.env')], {}, env)
    expect(env.MONGODB_URI).toBe('mongodb://example.invalid/from-file')
  })

  it('rejects the flag with no path after it', () => {
    expect(() => loadSeedEnvFile(['--env-file'], {}, {})).toThrow(/--env-file needs a path/)
  })
})
