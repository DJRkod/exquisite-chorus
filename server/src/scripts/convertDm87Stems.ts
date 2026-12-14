// Converts the live Dm87 project from full mixes to stems, in place. Every
// version keeps its number, author, note, approval, parent and needs:
//   v1 (CS) plays the Drums and 303 stems;
//   v2 (409) keeps both and adds the Bass stem;
//   v4 (RAB) keeps v2's three and adds the guitar solo stem;
//   v5 (UIUC Web) keeps v1's two and plays its own 12-second bass as a stem,
//   with its MIDI file unchanged.
// Every stem plays at full volume, unmuted: the four stem files reproduce each
// old mix at that balance. The conversion refuses, writing nothing, unless
// Dm87's versions are exactly 1, 2, 4 and 5 with those authors and parents.
//
// A dry run by default: it checks Dm87 and the stem files and writes nothing.
// --apply uploads the four stem files to storage, gives each version its stems
// and marks Dm87 as a stems project. Each version keeps its old mix as its
// `premix`, still claimed, so nothing is lost if the result sounds wrong, and
// deleting the version deletes it too. Once the converted versions have been
// played on the site, --release-premixes lets exactly those kept mixes go for
// the leftover sweep, whatever versions were added or deleted since.
// Running --apply again after a failure finishes the job without uploading a
// stem twice, and never rewrites a version that already plays stems, so a
// balance or finished mix its author saved stays. It prints counts and version
// numbers only.
//
//   npm run convert:dm87 -- <folder-with-the-four-stems>                       dry run
//   npm run convert:dm87 -- <folder-with-the-four-stems> --apply               write
//   npm run convert:dm87 -- --release-premixes                                  release the old mixes
//   npm run convert:dm87 -- ... --env-file <f>                                 use another env file
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { NewStem, Skill, StemEntry } from '@exquisite-chorus/shared'
import { UPLOAD_LIMITS } from '@exquisite-chorus/shared/recordings'
import { addedParts, planStems } from '@exquisite-chorus/shared/stems'
import type { Types } from 'mongoose'
import { User } from '../auth/user.model.js'
import { createS3Client, s3Storage, type Storage } from '../storage/s3.js'
import { loadConfig } from '../config.js'
import { connectDb, disconnectDb } from '../db.js'
import { Contribution, toStoredStem, type ContributionFields } from '../models/contribution.model.js'
import { Project } from '../models/project.model.js'
import { loadSeedEnvFile } from '../models/seed.js'
import { releaseForRemoval } from '../projects/routes.js'
import { AUDIO_KIND, Recording } from '../recordings/recording.model.js'
import { sweepIn, SWEEP_UNCONFIRMED_MS } from '../recordings/sweep.js'
import { materializeVersionNeeds } from '../versionNeeds.js'
import { FILES, flacDurationMs, PROJECT_TITLE } from './demoAudio.js'

export const OWNER_NAME = 'CS'
export const STEM_FILES = { ...FILES, guitarSolo: 'Dm87 4 Guitar solo.flac' } as const
type StemFile = keyof typeof STEM_FILES

const CONTENT_TYPE = 'audio/flac'

/** One stem a version adds: a file from the folder, or (v5) the recording it already has. */
interface AddedStem {
  file: StemFile | 'own recording'
  labels: Skill[]
  name?: string
}

interface VersionPlan {
  version: number
  author: string
  parent: number | null
  adds: AddedStem[]
}

/** Dm87 as it must be before converting, and what each version adds. In build order. */
const PLAN: readonly VersionPlan[] = [
  {
    version: 1,
    author: 'CS',
    parent: null,
    adds: [
      { file: 'drums', labels: ['Drums'] },
      { file: 'synth', labels: ['Synth'], name: '303' },
    ],
  },
  { version: 2, author: '409', parent: 1, adds: [{ file: 'bass', labels: ['Bass'] }] },
  { version: 4, author: 'RAB', parent: 2, adds: [{ file: 'guitarSolo', labels: ['Electric guitar'], name: 'Guitar solo' }] },
  { version: 5, author: 'UIUC Web', parent: 1, adds: [{ file: 'own recording', labels: ['Bass'] }] },
]

