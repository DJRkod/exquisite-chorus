// Each version's own needs: how they are read from versions saved before they
// were stored, written onto those versions, and summed up on the project.
import { Types } from 'mongoose'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Skill } from '@exquisite-chorus/shared'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { effectiveNeeds, materializeVersionNeeds, refreshNeedsSummary } from '../src/versionNeeds.js'

beforeAll(async () => {
  await Project.init()
  await Contribution.init()
})

afterEach(() => {
  vi.restoreAllMocks()
})

const owner = new Types.ObjectId()

/** A project and versions in the shape production holds them: written by the raw driver, with no version needs. */
async function legacyProject(
  needs: Skill[],
  versions: { version: number; parentVersion?: number; skillsAdded?: Skill[]; needs?: Skill[] }[],
  needNotes?: Record<string, string | string[]>,
) {
  const now = new Date()
  const { insertedId } = await Project.collection.insertOne({
    owner, title: 'Old Song', needs, ...(needNotes ? { needNotes } : {}), status: 'open',
    currentVersion: Math.max(1, ...versions.map((v) => v.version)), createdAt: now, updatedAt: now,
  })
  await Contribution.collection.insertMany([
    { project: insertedId, contributor: owner, version: 1, parentVersion: null, skillsAdded: [], createdAt: now, updatedAt: now },
    ...versions.map((v) => ({
      project: insertedId, contributor: owner, version: v.version, createdAt: now, updatedAt: now,
      ...(v.parentVersion === undefined ? {} : { parentVersion: v.parentVersion }),
      ...(v.skillsAdded === undefined ? {} : { skillsAdded: v.skillsAdded }),
      ...(v.needs === undefined ? {} : { needs: v.needs }),
    })),
  ])
  return insertedId
}

async function derived(id: Types.ObjectId) {
  const project = await Project.findById(id).lean()
  const versions = await Contribution.find({ project: id }).lean()
  return effectiveNeeds(project!, versions)
}

async function stored(id: Types.ObjectId) {
  const versions = await Contribution.find({ project: id }).sort({ version: 1 }).lean()
  return versions.map((v) => [v.version, v.needs])
}

describe('reading needs from versions saved before they were stored', () => {
  it('gives version 1 the project needs and a later version what its added parts leave', async () => {
    const id = await legacyProject(['Bass', 'Drums'], [{ version: 2, parentVersion: 1, skillsAdded: ['Bass'] }])
    const needs = await derived(id)
    expect(needs.get(1)).toEqual({ needs: ['Bass', 'Drums'], needNotes: {} })
    expect(needs.get(2)).toEqual({ needs: ['Drums'], needNotes: {} })
  })

  it('derives a grandchild from its derived parent, and a version with no added parts inherits', async () => {
    const id = await legacyProject(['Bass', 'Drums', 'Vocals'], [
      { version: 2, parentVersion: 1, skillsAdded: ['Bass'] },
      { version: 3, parentVersion: 2, skillsAdded: ['Drums'] },
      { version: 4, parentVersion: 3 },
    ])
    const needs = await derived(id)
    expect(needs.get(3)!.needs).toEqual(['Vocals'])
    expect(needs.get(4)!.needs).toEqual(['Vocals'])
  })

  it('follows the recorded parent, and the previous version when none was recorded', async () => {
    const id = await legacyProject(['Bass', 'Drums'], [
      { version: 2, skillsAdded: ['Bass'] },
      { version: 3, parentVersion: 1, skillsAdded: ['Drums'] },
    ])
    const needs = await derived(id)
    expect(needs.get(2)!.needs).toEqual(['Drums'])
    expect(needs.get(3)!.needs).toEqual(['Bass'])
  })

  it('gives version 1 the project descriptions, and a child keeps one only while the need remains', async () => {
    const id = await legacyProject(['Other Strings', 'Bass'], [
      { version: 2, parentVersion: 1, skillsAdded: ['Bass'] },
      { version: 3, parentVersion: 1, skillsAdded: ['Other Strings'] },
    ], { 'Other Strings': 'cello' })
    const needs = await derived(id)
    expect(needs.get(1)!.needNotes).toEqual({ 'Other Strings': ['cello'] })
    expect(needs.get(2)).toEqual({ needs: ['Other Strings'], needNotes: { 'Other Strings': ['cello'] } })
    expect(needs.get(3)).toEqual({ needs: ['Bass'], needNotes: {} })
  })

  it('derives from a single-string description as from a one-item list', async () => {
    const id = await legacyProject(['Other Strings', 'Bass'], [
      { version: 2, parentVersion: 1, skillsAdded: ['Other Strings'] },
    ], { 'Other Strings': 'viola' })
    const needs = await derived(id)
    expect(needs.get(1)).toEqual({ needs: ['Other Strings', 'Bass'], needNotes: { 'Other Strings': ['viola'] } })
    expect(needs.get(2)).toEqual({ needs: ['Bass'], needNotes: {} })
  })

  it('gives a described need one slot per description when deriving', async () => {
    const id = await legacyProject(['Other Strings'], [
      { version: 2, parentVersion: 1, skillsAdded: ['Other Strings'] },
    ], { 'Other Strings': ['viola', 'contrabass'] })
    expect((await derived(id)).get(2)).toEqual({ needs: ['Other Strings'], needNotes: { 'Other Strings': ['contrabass'] } })
  })

  it('prefers stored needs over derivation, including a stored empty list', async () => {
    const id = await legacyProject(['Bass', 'Drums'], [
      { version: 2, parentVersion: 1, skillsAdded: ['Bass'], needs: [] },
      { version: 3, parentVersion: 2, skillsAdded: [] },
    ])
    const needs = await derived(id)
    expect(needs.get(2)!.needs).toEqual([])
    expect(needs.get(3)!.needs).toEqual([])
  })
})

