// Ready recordings for tests that create projects and versions. A project
// needs its original track, and a version needs a mix unless it carries the
// MIDI or text files its added parts allow, so most tests need one of these
// before they can send anything. They are inserted straight into the database,
// as a confirmed upload leaves them, because some suites run without storage;
// the recordings suite covers the real upload and confirm steps.
import { randomUUID } from 'node:crypto'
import type { RecordingKind } from '@exquisite-chorus/shared'
import { Types } from 'mongoose'
import type request from 'supertest'
import { Recording } from '../src/recordings/recording.model.js'

const CONTENT_TYPES: Record<RecordingKind, string> = {
  audio: 'audio/mp4',
  midi: 'audio/midi',
  text: 'text/plain; charset=utf-8',
}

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

/** `body` with a fresh ready audio mix of the agent's user as its recordingId, unless it names one. */
export async function withMix<T extends object>(agent: request.Agent, body: T): Promise<T & { recordingId: string }> {
  if ('recordingId' in body) return body as T & { recordingId: string }
  return { ...body, recordingId: await readyFile(agent) }
}
