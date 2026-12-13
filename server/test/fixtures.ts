// Ready recordings and stems sends for tests that create projects and
// versions. A project needs at least one stem, and a version names every stem
// its base plays and uploads at least one file, so most tests need these
// before they can send anything. Recordings are inserted straight into the
// database, as a confirmed upload leaves them, because some suites run without
// storage; the recordings suite covers the real upload and confirm steps.
import { randomUUID } from 'node:crypto'
import type { RecordingKind, Skill } from '@exquisite-chorus/shared'
import { Types } from 'mongoose'
import type request from 'supertest'
import { Contribution } from '../src/models/contribution.model.js'
import { Project } from '../src/models/project.model.js'
import { Recording } from '../src/recordings/recording.model.js'

const CONTENT_TYPES: Record<RecordingKind, string> = {
  audio: 'audio/mp4',
  midi: 'audio/midi',
  text: 'text/plain; charset=utf-8',
}

/** What a test stem plays when the test names no part: one no test project needs, so it fills no need. */
export const TEST_STEM_LABELS: Skill[] = ['Harmonica']

/** A ready recording of `kind` owned by the agent's signed-in user; returns its id. */
export async function readyFile(agent: request.Agent, kind: RecordingKind = 'audio', name?: string): Promise<string> {
  const me = await agent.get('/api/auth/me').expect(200)
  const owner = new Types.ObjectId(me.body.data.id as string)
  const uuid = randomUUID()
  const rec = await Recording.create({
    owner,
    kind,
    status: 'ready',
    pendingKey: `pending/${owner}/${uuid}`,
    key: `audio/${owner}/${uuid}`,
    contentType: CONTENT_TYPES[kind],
    size: 1000,
    ...(name === undefined ? {} : { name }),
  })
  return String(rec._id)
}

/**
 * Keeps every stem the base version plays: `baseVersion`, or the project's
 * latest when omitted. Empty when there is no such version, so the send meets
 * the route's own refusal for a missing base.
 */
export async function keepAll(path: string, baseVersion?: number): Promise<{ recordingId: string; action: 'keep' }[]> {
  const projectId = /\/api\/projects\/([a-f\d]{24})\//i.exec(path)?.[1]
  const project = projectId ? await Project.findById(projectId, { currentVersion: 1 }).lean() : null
  if (!project) return []
  const base = await Contribution.findOne({ project: project._id, version: baseVersion ?? project.currentVersion }, { stems: 1 }).lean()
  return (base?.stems ?? []).map((stem) => ({ recordingId: String(stem.recording), action: 'keep' as const }))
}

/** What a test send may say about its one new stem; everything else passes through. */
interface StemHints {
  recordingId?: string
  skillsAdded?: string[]
  baseVersion?: number
}

/**
 * `body` as a stems send with one new audio stem of the agent's user: the
 * body's `recordingId` when it names one, else a fresh ready recording,
 * labelled with the body's `skillsAdded` (or TEST_STEM_LABELS when it has
 * none). Without `path` it is a POST /api/projects body; with the
 * contributions path it is a version that also keeps every base stem.
 */
export async function withStems<T extends object>(
  agent: request.Agent,
  body: T,
  path?: string,
): Promise<Omit<T, 'recordingId' | 'skillsAdded'> & { recordingId: string; stems?: unknown; baseStems?: unknown; newStems?: unknown }> {
  const { recordingId, skillsAdded, ...rest } = body as T & StemHints
  const stem = {
    recordingId: recordingId ?? (await readyFile(agent)),
    labels: skillsAdded?.length ? skillsAdded : TEST_STEM_LABELS,
  }
  const send = path === undefined
    ? { ...rest, stems: [stem] }
    : { ...rest, baseStems: await keepAll(path, (body as StemHints).baseVersion), newStems: [stem] }
  // The new stem's id stays readable for tests that check what happened to it;
  // it is not an enumerable part of the body, so it is never sent.
  return Object.defineProperty(send, 'recordingId', { value: stem.recordingId, enumerable: false }) as never
}
