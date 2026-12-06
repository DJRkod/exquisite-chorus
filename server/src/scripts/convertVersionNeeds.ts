// Stores every version's needs on projects saved before versions had their
// own. The app already reads those projects correctly and converts each one on
// its first needs change, so this is optional: it lets the tolerant read be
// removed later. A dry run by default: it prints what each project would get
// and writes nothing. Only --apply writes.
//
//   npm run convert:needs                    dry run against the .env database
//   npm run convert:needs -- --apply         write
//   npm run convert:needs -- --env-file <f>  use another env file
import { pathToFileURL } from 'node:url'
import type { Skill } from '@exquisite-chorus/shared'
import { loadConfig } from '../config.js'
import { connectDb, disconnectDb } from '../db.js'
import { Contribution } from '../models/contribution.model.js'
import { Project } from '../models/project.model.js'
import { loadSeedEnvFile } from '../models/seed.js'
import { plainNotes } from '../notes.js'
import { effectiveNeeds, materializeVersionNeeds, needsSummary, refreshNeedsSummary } from '../versionNeeds.js'

export interface ConversionReport {
  /** Projects looked at. */
  projects: number
  /** Projects with a version to store or a summary to correct. */
  toConvert: number
}

const listed = (needs: readonly Skill[]) => (needs.length ? needs.join(', ') : 'nothing')

const sameSummary = (a: { needs: readonly Skill[]; notes: object }, b: { needs: readonly Skill[]; notes: object }) =>
  a.needs.length === b.needs.length && a.needs.every((need) => b.needs.includes(need)) &&
  JSON.stringify(Object.entries(a.notes).sort()) === JSON.stringify(Object.entries(b.notes).sort())

export async function convertVersionNeeds({ apply, log }: { apply: boolean; log: (line: string) => void }): Promise<ConversionReport> {
  log(apply ? 'Converting version needs (--apply).' : 'Dry run: nothing is written. Add --apply to write.')
  const projects = await Project.find({}, { title: 1, needs: 1, needNotes: 1, currentVersion: 1 }).sort({ _id: 1 }).lean()
  let toConvert = 0
  for (const project of projects) {
    const versions = await Contribution.find({ project: project._id }, { version: 1, parentVersion: 1, skillsAdded: 1, needs: 1, needNotes: 1 }).lean()
    const needs = effectiveNeeds(project, versions)
    const unconverted = versions.filter((v) => !v.needs).sort((a, b) => a.version - b.version)
    const published = new Map([...needs].filter(([version]) => version <= project.currentVersion))
    const summary = needsSummary(published)
    const summaryChanges = !sameSummary(
      { needs: summary.needs, notes: summary.needNotes },
      { needs: project.needs, notes: plainNotes(project.needNotes) },
    )
    if (!unconverted.length && !summaryChanges) continue
    toConvert += 1
    const parts = [
      ...unconverted.map((v) => `v${v.version} needs ${listed(needs.get(v.version)!.needs)}`),
      `summary ${listed(summary.needs)}`,
    ]
    log(`${project.title} (${String(project._id)}): ${parts.join('; ')}`)
    if (apply) {
      await materializeVersionNeeds(project._id)
      await refreshNeedsSummary(project._id)
    }
  }
  if (!toConvert) log(`Nothing to convert in ${projects.length} projects.`)
  else log(`${toConvert} of ${projects.length} projects ${apply ? 'converted' : 'would be converted'}.`)
  return { projects: projects.length, toConvert }
}

async function main(): Promise<void> {
  try {
    loadSeedEnvFile(process.argv)
    await connectDb(loadConfig(process.env).mongodbUri)
    await convertVersionNeeds({ apply: process.argv.includes('--apply'), log: (line) => console.log(line) })
  } catch (err) {
    console.error('Conversion failed:', err instanceof Error ? err.message : err)
    process.exitCode = 1
  } finally {
    await disconnectDb()
  }
}

// Run as a script, not on import.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