const EXPECTED_VERSIONS = PLAN.map((p) => p.version)

/** Settings the conversion needs, all of them for every mode, so the dry run finds a gap before --apply. */
const REQUIRED_SETTINGS = ['MONGODB_URI', 'S3_BUCKET', 'AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'] as const

/** The names of required settings that are missing or blank; never their values. */
export function missingSettings(env: NodeJS.ProcessEnv): string[] {
  return REQUIRED_SETTINGS.filter((name) => !env[name]?.trim())
}

export type Mode = 'dry-run' | 'apply' | 'release-premixes'

export interface Dm87Report {
  /** Dm87's version numbers, as checked. */
  versions: number[]
  /** Stem files not uploaded yet (uploaded by --apply). */
  toUpload: number
  /** Stem files an earlier --apply already uploaded. */
  alreadyUploaded: number
  /** Versions given their stems. */
  versionsConverted: number
  /** Old mixes released for removal. */
  premixesReleased: number
}

type Log = (line: string) => void
type Version = ContributionFields & { _id: Types.ObjectId }

const listed = (numbers: readonly number[]) => numbers.join(', ')

interface Dm87 {
  projectId: Types.ObjectId
  stems: boolean
  versions: Map<number, Version>
}

/** Dm87 and its versions as they are now, whatever they are. */
async function findDm87(): Promise<Dm87> {
  const titled = await Project.find({ title: PROJECT_TITLE }, { owner: 1, stems: 1 }).lean()
  const owners = await User.find({ _id: { $in: titled.map((p) => p.owner) }, displayName: OWNER_NAME }, { _id: 1 }).lean()
  const found = titled.filter((p) => owners.some((o) => o._id.equals(p.owner)))
  if (found.length !== 1) {
    throw new Error(`Found ${found.length} projects titled ${PROJECT_TITLE} owned by ${OWNER_NAME}; expected one. Nothing was written.`)
  }
  const [project] = found
  const list = (await Contribution.find({ project: project._id }).sort({ version: 1 }).lean()) as Version[]
  return { projectId: project._id, stems: project.stems === true, versions: new Map(list.map((v) => [v.version, v])) }
}

/** Each planned version's author, or an error naming everything in Dm87 that differs from the plan. */
async function checkPlan(versions: Map<number, Version>): Promise<Map<number, Types.ObjectId>> {
  const list = [...versions.values()]
  const numbers = list.map((v) => v.version)
  const problems: string[] = []
  const unexpected = numbers.filter((n) => !EXPECTED_VERSIONS.includes(n))
  const missing = EXPECTED_VERSIONS.filter((n) => !numbers.includes(n))
  if (unexpected.length) problems.push(`unexpected ${unexpected.map((n) => `v${n}`).join(', ')}`)
  if (missing.length) problems.push(`missing ${missing.map((n) => `v${n}`).join(', ')}`)

  const names = new Map(
    (await User.find({ _id: { $in: list.map((v) => v.contributor) } }, { displayName: 1 }).lean()).map((u) => [String(u._id), u.displayName]),
  )
  for (const expected of PLAN) {
    const v = versions.get(expected.version)
    if (!v) continue
    const author = names.get(String(v.contributor))
    if (author !== expected.author) problems.push(`v${v.version} is by ${author ?? 'a missing user'}, expected ${expected.author}`)
    // Versions saved before parents existed built on the one before them.
    const parent = v.version === 1 ? null : (v.parentVersion ?? v.version - 1)
    if (parent !== expected.parent) problems.push(`v${v.version} builds on v${parent}, expected v${expected.parent}`)
    if (expected.adds.some((a) => a.file === 'own recording') && !ownRecording(v)) {
      problems.push(`v${v.version} has no recording to keep as its stem`)
    }
  }
  if (problems.length) {
    throw new Error(`${PROJECT_TITLE} has versions ${listed(numbers)}, expected ${listed(EXPECTED_VERSIONS)}: ${problems.join('; ')}. Nothing was written.`)
  }
  return new Map(PLAN.map((p) => [p.version, versions.get(p.version)!.contributor]))
}

/** A version's own audio: its full mix before converting, the stem it added after. */
function ownRecording(v: Version): Types.ObjectId | undefined {
  return v.recording ?? v.stems?.find((s) => s.addedIn === v.version)?.recording
}

