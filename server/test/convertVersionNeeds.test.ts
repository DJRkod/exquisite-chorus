// The opt-in conversion that stores every version's needs: a dry run reports
// and writes nothing, --apply writes, and converted projects are left alone.
import { Types } from 'mongoose'
import { beforeAll, describe, expect, it } from 'vitest'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { convertVersionNeeds } from '../src/scripts/convertVersionNeeds.js'

beforeAll(async () => {
  await Project.init()
  await Contribution.init()
})

async function legacyProject() {
  const now = new Date()
  const owner = new Types.ObjectId()
  const { insertedId } = await Project.collection.insertOne({
    owner, title: 'Old Song', needs: ['Drums', 'Bass'], status: 'open', currentVersion: 2, createdAt: now, updatedAt: now,
  })
  await Contribution.collection.insertMany([
    { project: insertedId, contributor: owner, version: 1, parentVersion: null, skillsAdded: [], createdAt: now, updatedAt: now },
    { project: insertedId, contributor: new Types.ObjectId(), version: 2, parentVersion: 1, skillsAdded: ['Bass'], createdAt: now, updatedAt: now },
  ])
  return insertedId
}

async function snapshot() {
  return {
    projects: await Project.collection.find().toArray(),
    versions: await Contribution.collection.find().sort({ version: 1 }).toArray(),
  }
}

function collect() {
  const lines: string[] = []
  return { lines, log: (line: string) => lines.push(line) }
}

describe('convertVersionNeeds', () => {
  it('reports each version’s derived needs on a dry run and changes nothing', async () => {
    await legacyProject()
    const before = await snapshot()
    const { lines, log } = collect()
    expect(await convertVersionNeeds({ apply: false, log })).toEqual({ projects: 1, toConvert: 1 })
    const report = lines.join('\n')
    expect(report).toContain('Old Song')
    expect(report).toContain('v1 needs Drums, Bass')
    expect(report).toContain('v2 needs Drums')
    expect(report).toContain('summary Bass, Drums')
    expect(report).toMatch(/dry run/i)
    expect(await snapshot()).toEqual(before)
  })

  it('stores the needs and the summary with --apply, and finds nothing to do the second time', async () => {
    const id = await legacyProject()
    await convertVersionNeeds({ apply: true, log: () => {} })
    const versions = await Contribution.find({ project: id }).sort({ version: 1 }).lean()
    expect(versions.map((v) => v.needs)).toEqual([['Drums', 'Bass'], ['Drums']])
    expect((await Project.findById(id).lean())!.needs).toEqual(['Bass', 'Drums'])

    const before = await snapshot()
    const { lines, log } = collect()
    expect(await convertVersionNeeds({ apply: true, log })).toEqual({ projects: 1, toConvert: 0 })
    expect(lines.join('\n')).toMatch(/nothing to convert/i)
    expect(await snapshot()).toEqual(before)
  })

  it('repairs a summary that drifted from versions whose needs are all stored', async () => {
    const owner = new Types.ObjectId()
    const project = await Project.create({ owner, title: 'Drifted', needs: ['Keys'] })
    await Contribution.create({ project: project._id, contributor: owner, version: 1, parentVersion: null, needs: ['Bass'] })
    const { lines, log } = collect()
    expect(await convertVersionNeeds({ apply: false, log })).toEqual({ projects: 1, toConvert: 1 })
    expect(lines.join('\n')).toMatch(/Drifted .*: summary Bass$/m)
    await convertVersionNeeds({ apply: true, log: () => {} })
    expect((await Project.findById(project._id).lean())!.needs).toEqual(['Bass'])
  })

  it('leaves a project created with version needs alone', async () => {
    const owner = new Types.ObjectId()
    const project = await Project.create({ owner, title: 'New Song', needs: ['Keys'] })
    await Contribution.create({ project: project._id, contributor: owner, version: 1, parentVersion: null, needs: ['Keys'] })
    const before = await snapshot()
    const { lines, log } = collect()
    expect(await convertVersionNeeds({ apply: true, log })).toEqual({ projects: 1, toConvert: 0 })
    expect(lines.join('\n')).not.toContain('New Song')
    expect(await snapshot()).toEqual(before)
  })
})