describe('writing derived needs onto versions', () => {
  it('stores derived needs on versions without them and leaves stored needs alone', async () => {
    const id = await legacyProject(['Bass', 'Drums'], [
      { version: 2, parentVersion: 1, skillsAdded: ['Bass'] },
      { version: 3, parentVersion: 1, skillsAdded: [], needs: ['Keys'] },
    ])
    await materializeVersionNeeds(id)
    expect(await stored(id)).toEqual([[1, ['Bass', 'Drums']], [2, ['Drums']], [3, ['Keys']]])
  })

  it('never overwrites needs an author stores between its read and its write', async () => {
    const id = await legacyProject(['Bass', 'Drums'], [{ version: 2, parentVersion: 1, skillsAdded: ['Bass'] }])
    // The author of version 2 saves its needs in the window before materialization writes.
    const original = Contribution.updateOne.bind(Contribution)
    vi.spyOn(Contribution, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Contribution.collection.updateMany({ project: id }, { $set: { needs: ['Keys'] } })
        .then(() => original(...args))) as unknown as typeof Contribution.updateOne)
    await materializeVersionNeeds(id)
    expect(await stored(id)).toEqual([[1, ['Keys']], [2, ['Keys']]])
  })

  it('changes nothing when run a second time', async () => {
    const id = await legacyProject(['Bass'], [{ version: 2, parentVersion: 1, skillsAdded: ['Bass'] }])
    await materializeVersionNeeds(id)
    const first = await Contribution.find({ project: id }).sort({ version: 1 }).lean()
    await materializeVersionNeeds(id)
    expect(await Contribution.find({ project: id }).sort({ version: 1 }).lean()).toEqual(first)
  })

  it('stores a derived description with its need', async () => {
    const id = await legacyProject(['Other Strings'], [], { 'Other Strings': 'cello' })
    await materializeVersionNeeds(id)
    const v1 = await Contribution.findOne({ project: id, version: 1 }).lean()
    expect(v1!.needs).toEqual(['Other Strings'])
    expect(Object.fromEntries(Object.entries(v1!.needNotes ?? {}))).toEqual({ 'Other Strings': ['cello'] })
  })
})