/** Each stem file's bytes and length; refuses a missing file or one without a FLAC length. */
async function readStemFiles(folder: string): Promise<Map<StemFile, { bytes: Uint8Array; durationMs: number }>> {
  const files = new Map<StemFile, { bytes: Uint8Array; durationMs: number }>()
  for (const [file, name] of Object.entries(STEM_FILES) as [StemFile, string][]) {
    const bytes = await readFile(path.join(folder, name)).catch(() => {
      throw new Error(`Missing stem file: ${name}. Nothing was written.`)
    })
    const durationMs = flacDurationMs(bytes)
    if (durationMs === undefined) throw new Error(`Not a FLAC file with a length: ${name}. Nothing was written.`)
    files.set(file, { bytes, durationMs })
  }
  return files
}

/** Which version's author owns each stem file: the version that adds it. */
function fileOwners(authors: Map<number, Types.ObjectId>): Map<StemFile, Types.ObjectId> {
  const owners = new Map<StemFile, Types.ObjectId>()
  for (const plan of PLAN) {
    for (const added of plan.adds) if (added.file !== 'own recording') owners.set(added.file, authors.get(plan.version)!)
  }
  return owners
}

/** A stem file uploaded by an earlier --apply: ready, claimed for Dm87, its author's, under its file name. */
async function uploadedStem(file: StemFile, owner: Types.ObjectId, projectId: Types.ObjectId): Promise<Types.ObjectId | undefined> {
  const found = await Recording.findOne({ owner, name: STEM_FILES[file], project: projectId, status: 'ready', kind: AUDIO_KIND }, { _id: 1 }).lean()
  return found?._id
}

/**
 * Uploads one stem the way the app does (presign, form POST to storage,
 * promote from pending/ to audio/), then makes its recording ready and claimed
 * for Dm87. A failure before the last step leaves a pending recording for the
 * leftover sweep, which a later run never reuses.
 */
async function uploadStem(
  storage: Storage,
  stem: { name: string; bytes: Uint8Array; durationMs: number },
  owner: Types.ObjectId,
  projectId: Types.ObjectId,
): Promise<Types.ObjectId> {
  const uuid = randomUUID()
  const pendingKey = `pending/${String(owner)}/${uuid}`
  const key = `audio/${String(owner)}/${uuid}`
  const rec = await Recording.create({
    owner,
    kind: 'audio',
    status: 'pending',
    pendingKey,
    contentType: CONTENT_TYPE,
    name: stem.name,
    sweepAt: sweepIn(SWEEP_UNCONFIRMED_MS),
  })
  const target = await storage.presignUpload({ key: pendingKey, contentType: CONTENT_TYPE, maxBytes: UPLOAD_LIMITS.audio.bytes })
  const form = new FormData()
  for (const [field, value] of Object.entries(target.fields)) form.append(field, value)
  form.append('file', new Blob([stem.bytes], { type: CONTENT_TYPE }), stem.name)
  // Only the status is reported: the upload link and its fields stay out of the output.
  const res = await fetch(target.url, { method: 'POST', body: form }).catch(() => null)
  if (!res?.ok) throw new Error(`Uploading ${stem.name} failed: ${res ? `HTTP ${res.status}` : 'no response'}`)
  await storage.promote(pendingKey, key)
  await Recording.updateOne(
    { _id: rec._id, status: 'pending' },
    {
      $set: { status: 'ready', key, size: stem.bytes.length, durationMs: stem.durationMs, format: 'flac', project: projectId },
      $unset: { sweepAt: 1 },
    },
  )
  // Best effort, as on confirm: the bucket's lifecycle rule expires pending/ anyway.
  await storage.deleteObject(pendingKey).catch(() => {})
  return rec._id
}

