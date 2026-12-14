// Each version of a project has its own needs, set by its author. Versions
// saved before that hold none, so their needs are derived on read: version 1
// takes what the project asked for, and a later version takes its parent's
// needs minus the ones its added parts fill (each description of an Other
// need is its own slot). Reads never write. Before any
// write that changes a project's version needs, materializeVersionNeeds stores
// the derived values, so that later changes to the project's summary cannot
// change what version 1 derives.
//
// The project keeps `needs` as a summary of every published version's needs,
// for the matched feed. refreshNeedsSummary rebuilds it after each change.
import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { SKILLS, remainingDescribedNeeds } from '@exquisite-chorus/shared/vocabulary'
import type { Types } from 'mongoose'
import { Contribution, type ContributionFields } from './models/contribution.model.js'
import { Project, type ProjectFields } from './models/project.model.js'
import { keptNotes } from './notes.js'

export interface VersionNeeds {
  needs: Skill[]
  needNotes: SkillNotes
}

type NeedsSource = Pick<ProjectFields, 'needs' | 'needNotes'>
type VersionSource = Pick<ContributionFields, 'version' | 'parentVersion' | 'skillsAdded' | 'needs' | 'needNotes'>

const SUMMARY_ATTEMPTS = 5

/** Each version's needs, by version number: stored when present, otherwise derived. */
export function effectiveNeeds(project: NeedsSource, versions: readonly VersionSource[]): Map<number, VersionNeeds> {
  const result = new Map<number, VersionNeeds>()
  // Parents are always older, so ascending order derives each parent first.
  for (const v of [...versions].sort((a, b) => a.version - b.version)) {
    if (v.needs) {
      result.set(v.version, { needs: [...v.needs], needNotes: keptNotes(v.needNotes, v.needs) })
    } else if (v.version === 1) {
      result.set(1, { needs: [...project.needs], needNotes: keptNotes(project.needNotes, project.needs) })
    } else {
      const parent = result.get(v.parentVersion ?? v.version - 1) ?? { needs: [], needNotes: {} }
      result.set(v.version, remainingDescribedNeeds(parent, v.skillsAdded ?? []))
    }
  }
  return result
}

const NEEDS_FIELDS = { version: 1, parentVersion: 1, skillsAdded: 1, needs: 1, needNotes: 1 } as const

/**
 * Stores the derived needs on every version of the project that has none, and
 * returns every version's needs. Each write requires the field to be absent,
 * so it never overwrites an author's needs and running it twice changes nothing.
 */
export async function materializeVersionNeeds(id: Types.ObjectId): Promise<Map<number, VersionNeeds>> {
  const project = await Project.findById(id, { needs: 1, needNotes: 1 }).lean()
  if (!project) return new Map()
  const versions = await Contribution.find({ project: id }, NEEDS_FIELDS).lean()
  const needs = effectiveNeeds(project, versions)
  await Promise.all(versions.filter((v) => !v.needs).map((v) => {
    const { needs: list, needNotes } = needs.get(v.version)!
    return Contribution.updateOne(
      { _id: v._id, needs: { $exists: false } },
      { $set: { needs: list, ...(Object.keys(needNotes).length ? { needNotes } : {}) } },
    )
  }))
  return needs
}

/**
 * Every need of any version in vocabulary order, each Other entry described
 * by the whole list of the lowest-numbered version that describes it.
 */
export function needsSummary(versions: ReadonlyMap<number, VersionNeeds>): VersionNeeds {
  const ascending = [...versions.entries()].sort(([a], [b]) => a - b).map(([, v]) => v)
  const needs = SKILLS.filter((skill) => ascending.some((v) => v.needs.includes(skill)))
  const needNotes: SkillNotes = {}
  for (const v of ascending) {
    for (const [entry, notes] of Object.entries(v.needNotes) as [Skill, readonly string[]][]) needNotes[entry] ??= notes
  }
  return { needs, needNotes: keptNotes(needNotes, needs) }
}

/**
 * Rebuilds the project's summary from its published versions. The write
 * succeeds only if no other summary write landed since this one's read, and
 * retries otherwise, so the last successful write saw every earlier version
 * change. It never fails the request that triggered it: the next needs write
 * or the conversion script repairs a summary it could not set. It is not
 * activity on the project, so it leaves updatedAt alone.
 */
export async function refreshNeedsSummary(id: Types.ObjectId): Promise<void> {
  try {
    for (let attempt = 0; attempt < SUMMARY_ATTEMPTS; attempt += 1) {
      const project = await Project.findById(id, { needs: 1, needNotes: 1, currentVersion: 1, needsRevision: 1 }).lean()
      if (!project) return
      const versions = await Contribution.find({ project: id, version: { $lte: project.currentVersion } }, NEEDS_FIELDS).lean()
      const { needs, needNotes } = needsSummary(effectiveNeeds(project, versions))
      const revision = project.needsRevision ?? 0
      // Projects saved before the counter have none stored; read as 0, they must match too.
      const unchanged = revision === 0 ? { $in: [0, null] } : revision
      const result = await Project.updateOne(
        { _id: id, needsRevision: unchanged },
        {
          $set: { needs, ...(Object.keys(needNotes).length ? { needNotes } : {}) },
          ...(Object.keys(needNotes).length ? {} : { $unset: { needNotes: 1 } }),
          $inc: { needsRevision: 1 },
        },
        { timestamps: false },
      )
      if (result.matchedCount === 1) return
    }
    console.warn(`Needs summary for project ${String(id)} was not updated after ${SUMMARY_ATTEMPTS} attempts`)
  } catch (err) {
    console.warn(`Needs summary for project ${String(id)} was not updated:`, err)
  }
}