describe('the project summary of its versions’ needs', () => {
  it('lists every published version’s needs in vocabulary order with the lowest version’s description', async () => {
    const id = await legacyProject(['Other Strings'], [
      { version: 2, parentVersion: 1, skillsAdded: [], needs: ['Bass', 'Vocals', 'Other Strings'] },
    ], { 'Other Strings': 'cello' })
    await Contribution.updateOne({ project: id, version: 1 }, { $set: { needs: ['Other Strings'], needNotes: { 'Other Strings': ['cello'] } } })
    await Contribution.updateOne({ project: id, version: 2 }, { $set: { needNotes: { 'Other Strings': ['viola'] } } })
    await refreshNeedsSummary(id)
    const project = await Project.findById(id).lean()
    expect(project!.needs).toEqual(['Vocals', 'Bass', 'Other Strings'])
    expect(project!.needNotes).toEqual({ 'Other Strings': ['cello'] })
  })

  it('takes the lowest version’s whole list without merging a later version’s', async () => {
    const id = await legacyProject(['Other Strings'], [
      { version: 2, parentVersion: 1, skillsAdded: [], needs: ['Other Strings'] },
    ])
    await Contribution.updateOne({ project: id, version: 1 }, { $set: { needs: ['Other Strings'], needNotes: { 'Other Strings': ['viola', 'cello'] } } })
    await Contribution.updateOne({ project: id, version: 2 }, { $set: { needNotes: { 'Other Strings': ['contrabass'] } } })
    await refreshNeedsSummary(id)
    expect((await Project.findById(id).lean())!.needNotes).toEqual({ 'Other Strings': ['viola', 'cello'] })
  })

  it('leaves out a version not yet published', async () => {
    const id = await legacyProject(['Bass'], [])
    await materializeVersionNeeds(id)
    await Contribution.create({ project: id, contributor: owner, version: 2, parentVersion: 1, needs: ['Keys'] })
    await refreshNeedsSummary(id)
    expect((await Project.findById(id).lean())!.needs).toEqual(['Bass'])
  })

  it('updates a project saved without a revision counter, and stores the counter', async () => {
    const id = await legacyProject(['Bass'], [])
    await Contribution.updateOne({ project: id, version: 1 }, { $set: { needs: ['Drums'] } })
    await refreshNeedsSummary(id)
    const project = await Project.collection.findOne({ _id: id })
    expect(project!.needs).toEqual(['Drums'])
    expect(project!.needsRevision).toBe(1)
  })

  it('gives up quietly after losing every attempt, and when the database fails', async () => {
    const id = await legacyProject(['Bass'], [])
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(Project, 'updateOne').mockResolvedValue({ matchedCount: 0 } as never)
    await expect(refreshNeedsSummary(id)).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/not updated after 5 attempts/))
    vi.spyOn(Project, 'findById').mockImplementation(() => { throw new Error('connection lost') })
    await expect(refreshNeedsSummary(id)).resolves.toBeUndefined()
    expect(warn).toHaveBeenLastCalledWith(expect.stringMatching(/was not updated/), expect.any(Error))
  })

  it('does not count as activity on the project', async () => {
    const id = await legacyProject(['Bass'], [])
    const before = (await Project.collection.findOne({ _id: id }))!.updatedAt
    await Contribution.updateOne({ project: id, version: 1 }, { $set: { needs: ['Drums'] } })
    await refreshNeedsSummary(id)
    expect((await Project.collection.findOne({ _id: id }))!.updatedAt).toEqual(before)
  })

  it('retries when another write lands between its read and its update, keeping both writes', async () => {
    const id = await legacyProject(['Bass'], [{ version: 2, parentVersion: 1, skillsAdded: [] }])
    await materializeVersionNeeds(id)
    await Contribution.updateOne({ project: id, version: 1 }, { $set: { needs: ['Drums'] } })
    // Another request changes version 2's needs and bumps the revision in the
    // window between this refresh's read and its conditional update.
    const original = Project.updateOne.bind(Project)
    vi.spyOn(Project, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Promise.all([
        Contribution.collection.updateOne({ project: id, version: 2 }, { $set: { needs: ['Keys'] } }),
        Project.collection.updateOne({ _id: id }, { $inc: { needsRevision: 1 } }),
      ]).then(() => original(...args))) as unknown as typeof Project.updateOne)
    await refreshNeedsSummary(id)
    const project = await Project.collection.findOne({ _id: id })
    expect(project!.needs).toEqual(['Drums', 'Keys'])
    expect(project!.needsRevision).toBe(2)
  })
})

describe('schemas', () => {
  it('saves a project that needs nothing', async () => {
    await expect(Project.create({ owner, title: 'Done', needs: [] })).resolves.toBeDefined()
  })

  it('reads a version saved without needs back with the field absent', async () => {
    const id = new Types.ObjectId()
    await Contribution.create({ project: id, contributor: owner, version: 1, parentVersion: null })
    const v = await Contribution.findOne({ project: id }).lean()
    expect(v).not.toHaveProperty('needs')
  })
})