/** Every version's stems, built from its base with the shared stems rules, in plan order. */
function buildStems(
  versions: Map<number, Version>,
  authors: Map<number, Types.ObjectId>,
  recordings: Map<StemFile, Types.ObjectId>,
): Map<number, StemEntry[]> {
  const built = new Map<number, StemEntry[]>()
  for (const plan of PLAN) {
    const base = plan.parent === null ? [] : built.get(plan.parent)!
    const newStems: NewStem[] = plan.adds.map((added) => ({
      recordingId: String(added.file === 'own recording' ? ownRecording(versions.get(plan.version)!) : recordings.get(added.file)),
      labels: added.labels,
      ...(added.name ? { name: added.name } : {}),
    }))
    const result = planStems({
      base,
      choices: base.map((stem) => ({ recordingId: stem.recordingId, action: 'keep' as const })),
      newStems,
      sender: String(authors.get(plan.version)),
      version: plan.version,
    })
    if (!result.ok) throw new Error(`Could not build v${plan.version}'s stems (${result.error}). Versions so far keep what they had.`)
    built.set(plan.version, result.stems)
  }
  return built
}

/** The versions that keep an old mix, as `v1, v2` (or 'none'). */
function withPremix(versions: Iterable<Pick<Version, 'version' | 'premix'>>): string {
  const numbers = [...versions].filter((v) => v.premix).map((v) => `v${v.version}`)
  return numbers.length ? numbers.join(', ') : 'none'
}

/**
 * Lets go of the old mixes the versions still keep, and only those: never a
 * file a send in flight has just claimed. Versions added or deleted since
 * --apply don't matter; a deleted version took its old mix with it.
 */
async function releasePremixes({ projectId, stems: converted, versions }: Dm87, log: Log): Promise<number> {
  const unconverted = [...versions.values()].filter((v) => !v.stems).map((v) => `v${v.version}`)
  if (!converted || unconverted.length) {
    const which = unconverted.length ? ` (${unconverted.join(', ')} still play a full mix)` : ''
    throw new Error(`${PROJECT_TITLE} is not converted yet${which}: run --apply first. Nothing was released.`)
  }
  const premixes = [...versions.values()].flatMap((v) => (v.premix ? [v.premix] : []))
  const kept = withPremix(versions.values())
  await releaseForRemoval(premixes, projectId)
  await Contribution.updateMany({ project: projectId, premix: { $exists: true } }, { $unset: { premix: 1 } }, { timestamps: false })
  log(`Released ${premixes.length} old mixes for removal (kept by ${kept}); the leftover sweep deletes them.`)
  return premixes.length
}

export async function convertDm87Stems({
  folder,
  mode,
  storage,
  log,
}: {
  /** Holds the four stem files; unused by --release-premixes. */
  folder: string
  mode: Mode
  storage: Storage | null
  log: Log
}): Promise<Dm87Report> {
  log(
    mode === 'dry-run'
      ? 'Dry run: nothing is written. Add --apply to write.'
      : mode === 'apply'
        ? `Converting ${PROJECT_TITLE} to stems (--apply).`
        : `Releasing ${PROJECT_TITLE}'s old mixes (--release-premixes).`,
  )
  const dm87 = await findDm87()
  const { projectId, stems: converted, versions } = dm87
  const numbers = [...versions.keys()]
  const report: Dm87Report = { versions: numbers, toUpload: 0, alreadyUploaded: 0, versionsConverted: 0, premixesReleased: 0 }

  if (mode === 'release-premixes') {
    log(`${PROJECT_TITLE} has versions ${listed(numbers)}.`)
    report.premixesReleased = await releasePremixes(dm87, log)
    return report
  }

  const authors = await checkPlan(versions)
  log(`${PROJECT_TITLE} has versions ${listed(numbers)} with the expected authors and parents.`)

  const files = await readStemFiles(folder)
  const owners = fileOwners(authors)
  const recordings = new Map<StemFile, Types.ObjectId>()
  for (const file of files.keys()) {
    const existing = await uploadedStem(file, owners.get(file)!, projectId)
    if (existing) recordings.set(file, existing)
  }
  report.alreadyUploaded = recordings.size
  report.toUpload = files.size - recordings.size
  const unconverted = [...versions.values()].filter((v) => !v.stems)
  const done = [...versions.values()].filter((v) => v.stems).map((v) => v.version)
  // The old mix each unconverted version keeps: its full mix, unless that becomes its own stem.
  const premixOf = (v: Version) => (PLAN.find((p) => p.version === v.version)!.adds.some((a) => a.file === 'own recording') ? undefined : v.recording)
  const keeping = withPremix(unconverted.map((v) => ({ version: v.version, premix: premixOf(v) })))
  const alreadyNote = done.length ? `; ${done.map((n) => `v${n}`).join(', ')} already play stems and are left as they are` : ''

  if (mode === 'dry-run') {
    log(`Would upload ${report.toUpload} stem files (${report.alreadyUploaded} already uploaded).`)
    log(unconverted.length
      ? `Would give versions ${listed(unconverted.map((v) => v.version))} their stems${alreadyNote}.`
      : `All versions already play stems; nothing to convert.`)
    if (unconverted.length) log(`Would keep the old mixes of ${keeping} on their versions until --release-premixes.`)
    log(converted ? `${PROJECT_TITLE} is already a stems project.` : `Would mark ${PROJECT_TITLE} as a stems project.`)
    return report
  }

  if (!storage) throw new Error('Storage is not configured. Nothing was written.')
  for (const [file, stem] of files) {
    if (recordings.has(file)) continue
    recordings.set(file, await uploadStem(storage, { name: STEM_FILES[file], ...stem }, owners.get(file)!, projectId))
  }
  log(`Uploaded ${report.toUpload} stem files (${report.alreadyUploaded} already uploaded).`)

  // Store the needs each version derives before its added parts change (see versionNeeds.ts).
  if (unconverted.length) await materializeVersionNeeds(projectId)
  const built = buildStems(versions, authors, recordings)
  for (const v of unconverted) {
    const stems = built.get(v.version)!
    // Every version uploads audio, so its MIDI or text files never count as added parts.
    const skillsAdded = addedParts({ stems, version: v.version, finishedMixTags: null, attachmentParts: [] })
    const premix = premixOf(v)
    // Only a version still without stems, so a rerun never overwrites what its author saved since.
    const result = await Contribution.updateOne(
      { _id: v._id, stems: { $exists: false } },
      { $set: { stems: stems.map(toStoredStem), skillsAdded, ...(premix ? { premix } : {}) }, $unset: { recording: 1 } },
      { runValidators: true, timestamps: false },
    )
    report.versionsConverted += result.modifiedCount
  }
  await Project.updateOne({ _id: projectId }, { $set: { stems: true } }, { timestamps: false })
  log(unconverted.length
    ? `Versions ${listed(unconverted.map((v) => v.version))} now play stems${alreadyNote}; ${PROJECT_TITLE} is a stems project.`
    : `All versions already play stems and are left as they are; ${PROJECT_TITLE} is a stems project.`)
  if (unconverted.length) log(`Kept the old mixes of ${keeping} on their versions.`)
  log('The old mixes stay claimed. After listening to the converted versions, run again with --release-premixes.')
  return report
}

/** A message with any link replaced, so an error can't print a connection string or an upload link. */
function withoutLinks(message: string): string {
  return message.replace(/[a-z][a-z\d+.-]*:\/\/\S+/gi, '<link>')
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--')
  const apply = args.includes('--apply')
  const release = args.includes('--release-premixes')
  const envFlag = args.indexOf('--env-file')
  const folder = args.find((arg, i) => !arg.startsWith('--') && !(envFlag !== -1 && i === envFlag + 1))
  if ((apply && release) || (!folder && !release)) {
    console.error('Usage: npm run convert:dm87 -- <folder-with-the-four-stems> [--apply] [--env-file <f>]')
    console.error('       npm run convert:dm87 -- --release-premixes [--env-file <f>]')
    process.exitCode = 2
    return
  }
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
    await convertDm87Stems({
      // npm runs the script from server/; a relative folder means where the command was typed.
      folder: path.resolve(process.env.INIT_CWD ?? process.cwd(), folder ?? '.'),
      mode: apply ? 'apply' : release ? 'release-premixes' : 'dry-run',
      storage: s3Storage(createS3Client(config), config.aws.bucket),
      log: (line) => console.log(line),
    })
  } catch (err) {
    console.error('Conversion stopped:', withoutLinks(err instanceof Error ? err.message : 'unknown error'))
    process.exitCode = 1
  } finally {
    await disconnectDb()
  }
}

// Run as a script, not on import.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
