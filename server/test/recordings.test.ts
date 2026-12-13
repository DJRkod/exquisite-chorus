import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NoSuchKey,
  NotFound,
  S3Client,
} from '@aws-sdk/client-s3'
import { encodeOutline } from '@exquisite-chorus/shared/outline'
import { mockClient } from 'aws-sdk-client-mock'
import mongoose from 'mongoose'
import request from 'supertest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/user.model.js'
import { loadConfig } from '../src/config.js'
import { USAGE_WINDOW_MS } from '../src/limits/usage.model.js'
import { Contribution } from '../src/models/contribution.model.js'
import { Recording } from '../src/recordings/recording.model.js'
import { NAME_MAX } from '../src/recordings/routes.js'
import { sweepRecordings, SWEEP_UNUSED_MS } from '../src/recordings/sweep.js'
import { s3Storage } from '../src/storage/s3.js'
import { signUpConfirmed } from './accounts.js'
import { withStems } from './fixtures.js'

const BUCKET = 'chorus-audio'
const REGION = 'us-east-2'
const MAX_BYTES = 100 * 1024 * 1024
const HOUR = 60 * 60 * 1000
const config = loadConfig({ NODE_ENV: 'test', S3_BUCKET: BUCKET, AWS_REGION: REGION })

// Fake credentials: presigning is pure local crypto, and every command sent
// through the client is intercepted by aws-sdk-client-mock. No network.
const s3 = new S3Client({
  region: REGION,
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  requestChecksumCalculation: 'WHEN_REQUIRED',
})
const s3Mock = mockClient(s3)

function makeApp() {
  return createApp(config, { clientDist: null, bcryptRounds: 4, s3 })
}

const alice = { email: 'alice@example.com', password: 'correct horse', displayName: 'Alice' }
const bob = { email: 'bob@example.com', password: 'battery staple', displayName: 'Bob' }

async function signedIn(app: ReturnType<typeof makeApp>, user = alice) {
  const agent = request.agent(app)
  const res = await signUpConfirmed(agent, user)
  expect(res.status).toBe(200)
  return { agent, userId: res.body.data.id as string }
}

function decodePolicy(fields: Record<string, string>) {
  return JSON.parse(Buffer.from(fields.Policy, 'base64').toString('utf8')) as {
    expiration: string
    conditions: unknown[]
  }
}

/** A minimal hand-built MP4 (M4A) header, the start of a stored audio object. */
const M4A_HEAD = Uint8Array.from([0, 0, 0, 0x20, ...Buffer.from('ftypM4A '), 0, 0, 0, 0])

/** Answers GetObject with `head` as the object's first bytes. */
function mockHead(head: Uint8Array | string) {
  const bytes = typeof head === 'string' ? new TextEncoder().encode(head) : head
  s3Mock.on(GetObjectCommand).resolves({ Body: { transformToByteArray: async () => bytes } } as never)
}

const ETAG = '"5d41402abc4b2a76b9719d911017c592"'

function mockStoredObject(size: number, contentType: string, head: Uint8Array | string = M4A_HEAD) {
  s3Mock.on(HeadObjectCommand).resolves({ ContentLength: size, ContentType: contentType, ETag: ETAG })
  mockHead(head)
  s3Mock.on(CopyObjectCommand).resolves({})
  s3Mock.on(DeleteObjectCommand).resolves({})
}

function notFound() {
  return new NotFound({ $metadata: { httpStatusCode: 404 }, message: 'NotFound' })
}

/** Creates a pending recording through the API; returns its id and pending key. */
async function presign(agent: request.Agent, contentType = 'audio/mp4', size = 5 * 1024 * 1024) {
  const res = await agent.post('/api/recordings').send({ contentType, size }).expect(201)
  const id = res.body.data.recordingId as string
  const doc = await Recording.findById(id)
  return { id, pendingKey: doc!.pendingKey, res }
}

beforeAll(async () => {
  await Promise.all([User.init(), Recording.init(), Contribution.init()])
})

beforeEach(() => {
  s3Mock.reset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /api/recordings (presign)', () => {
  it('returns 201 with a presigned POST whose policy pins size, exact type and a pending key', async () => {
    const { agent, userId } = await signedIn(makeApp())
    const contentType = 'audio/webm;codecs=opus'
    const res = await agent.post('/api/recordings').send({ contentType, size: 12345 })
    expect(res.status).toBe(201)

    const { recordingId, url, fields } = res.body.data
    expect(mongoose.isValidObjectId(recordingId)).toBe(true)
    expect(url).toBe(`https://${BUCKET}.s3.${REGION}.amazonaws.com/`)
    expect(fields.key).toMatch(new RegExp(`^pending/${userId}/[0-9a-f-]{36}$`))
    expect(fields['Content-Type']).toBe(contentType)
    expect(fields['X-Amz-Signature']).toMatch(/^[0-9a-f]{64}$/)

    const policy = decodePolicy(fields)
    expect(policy.conditions).toContainEqual(['content-length-range', 1, MAX_BYTES])
    expect(policy.conditions).toContainEqual(['eq', '$Content-Type', contentType])
    expect(policy.conditions).toContainEqual({ key: fields.key })
    expect(policy.conditions).toContainEqual({ bucket: BUCKET })
    const expiresIn = Date.parse(policy.expiration) - Date.now()
    expect(expiresIn).toBeGreaterThan(110_000)
    expect(expiresIn).toBeLessThanOrEqual(120_000)

    const doc = await Recording.findById(recordingId)
    expect(doc?.status).toBe('pending')
    expect(doc!.sweepAt!.getTime() - Date.now()).toBeGreaterThan(HOUR - 60_000)
    expect(doc!.sweepAt!.getTime() - Date.now()).toBeLessThanOrEqual(HOUR)
    expect(doc?.pendingKey).toBe(fields.key)
    expect(String(doc?.owner)).toBe(userId)
    expect(doc?.key).toBeUndefined()
    expect(s3Mock.calls()).toHaveLength(0)
  })

  it.each([
    ['a video content type', { contentType: 'video/mp4', size: 1000 }],
    ['a size over 100 MB', { contentType: 'audio/mp4', size: MAX_BYTES + 1 }],
    ['a zero size', { contentType: 'audio/mp4', size: 0 }],
    ['a fractional size', { contentType: 'audio/mp4', size: 10.5 }],
    ['a string size', { contentType: 'audio/mp4', size: '1000' }],
    ['a missing content type', { size: 1000 }],
    ['an over-long content type', { contentType: `audio/${'x'.repeat(100)}`, size: 1000 }],
  ])('rejects %s with 400 and creates nothing', async (_name, body) => {
    const { agent } = await signedIn(makeApp())
    const res = await agent.post('/api/recordings').send(body)
    expect(res.status).toBe(400)
    expect(res.body.data).toBeNull()
    expect(res.body.message.length).toBeGreaterThan(0)
    expect(await Recording.countDocuments()).toBe(0)
  })

  it('accepts a 50 MB size', async () => {
    const { agent } = await signedIn(makeApp())
    await agent.post('/api/recordings').send({ contentType: 'audio/wav', size: 50 * 1024 * 1024 }).expect(201)
  })

  it('returns 401 without a session', async () => {
    const res = await request(makeApp())
      .post('/api/recordings')
      .send({ contentType: 'audio/mp4', size: 1000 })
    expect(res.status).toBe(401)
    expect(await Recording.countDocuments()).toBe(0)
  })
})

describe('POST /api/recordings/:id/confirm', () => {
  it('promotes a valid upload: copy then delete, status ready, key under audio/', async () => {
    const { agent, userId } = await signedIn(makeApp())
    const { id, pendingKey } = await presign(agent)
    mockStoredObject(5 * 1024 * 1024, 'audio/mp4')

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({ durationMs: 4200 })
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({
      id,
      ownerId: userId,
      kind: 'audio',
      status: 'ready',
      contentType: 'audio/mp4',
      size: 5 * 1024 * 1024,
      durationMs: 4200,
      outline: null,
      inProject: false,
      deleteAfter: expect.any(String),
      createdAt: expect.any(String),
    })
    // No S3 keys reach the client.
    expect(JSON.stringify(res.body)).not.toMatch(/pending\/|audio\/[0-9a-f]{24}\/|"key"|pendingKey/)

    const head = s3Mock.commandCalls(HeadObjectCommand)
    expect(head).toHaveLength(1)
    expect(head[0].args[0].input).toEqual({ Bucket: BUCKET, Key: pendingKey })

    const uuid = pendingKey.split('/').pop()
    const audioKey = `audio/${userId}/${uuid}`
    const copy = s3Mock.commandCalls(CopyObjectCommand)
    expect(copy).toHaveLength(1)
    expect(copy[0].args[0].input).toMatchObject({
      Bucket: BUCKET,
      Key: audioKey,
      CopySource: `${BUCKET}/${pendingKey}`,
      CopySourceIfMatch: ETAG,
    })

    const del = s3Mock.commandCalls(DeleteObjectCommand)
    expect(del).toHaveLength(1)
    expect(del[0].args[0].input).toEqual({ Bucket: BUCKET, Key: pendingKey })

    // Order: head, read the first bytes, copy, delete.
    const order = s3Mock.calls().map((call) => call.args[0].constructor.name)
    expect(order).toEqual(['HeadObjectCommand', 'GetObjectCommand', 'CopyObjectCommand', 'DeleteObjectCommand'])
    expect(s3Mock.commandCalls(GetObjectCommand)[0].args[0].input).toEqual({
      Bucket: BUCKET,
      Key: pendingKey,
      Range: 'bytes=0-4095',
      IfMatch: ETAG,
    })

    const doc = await Recording.findById(id)
    expect(doc?.status).toBe('ready')
    expect(doc?.key).toBe(audioKey)
  })

  it('accepts a confirm without a body (durationMs is optional)', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    const res = await agent.post(`/api/recordings/${id}/confirm`)
    expect(res.status).toBe(200)
    expect(res.body.data.durationMs).toBeNull()
  })

  it('returns an already-ready recording with 200 and no S3 calls', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    const first = await agent.post(`/api/recordings/${id}/confirm`).send({ durationMs: 1000 })
    expect(first.status).toBe(200)

    s3Mock.reset()
    const again = await agent.post(`/api/recordings/${id}/confirm`).send({ durationMs: 1000 })
    expect(again.status).toBe(200)
    expect(again.body.data).toEqual(first.body.data)
    expect(s3Mock.calls()).toHaveLength(0)
  })

  it('returns 409 and leaves the recording pending when HeadObject reports NotFound', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    s3Mock.on(HeadObjectCommand).rejects(notFound())

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(409)
    expect(res.body.data).toBeNull()
    expect((await Recording.findById(id))?.status).toBe('pending')
    expect(s3Mock.commandCalls(CopyObjectCommand)).toHaveLength(0)
  })

  it('returns 200 when HeadObject misses because a concurrent confirm already finished', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    s3Mock.on(HeadObjectCommand).callsFake(async () => {
      await Recording.updateOne(
        { _id: id },
        { status: 'ready', key: 'audio/x/y', size: 1000, contentType: 'audio/mp4' },
      )
      throw notFound()
    })

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('ready')
  })

  it('returns 409 when CopyObject reports NoSuchKey and the recording is still pending', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    s3Mock.on(HeadObjectCommand).resolves({ ContentLength: 1000, ContentType: 'audio/mp4' })
    mockHead(M4A_HEAD)
    s3Mock
      .on(CopyObjectCommand)
      .rejects(new NoSuchKey({ $metadata: { httpStatusCode: 404 }, message: 'NoSuchKey' }))

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(409)
    expect((await Recording.findById(id))?.status).toBe('pending')
  })

  it.each([
    ['an object over 100 MB', MAX_BYTES + 1, 'audio/mp4'],
    ['an empty object', 0, 'audio/mp4'],
    ['a non-audio object', 1000, 'text/html'],
  ])('rejects %s with 422, marks it rejected and deletes it', async (_name, size, type) => {
    const { agent } = await signedIn(makeApp())
    const { id, pendingKey } = await presign(agent)
    mockStoredObject(size, type)

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(422)
    expect(res.body.data).toBeNull()
    expect((await Recording.findById(id))?.status).toBe('rejected')
    expect(s3Mock.commandCalls(CopyObjectCommand)).toHaveLength(0)
    const del = s3Mock.commandCalls(DeleteObjectCommand)
    expect(del).toHaveLength(1)
    expect(del[0].args[0].input).toEqual({ Bucket: BUCKET, Key: pendingKey })
  })

  it('rejects an audio-typed object whose contents are text: 422, rejected, deleted, never promoted', async () => {
    const { agent, userId } = await signedIn(makeApp())
    const { id, pendingKey } = await presign(agent, 'audio/wav', 25)
    mockStoredObject(25, 'audio/wav', 'hello, this is not audio')

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(422)
    expect(res.body.message).toBe('Upload must be an audio file from 1 byte to 100 MB')
    const doc = await Recording.findById(id)
    expect(doc?.status).toBe('rejected')
    expect(doc?.key).toBeUndefined()
    expect(s3Mock.commandCalls(CopyObjectCommand)).toHaveLength(0)
    expect(s3Mock.commandCalls(DeleteObjectCommand).map((call) => call.args[0].input)).toEqual([
      { Bucket: BUCKET, Key: pendingKey },
    ])
    expect(JSON.stringify(s3Mock.calls().map((call) => call.args[0].input))).not.toContain(`audio/${userId}/`)

    const publish = await agent.post('/api/projects').send(await withStems(agent, { title: 'Not audio', needs: ['Bass'], recordingId: id }))
    expect(publish.status).toBe(409)
    expect(await Contribution.countDocuments()).toBe(0)
  })

  it('stores the sniffed format on a confirmed recording but never sends it', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent, 'audio/webm;codecs=opus', 1000)
    mockStoredObject(1000, 'audio/webm;codecs=opus', Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]))

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('ready')
    expect(res.body.data).not.toHaveProperty('format')
    expect((await Recording.findById(id))?.format).toBe('webm')
  })

  it('rejects an upload posted again between the check and the copy, never publishing unchecked bytes', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    // S3 refuses the copy because the pending object is no longer the version that was checked.
    s3Mock
      .on(CopyObjectCommand)
      .rejects(Object.assign(new Error('PreconditionFailed'), { name: 'PreconditionFailed', $metadata: { httpStatusCode: 412 } }))

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(422)
    const doc = await Recording.findById(id)
    expect(doc?.status).toBe('rejected')
    expect(doc?.key).toBeUndefined()
  })

  it('returns 409 and leaves the recording pending when the first-bytes read finds no object', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    s3Mock.on(GetObjectCommand).rejects(new NoSuchKey({ $metadata: { httpStatusCode: 404 }, message: 'NoSuchKey' }))

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(409)
    expect(res.body.message).toBe('The upload has not reached storage yet')
    expect((await Recording.findById(id))?.status).toBe('pending')
    expect(s3Mock.commandCalls(CopyObjectCommand)).toHaveLength(0)
  })

  it('returns 422 again for a rejected recording without touching S3', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(MAX_BYTES + 1, 'audio/mp4')
    await agent.post(`/api/recordings/${id}/confirm`).send({}).expect(422)

    s3Mock.reset()
    mockStoredObject(MAX_BYTES + 1, 'audio/mp4')
    const again = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(again.status).toBe(422)
    expect(again.body.data).toBeNull()
    expect(s3Mock.commandCalls(HeadObjectCommand)).toHaveLength(0)
    expect(s3Mock.commandCalls(CopyObjectCommand)).toHaveLength(0)
    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
    expect((await Recording.findById(id))?.status).toBe('rejected')
  })

  it('returns a generic 500 and leaves the recording pending when HeadObject is denied', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    const denied = Object.assign(new Error('Access Denied'), {
      name: 'AccessDenied',
      $metadata: { httpStatusCode: 403 },
    })
    s3Mock.on(HeadObjectCommand).rejects(denied)

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ message: 'Something went wrong on the server', data: null })
    expect((await Recording.findById(id))?.status).toBe('pending')
    expect(s3Mock.commandCalls(CopyObjectCommand)).toHaveLength(0)
    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
  })

  it('still returns 200 when deleting the pending object fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    s3Mock.on(DeleteObjectCommand).rejects(new Error('S3 hiccup'))

    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(200)
    expect((await Recording.findById(id))?.status).toBe('ready')
  })

  it.each([
    ['a zero', 0],
    ['a negative', -5],
    ['a fractional', 12.5],
    ['an over-30-minute', 30 * 60 * 1000 + 1],
    ['a string', '1000'],
  ])('rejects %s durationMs with 400 before touching S3', async (_name, durationMs) => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    const res = await agent.post(`/api/recordings/${id}/confirm`).send({ durationMs })
    expect(res.status).toBe(400)
    expect(s3Mock.calls()).toHaveLength(0)
    expect((await Recording.findById(id))?.status).toBe('pending')
  })

  it("returns 404 for another user's recording without touching S3", async () => {
    const app = makeApp()
    const { agent } = await signedIn(app, alice)
    const { id } = await presign(agent)
    const { agent: other } = await signedIn(app, bob)

    const res = await other.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(404)
    expect(res.body.data).toBeNull()
    expect(s3Mock.calls()).toHaveLength(0)
  })

  it('returns 404 for an unknown id and 400 for an invalid ObjectId', async () => {
    const { agent } = await signedIn(makeApp())
    const unknown = new mongoose.Types.ObjectId().toString()
    expect((await agent.post(`/api/recordings/${unknown}/confirm`).send({})).status).toBe(404)
    expect((await agent.post('/api/recordings/not-an-id/confirm').send({})).status).toBe(400)
  })

  it('returns 401 without a session', async () => {
    const id = new mongoose.Types.ObjectId().toString()
    expect((await request(makeApp()).post(`/api/recordings/${id}/confirm`)).status).toBe(401)
  })

  it('handles two concurrent confirms: both 200, one ready document, no duplicate key', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')

    const [a, b] = await Promise.all([
      agent.post(`/api/recordings/${id}/confirm`).send({ durationMs: 500 }),
      agent.post(`/api/recordings/${id}/confirm`).send({ durationMs: 500 }),
    ])
    expect(a.status).toBe(200)
    expect(b.status).toBe(200)
    expect(a.body.data.status).toBe('ready')
    expect(b.body.data.status).toBe('ready')
    expect(await Recording.countDocuments()).toBe(1)
    expect(await Recording.countDocuments({ status: 'ready' })).toBe(1)
  })
})

describe('confirm with a loudness outline', () => {
  const OUTLINE = encodeOutline(Uint8Array.from({ length: 256 }, (_, i) => i))
  const OTHER_OUTLINE = encodeOutline(new Uint8Array(256).fill(9))

  it('stores a valid outline and returns it on confirm and in the list', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    const res = await agent.post(`/api/recordings/${id}/confirm`).send({ durationMs: 4200, outline: OUTLINE })
    expect(res.status).toBe(200)
    expect(res.body.data.outline).toBe(OUTLINE)
    const list = await agent.get('/api/recordings').expect(200)
    expect(list.body.data[0]).toMatchObject({ id, outline: OUTLINE })
  })

  it('returns a null outline when none was sent', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    const res = await agent.post(`/api/recordings/${id}/confirm`).send({ durationMs: 4200 })
    expect(res.body.data.outline).toBeNull()
  })

  it.each([
    ['a too-short', OUTLINE.slice(4)],
    ['a numeric', 12],
    ['a bad-character', `${'*'.repeat(342)}==`],
  ])('rejects %s outline with 400 naming the shape, leaving the recording pending', async (_name, outline) => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    const res = await agent.post(`/api/recordings/${id}/confirm`).send({ outline })
    expect(res.status).toBe(400)
    expect(res.body.message).toMatch(/344 base64 characters \(256 levels\)/)
    expect(s3Mock.calls()).toHaveLength(0)
    expect((await Recording.findById(id))?.status).toBe('pending')

    mockStoredObject(1000, 'audio/mp4')
    const retry = await agent.post(`/api/recordings/${id}/confirm`).send({ outline: OUTLINE })
    expect(retry.status).toBe(200)
    expect(retry.body.data.outline).toBe(OUTLINE)
  })

  it('keeps the stored outline when a ready recording is confirmed again with another', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    await agent.post(`/api/recordings/${id}/confirm`).send({ outline: OUTLINE }).expect(200)
    const again = await agent.post(`/api/recordings/${id}/confirm`).send({ outline: OTHER_OUTLINE })
    expect(again.status).toBe(200)
    expect(again.body.data.outline).toBe(OUTLINE)
    expect((await Recording.findById(id).lean())?.outline).toBe(OUTLINE)
  })
})

describe('GET /api/recordings', () => {
  it("lists only the caller's ready recordings, newest first, never another user's", async () => {
    const app = makeApp()
    const { agent: a, userId: aliceId } = await signedIn(app, alice)
    const { agent: b } = await signedIn(app, bob)
    mockStoredObject(1000, 'audio/mp4')

    const older = await presign(a)
    await a.post(`/api/recordings/${older.id}/confirm`).send({}).expect(200)
    const theirs = await presign(b)
    await b.post(`/api/recordings/${theirs.id}/confirm`).send({}).expect(200)
    const newer = await presign(a)
    await a.post(`/api/recordings/${newer.id}/confirm`).send({}).expect(200)
    await presign(a) // stays pending
    await Recording.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(older.id) },
      { $set: { createdAt: new Date(Date.now() - 60_000) } },
    )

    const res = await a.get('/api/recordings')
    expect(res.status).toBe(200)
    expect(res.body.data.map((r: { id: string }) => r.id)).toEqual([newer.id, older.id])
    expect(res.body.data[0]).toMatchObject({ ownerId: aliceId, ownerDisplayName: 'Alice', status: 'ready' })
    expect(JSON.stringify(res.body)).not.toMatch(/pendingKey|"key"|pending\//)
  })

  it('returns 401 without a session', async () => {
    expect((await request(makeApp()).get('/api/recordings')).status).toBe(401)
  })

  it('lists only my ready recordings with mine=true, including inProject', async () => {
    const app = makeApp()
    const { agent: a } = await signedIn(app, alice)
    const { agent: b } = await signedIn(app, bob)
    mockStoredObject(1000, 'audio/mp4')
    const attached = await presign(a)
    await a.post(`/api/recordings/${attached.id}/confirm`).send({}).expect(200)
    const loose = await presign(a)
    await a.post(`/api/recordings/${loose.id}/confirm`).send({}).expect(200)
    await presign(a) // stays pending
    const theirs = await presign(b)
    await b.post(`/api/recordings/${theirs.id}/confirm`).send({}).expect(200)
    await Recording.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(attached.id) },
      { $set: { project: new mongoose.Types.ObjectId() } },
    )

    const mine = await a.get('/api/recordings?mine=true').expect(200)
    expect(mine.body.data.map((r: { id: string }) => r.id)).toEqual([loose.id, attached.id])
    expect(mine.body.data.map((r: { inProject: boolean }) => r.inProject)).toEqual([false, true])
    // The flag is still accepted, but every list is the caller's own.
    const all = await a.get('/api/recordings').expect(200)
    expect(all.body.data.map((r: { id: string }) => r.id)).toEqual([loose.id, attached.id])
    const notMine = await a.get('/api/recordings?mine=false').expect(200)
    expect(notMine.body.data.map((r: { id: string }) => r.id)).toEqual([loose.id, attached.id])
  })

  it('tells the owner when an unused recording will be deleted, and nothing for one a version uses', async () => {
    const app = makeApp()
    const { agent: a } = await signedIn(app, alice)
    mockStoredObject(1000, 'audio/mp4')
    const attached = await presign(a)
    await a.post(`/api/recordings/${attached.id}/confirm`).send({}).expect(200)
    const loose = await presign(a)
    const confirmedAt = Date.now()
    await a.post(`/api/recordings/${loose.id}/confirm`).send({}).expect(200)
    await Recording.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(attached.id) },
      { $set: { project: new mongoose.Types.ObjectId() } },
    )

    const list = await a.get('/api/recordings').expect(200)
    const [unused, used] = list.body.data
    expect(unused.id).toBe(loose.id)
    const inMs = Date.parse(unused.deleteAfter) - confirmedAt
    expect(inMs).toBeGreaterThanOrEqual(48 * HOUR - 1000)
    expect(inMs).toBeLessThanOrEqual(48 * HOUR + 5000)
    expect(used.id).toBe(attached.id)
    expect(used).not.toHaveProperty('deleteAfter')
  })

  it('rejects a mine value that is not true or false', async () => {
    const { agent } = await signedIn(makeApp())
    expect((await agent.get('/api/recordings?mine=maybe').expect(400)).body.message).toMatch(/mine/)
  })
})

describe('recording names', () => {
  async function upload(agent: request.Agent, body: Record<string, unknown>) {
    const res = await agent.post('/api/recordings').send({ contentType: 'audio/flac', size: 1000, ...body }).expect(201)
    const id = res.body.data.recordingId as string
    await agent.post(`/api/recordings/${id}/confirm`).send({}).expect(200)
    return id
  }

  it('stores a sent name and returns it in my list', async () => {
    const { agent } = await signedIn(makeApp())
    mockStoredObject(1000, 'audio/flac')
    const id = await upload(agent, { name: '  Dm87 1 Drums.flac ' })

    expect((await Recording.findById(id))?.name).toBe('Dm87 1 Drums.flac')
    const mine = await agent.get('/api/recordings?mine=true').expect(200)
    expect(mine.body.data).toEqual([expect.objectContaining({ id, name: 'Dm87 1 Drums.flac' })])
  })

  it('works without a name, and the DTO then has none', async () => {
    const { agent } = await signedIn(makeApp())
    mockStoredObject(1000, 'audio/flac')
    const id = await upload(agent, {})

    expect((await Recording.findById(id))?.name).toBeUndefined()
    const mine = await agent.get('/api/recordings?mine=true').expect(200)
    expect(mine.body.data[0]).not.toHaveProperty('name')
  })

  it('cuts an overlong name to the cap and drops a whitespace-only one', async () => {
    const { agent } = await signedIn(makeApp())
    mockStoredObject(1000, 'audio/flac')
    const long = await upload(agent, { name: `${'a'.repeat(NAME_MAX)}bcd.flac` })
    const blank = await upload(agent, { name: '   ' })

    expect((await Recording.findById(long))?.name).toBe('a'.repeat(NAME_MAX))
    expect((await Recording.findById(blank))?.name).toBeUndefined()
  })

  it.each([
    ['a number', 42],
    ['an object', { text: 'x' }],
    ['null', null],
  ])('rejects %s as a name with 400 and creates nothing', async (_label, name) => {
    const { agent } = await signedIn(makeApp())
    const res = await agent.post('/api/recordings').send({ contentType: 'audio/flac', size: 1000, name })
    expect(res.status).toBe(400)
    expect(res.body.message).toMatch(/name/)
    expect(await Recording.countDocuments()).toBe(0)
  })

  it("never shows another user's recording or name, but shows the name to its owner", async () => {
    const app = makeApp()
    const { agent: kai } = await signedIn(app, alice)
    const { agent: sam } = await signedIn(app, bob)
    mockStoredObject(1000, 'audio/flac')
    const id = await upload(sam, { name: 'Dm87 2 Bass.flac' })

    const all = await kai.get('/api/recordings').expect(200)
    expect(all.body.data).toEqual([])

    const samMine = await sam.get('/api/recordings?mine=true').expect(200)
    expect(samMine.body.data[0]).toMatchObject({ id, name: 'Dm87 2 Bass.flac' })
  })
})

describe('GET /api/recordings/:id/playback-url', () => {
  it('returns a presigned GET for the audio/ key expiring in about an hour', async () => {
    const app = makeApp()
    const { agent, userId } = await signedIn(app, alice)
    const { id, pendingKey } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    await agent.post(`/api/recordings/${id}/confirm`).send({}).expect(200)

    // The owner may play their own recording before it joins a project.
    const res = await agent.get(`/api/recordings/${id}/playback-url`)
    expect(res.status).toBe(200)

    const url = new URL(res.body.data.url)
    expect(url.host).toBe(`${BUCKET}.s3.${REGION}.amazonaws.com`)
    expect(url.pathname).toBe(`/audio/${userId}/${pendingKey.split('/').pop()}`)
    expect(url.searchParams.get('X-Amz-Expires')).toBe('3600')
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/)

    const expiresIn = Date.parse(res.body.data.expiresAt) - Date.now()
    expect(expiresIn).toBeGreaterThan(3590_000)
    expect(expiresIn).toBeLessThanOrEqual(3600_000)
  })

  /** A confirmed recording owned by the agent's user. */
  async function readyRecording(agent: request.Agent) {
    mockStoredObject(1000, 'audio/mp4')
    const { id } = await presign(agent)
    await agent.post(`/api/recordings/${id}/confirm`).send({}).expect(200)
    return id
  }

  it("returns 404 for another user's recording that is in no project", async () => {
    const app = makeApp()
    const { agent: owner } = await signedIn(app, alice)
    const { agent: other } = await signedIn(app, bob)
    const id = await readyRecording(owner)

    const res = await other.get(`/api/recordings/${id}/playback-url`)
    expect(res.status).toBe(404)
    expect(res.body.message).toBe('Recording not found')
  })

  it("plays another user's recording once a published version uses it", async () => {
    const app = makeApp()
    const { agent: owner } = await signedIn(app, alice)
    const { agent: other } = await signedIn(app, bob)
    const original = await readyRecording(owner)
    const created = await owner.post('/api/projects').send(await withStems(owner, { title: 'Porch Song', needs: ['Bass'], recordingId: original })).expect(201)
    const mix = await readyRecording(other)
    await other.post(`/api/projects/${created.body.data.id}/contributions`).send(await withStems(other, { recordingId: mix }, `/api/projects/${created.body.data.id}/contributions`)).expect(201)

    expect((await other.get(`/api/recordings/${original}/playback-url`)).status).toBe(200)
    expect((await owner.get(`/api/recordings/${mix}/playback-url`)).status).toBe(200)
  })

  it("returns 404 for another user's recording on a version that is not published yet", async () => {
    const app = makeApp()
    const { agent: owner } = await signedIn(app, alice)
    const { agent: other } = await signedIn(app, bob)
    const created = await owner.post('/api/projects').send(await withStems(owner, { title: 'Porch Song', needs: ['Bass'] })).expect(201)
    const project = new mongoose.Types.ObjectId(created.body.data.id as string)
    const id = await readyRecording(other)
    // Mid-submission: the version is saved and the recording claimed, but the
    // project has not moved its currentVersion past 1 yet.
    await Recording.updateOne({ _id: id }, { $set: { project } })
    await Contribution.create({
      project,
      contributor: new mongoose.Types.ObjectId(),
      version: 2,
      parentVersion: 1,
      recording: new mongoose.Types.ObjectId(id),
    })

    expect((await owner.get(`/api/recordings/${id}/playback-url`)).status).toBe(404)
    expect((await other.get(`/api/recordings/${id}/playback-url`)).status).toBe(200)
  })

  it('returns 404 for a pending recording and 400 for an invalid ObjectId', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    expect((await agent.get(`/api/recordings/${id}/playback-url`)).status).toBe(404)
    expect((await agent.get('/api/recordings/nope/playback-url')).status).toBe(400)
  })

  it('returns 401 without a session', async () => {
    const id = new mongoose.Types.ObjectId().toString()
    expect((await request(makeApp()).get(`/api/recordings/${id}/playback-url`)).status).toBe(401)
  })
})

describe('DELETE /api/recordings/:id', () => {
  /** A confirmed recording owned by the agent's user. */
  async function readyRecording(agent: request.Agent) {
    mockStoredObject(1000, 'audio/mp4')
    const { id, pendingKey } = await presign(agent)
    await agent.post(`/api/recordings/${id}/confirm`).send({}).expect(200)
    s3Mock.reset()
    s3Mock.on(DeleteObjectCommand).resolves({})
    return { id, key: (await Recording.findById(id))!.key!, pendingKey }
  }

  const project = { title: 'Porch Song', needs: ['Bass'] }

  it('lets the owner delete a ready recording: one S3 delete of its audio key, then the document', async () => {
    const app = makeApp()
    const { agent } = await signedIn(app)
    const { id, key } = await readyRecording(agent)

    await agent.delete(`/api/recordings/${id}`).expect(204)

    const deletes = s3Mock.commandCalls(DeleteObjectCommand)
    expect(deletes).toHaveLength(1)
    expect(deletes[0].args[0].input).toEqual({ Bucket: BUCKET, Key: key })
    expect(await Recording.findById(id)).toBeNull()
    const list = await agent.get('/api/recordings').expect(200)
    expect(list.body.data.map((r: { id: string }) => r.id)).not.toContain(id)
  })

  it("returns 404 for someone else's recording without touching S3", async () => {
    const app = makeApp()
    const { agent: owner } = await signedIn(app, alice)
    const { agent: other } = await signedIn(app, bob)
    const { id } = await readyRecording(owner)

    await other.delete(`/api/recordings/${id}`).expect(404)

    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
    expect(await Recording.findById(id)).toMatchObject({ status: 'ready' })
  })

  it('refuses a recording attached to a project with 409 and leaves it intact', async () => {
    const app = makeApp()
    const { agent } = await signedIn(app)
    const { id } = await readyRecording(agent)
    await agent.post('/api/projects').send(await withStems(agent, { ...project, recordingId: id })).expect(201)

    const res = await agent.delete(`/api/recordings/${id}`)

    expect(res.status).toBe(409)
    expect(res.body.message).toBe('Used in a project')
    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
    expect(await Recording.findById(id)).toMatchObject({ status: 'ready' })
  })

  it('returns 404 for a pending recording, 400 for an invalid id, and 401 signed out', async () => {
    const app = makeApp()
    const { agent } = await signedIn(app)
    const { id } = await presign(agent)

    await agent.delete(`/api/recordings/${id}`).expect(404)
    await agent.delete('/api/recordings/nope').expect(400)
    await request(app).delete(`/api/recordings/${id}`).expect(401)
    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
  })

  it('keeps a recording whose S3 delete failed hidden, and a retry finishes the delete', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = makeApp()
    const { agent } = await signedIn(app)
    const { id } = await readyRecording(agent)
    s3Mock.on(DeleteObjectCommand).rejectsOnce(new Error('S3 is down')).resolves({})

    await agent.delete(`/api/recordings/${id}`).expect(500)

    expect(await Recording.findById(id)).toMatchObject({ status: 'deleting' })
    const list = await agent.get('/api/recordings').expect(200)
    expect(list.body.data.map((r: { id: string }) => r.id)).not.toContain(id)
    await agent.get(`/api/recordings/${id}/playback-url`).expect(404)

    await agent.delete(`/api/recordings/${id}`).expect(204)
    expect(await Recording.findById(id)).toBeNull()
  })

  it('refuses to attach a recording that is partway through being deleted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = makeApp()
    const { agent } = await signedIn(app)
    const { id } = await readyRecording(agent)
    s3Mock.on(DeleteObjectCommand).rejects(new Error('S3 is down'))
    await agent.delete(`/api/recordings/${id}`).expect(500)

    const attach = await agent.post('/api/projects').send(await withStems(agent, { ...project, recordingId: id }))

    expect(attach.status).toBe(409)
    expect((await Recording.findById(id).lean())?.project).toBeUndefined()
  })

  /**
   * Runs `between` after the delete route has read the recording and just
   * before its conditional update, the window a concurrent request can hit.
   */
  function interleaveBeforeMark(between: () => Promise<unknown>) {
    const original = Recording.updateOne.bind(Recording)
    vi.spyOn(Recording, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      between().then(() => original(...args))) as unknown as typeof Recording.updateOne)
  }

  it('answers 409 and deletes nothing when a project claims the recording mid-delete', async () => {
    const app = makeApp()
    const { agent } = await signedIn(app)
    const { id } = await readyRecording(agent)
    interleaveBeforeMark(() =>
      Recording.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(id) },
        { $set: { project: new mongoose.Types.ObjectId() } },
      ),
    )

    const res = await agent.delete(`/api/recordings/${id}`)

    expect(res.status).toBe(409)
    expect(res.body.message).toBe('Used in a project')
    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
    expect(await Recording.findById(id)).toMatchObject({ status: 'ready' })
  })

  it('answers 404 when the recording disappears mid-delete', async () => {
    const app = makeApp()
    const { agent } = await signedIn(app)
    const { id } = await readyRecording(agent)
    interleaveBeforeMark(() => Recording.collection.deleteOne({ _id: new mongoose.Types.ObjectId(id) }))

    await agent.delete(`/api/recordings/${id}`).expect(404)
    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
  })

  it('finishes the delete when a concurrent delete marked it first', async () => {
    const app = makeApp()
    const { agent } = await signedIn(app)
    const { id } = await readyRecording(agent)
    interleaveBeforeMark(() =>
      Recording.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { status: 'deleting' } }),
    )

    await agent.delete(`/api/recordings/${id}`).expect(204)
    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(1)
    expect(await Recording.findById(id)).toBeNull()
  })

  it('answers 404 when the same delete is repeated after it succeeded', async () => {
    const app = makeApp()
    const { agent } = await signedIn(app)
    const { id } = await readyRecording(agent)

    await agent.delete(`/api/recordings/${id}`).expect(204)
    await agent.delete(`/api/recordings/${id}`).expect(404)
  })

  it('lets exactly one of a delete and a project attach win, never leaving attached audio deleted', async () => {
    for (let round = 0; round < 5; round++) {
      const app = makeApp()
      const { agent } = await signedIn(app, { ...alice, email: `race${round}@example.com` })
      const { id } = await readyRecording(agent)

      const [attach, remove] = await Promise.all([
        agent.post('/api/projects').send(await withStems(agent, { ...project, recordingId: id })),
        agent.delete(`/api/recordings/${id}`),
      ])

      const doc = await Recording.findById(id)
      if (remove.status === 204) {
        expect(attach.status).not.toBe(201)
        expect(doc).toBeNull()
      } else {
        expect(remove.status).toBe(409)
        expect(attach.status).toBe(201)
        expect(doc).toMatchObject({ status: 'ready' })
        expect(doc!.project).toBeDefined()
        expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
      }
      s3Mock.reset()
    }
  })

  it('marks attached recordings with inProject in the list', async () => {
    const app = makeApp()
    const { agent } = await signedIn(app)
    const attached = await readyRecording(agent)
    const loose = await readyRecording(agent)
    await agent.post('/api/projects').send(await withStems(agent, { ...project, recordingId: attached.id })).expect(201)

    const list = await agent.get('/api/recordings').expect(200)
    const byId = new Map(list.body.data.map((r: { id: string; inProject: boolean }) => [r.id, r.inProject]))
    expect(byId.get(attached.id)).toBe(true)
    expect(byId.get(loose.id)).toBe(false)
  })
})

describe('without a configured bucket', () => {
  it('boots, and recording routes return a 503 envelope', async () => {
    const app = createApp(loadConfig({ NODE_ENV: 'test' }), { clientDist: null, bcryptRounds: 4 })
    expect((await request(app).get('/api/health')).status).toBe(200)

    const { agent } = await signedIn(app)
    const res = await agent.post('/api/recordings').send({ contentType: 'audio/mp4', size: 1000 })
    expect(res.status).toBe(503)
    expect(res.body).toEqual({ message: 'Audio storage is not configured', data: null })
    expect((await agent.get('/api/recordings')).status).toBe(503)
    expect(await Recording.countDocuments()).toBe(0)
  })
})

describe('the leftover sweep', () => {
  const storage = s3Storage(s3, BUCKET)
  const past = () => new Date(Date.now() - 1000)

  /** A recording as the API leaves it, made directly so no upload request starts a sweep of its own. */
  async function recording(status: 'pending' | 'rejected' | 'ready', fields: Record<string, unknown> = {}) {
    const owner = new mongoose.Types.ObjectId()
    const uuid = crypto.randomUUID()
    return Recording.create({
      owner,
      status,
      pendingKey: `pending/${owner}/${uuid}`,
      ...(status === 'ready' ? { key: `audio/${owner}/${uuid}` } : {}),
      contentType: 'audio/wav',
      sweepAt: past(),
      ...fields,
    })
  }

  const deletedKeys = () => s3Mock.commandCalls(DeleteObjectCommand).map((call) => call.args[0].input.Key)

  beforeEach(() => {
    s3Mock.on(DeleteObjectCommand).resolves({})
  })

  it('removes a pending recording past its time: its pending object and its document', async () => {
    const rec = await recording('pending')
    await sweepRecordings(storage)
    expect(deletedKeys()).toEqual([rec.pendingKey])
    expect(await Recording.findById(rec._id)).toBeNull()
  })

  it('removes a rejected recording past its time', async () => {
    const rec = await recording('rejected')
    await sweepRecordings(storage)
    expect(await Recording.findById(rec._id)).toBeNull()
  })

  it('removes a ready recording no version uses: its pending key, its audio and its document', async () => {
    const rec = await recording('ready')
    await sweepRecordings(storage)
    expect(deletedKeys()).toEqual([rec.pendingKey, rec.key])
    expect(await Recording.findById(rec._id)).toBeNull()
  })

  it('finishes an owner delete that failed and left the recording hidden', async () => {
    const rec = await recording('ready', { status: 'deleting' })
    await sweepRecordings(storage)
    expect(deletedKeys()).toEqual([rec.pendingKey, rec.key])
    expect(await Recording.findById(rec._id)).toBeNull()
  })

  it('keeps an attached recording and its audio, deleting only a form posted again after confirm', async () => {
    const rec = await recording('ready', { project: new mongoose.Types.ObjectId() })
    await sweepRecordings(storage)
    expect(deletedKeys()).toEqual([rec.pendingKey])
    const kept = await Recording.findById(rec._id).lean()
    expect(kept).toMatchObject({ status: 'ready', key: rec.key })
    expect(kept?.sweepAt).toBeUndefined()
  })

  it('leaves a recording before its time, and one made before the sweep existed', async () => {
    const early = await recording('ready', { sweepAt: new Date(Date.now() + HOUR) })
    const older = await recording('pending', { sweepAt: undefined })
    await sweepRecordings(storage)
    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
    expect(await Recording.countDocuments({ _id: { $in: [early._id, older._id] } })).toBe(2)
  })

  it('deletes no audio when a project claims the recording between the sweep reading and marking it', async () => {
    const rec = await recording('ready')
    const project = new mongoose.Types.ObjectId()
    const original = Recording.updateOne.bind(Recording)
    vi.spyOn(Recording, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
      Recording.collection
        .updateOne({ _id: rec._id }, { $set: { project } })
        .then(() => original(...args))) as unknown as typeof Recording.updateOne)

    await sweepRecordings(storage)
    expect(deletedKeys()).not.toContain(rec.key)
    expect(await Recording.findById(rec._id).lean()).toMatchObject({ status: 'ready', project })
  })

  it('logs an S3 failure without failing the upload request, and retries on a later sweep', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const rec = await recording('pending')
    s3Mock.on(DeleteObjectCommand).rejects(new Error('S3 hiccup'))
    const { agent } = await signedIn(makeApp())

    await agent.post('/api/recordings').send({ contentType: 'audio/wav', size: 1000 }).expect(201)
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining(String(rec._id)), expect.any(Error)))
    expect(await Recording.findById(rec._id)).not.toBeNull()

    s3Mock.on(DeleteObjectCommand).resolves({})
    await sweepRecordings(storage)
    expect(await Recording.findById(rec._id)).toBeNull()
  })

  it('keeps an unused recording past the daily publish window, so a refused publish can retry it', () => {
    expect(SWEEP_UNUSED_MS).toBeGreaterThan(USAGE_WINDOW_MS)
  })

  it('gives confirmed recordings 48 hours before the sweep looks at them', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent)
    mockStoredObject(1000, 'audio/mp4')
    await agent.post(`/api/recordings/${id}/confirm`).send({}).expect(200)
    const sweepAt = (await Recording.findById(id))!.sweepAt!.getTime()
    expect(sweepAt - Date.now()).toBeGreaterThan(48 * HOUR - 60_000)
    expect(sweepAt - Date.now()).toBeLessThanOrEqual(48 * HOUR)
  })
})

describe('MIDI and text files', () => {
  /** A minimal hand-built Standard MIDI File: header, then one track with middle C on and off. */
  const MIDI_HEAD = Uint8Array.from([
    ...Buffer.from('MThd'), 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0,
    ...Buffer.from('MTrk'), 0, 0, 0, 13, 0x00, 0x90, 0x3c, 0x64, 0x83, 0x60, 0x80, 0x3c, 0x00, 0x00, 0xff, 0x2f, 0x00,
  ])
  const PNG_HEAD = Uint8Array.from([0x89, ...Buffer.from('PNG'), 0x0d, 0x0a, 0x1a, 0x0a])
  const TEXT_TYPE = 'text/plain; charset=utf-8'

  async function presignKind(agent: request.Agent, kind: string, size = 2000, contentType?: string) {
    const res = await agent.post('/api/recordings').send({ kind, size, ...(contentType ? { contentType } : {}) }).expect(201)
    return res.body.data as { recordingId: string; fields: Record<string, string> }
  }

  /** Uploads and confirms a file of `kind` whose stored bytes are `head`; returns its id. */
  async function readyFile(agent: request.Agent, kind: 'midi' | 'text', head: Uint8Array | string) {
    const { recordingId } = await presignKind(agent, kind)
    mockStoredObject(2000, kind === 'midi' ? 'audio/midi' : TEXT_TYPE, head)
    await agent.post(`/api/recordings/${recordingId}/confirm`).send({}).expect(200)
    return recordingId
  }

  it('signs a MIDI upload for audio/midi up to 1 MiB, whatever type the browser sent', async () => {
    const { agent } = await signedIn(makeApp())
    const { recordingId, fields } = await presignKind(agent, 'midi', 3000, 'audio/x-midi')
    expect(fields['Content-Type']).toBe('audio/midi')
    const policy = decodePolicy(fields)
    expect(policy.conditions).toContainEqual(['content-length-range', 1, 1024 * 1024])
    expect(policy.conditions).toContainEqual(['eq', '$Content-Type', 'audio/midi'])
    expect(await Recording.findById(recordingId).lean()).toMatchObject({ kind: 'midi', contentType: 'audio/midi' })
  })

  it('signs a text upload for UTF-8 plain text up to 100 KiB', async () => {
    const { agent } = await signedIn(makeApp())
    const { fields } = await presignKind(agent, 'text', 100 * 1024)
    expect(fields['Content-Type']).toBe(TEXT_TYPE)
    expect(decodePolicy(fields).conditions).toContainEqual(['content-length-range', 1, 100 * 1024])
  })

  it.each([
    ['a text file of 100 KiB and 1 byte', { kind: 'text', size: 100 * 1024 + 1 }],
    ['a MIDI file over 1 MiB', { kind: 'midi', size: 1024 * 1024 + 1 }],
    ['an unknown kind', { kind: 'pdf', size: 1000, contentType: 'audio/mp4' }],
  ])('refuses %s with 400', async (_name, body) => {
    const { agent } = await signedIn(makeApp())
    expect((await agent.post('/api/recordings').send(body)).status).toBe(400)
    expect(await Recording.countDocuments()).toBe(0)
  })

  it('confirms a MIDI upload whose bytes are MIDI', async () => {
    const { agent } = await signedIn(makeApp())
    const id = await readyFile(agent, 'midi', MIDI_HEAD)
    const doc = await Recording.findById(id).lean()
    expect(doc).toMatchObject({ status: 'ready', kind: 'midi', format: 'midi' })
  })

  it('drops a length and outline sent with a MIDI or text confirm', async () => {
    const { agent } = await signedIn(makeApp())
    const outline = encodeOutline(new Uint8Array(256).fill(200))
    for (const [kind, head] of [['midi', MIDI_HEAD], ['text', 'la la la\n']] as const) {
      const { recordingId } = await presignKind(agent, kind)
      mockStoredObject(2000, kind === 'midi' ? 'audio/midi' : TEXT_TYPE, head)
      const res = await agent.post(`/api/recordings/${recordingId}/confirm`).send({ durationMs: 1000, outline }).expect(200)
      expect(res.body.data).toMatchObject({ durationMs: null, outline: null })
    }
  })

  it('confirms a text upload whose bytes are UTF-8 text, and returns its kind', async () => {
    const { agent } = await signedIn(makeApp())
    const { recordingId } = await presignKind(agent, 'text')
    mockStoredObject(2000, TEXT_TYPE, 'Verse 1\nla la la\n')
    const res = await agent.post(`/api/recordings/${recordingId}/confirm`).send({}).expect(200)
    expect(res.body.data).toMatchObject({ kind: 'text', status: 'ready', contentType: TEXT_TYPE })
  })

  it.each([
    ['a "MIDI" upload whose bytes are a PNG', 'midi', 'audio/midi', PNG_HEAD, /MIDI/],
    ['a "text" upload containing NUL bytes', 'text', TEXT_TYPE, 'lyrics\u0000\u0000binary', /text/],
    ['a "text" upload whose bytes are MIDI', 'text', TEXT_TYPE, MIDI_HEAD, /text/],
    ['a MIDI upload stored with another content type', 'midi', 'text/plain', MIDI_HEAD, /MIDI/],
  ])('rejects %s with 422 and deletes the pending object', async (_name, kind, storedType, head, message) => {
    const { agent } = await signedIn(makeApp())
    const { recordingId } = await presignKind(agent, kind)
    const pendingKey = (await Recording.findById(recordingId))!.pendingKey
    mockStoredObject(2000, storedType, head)
    const res = await agent.post(`/api/recordings/${recordingId}/confirm`).send({})
    expect(res.status).toBe(422)
    expect(res.body.message).toMatch(message)
    expect((await Recording.findById(recordingId))?.status).toBe('rejected')
    expect(s3Mock.commandCalls(DeleteObjectCommand).map((call) => call.args[0].input.Key)).toEqual([pendingKey])
    expect(s3Mock.commandCalls(CopyObjectCommand)).toHaveLength(0)
  })

  it('rejects a text file that grew past 100 KiB before confirm', async () => {
    const { agent } = await signedIn(makeApp())
    const { recordingId } = await presignKind(agent, 'text')
    mockStoredObject(100 * 1024 + 1, TEXT_TYPE, 'lyrics')
    expect((await agent.post(`/api/recordings/${recordingId}/confirm`).send({})).status).toBe(422)
  })

  it('still refuses a MIDI file sent as audio', async () => {
    const { agent } = await signedIn(makeApp())
    const { id } = await presign(agent, 'audio/midi', 2000)
    mockStoredObject(2000, 'audio/midi', MIDI_HEAD)
    const res = await agent.post(`/api/recordings/${id}/confirm`).send({})
    expect(res.status).toBe(422)
    expect(res.body.message).toMatch(/audio/)
  })

  it('lists only audio: MIDI and text files never appear in the recordings list', async () => {
    const { agent } = await signedIn(makeApp())
    await readyFile(agent, 'midi', MIDI_HEAD)
    await readyFile(agent, 'text', 'lyrics')
    mockStoredObject(1000, 'audio/mp4')
    const { id: audio } = await presign(agent)
    await agent.post(`/api/recordings/${audio}/confirm`).send({}).expect(200)

    const res = await agent.get('/api/recordings').expect(200)
    expect(res.body.data.map((r: { id: string }) => r.id)).toEqual([audio])
    expect(res.body.data[0].kind).toBe('audio')
  })

  it('treats a recording stored before kinds existed as audio', async () => {
    const { agent } = await signedIn(makeApp())
    mockStoredObject(1000, 'audio/mp4')
    const { id } = await presign(agent)
    await agent.post(`/api/recordings/${id}/confirm`).send({}).expect(200)
    await Recording.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $unset: { kind: '' } })

    const res = await agent.get('/api/recordings').expect(200)
    expect(res.body.data.map((r: { id: string; kind: string }) => [r.id, r.kind])).toEqual([[id, 'audio']])
  })

  it("plays another user's attachment once a published version links it, and 404 before", async () => {
    const app = makeApp()
    const { agent: owner } = await signedIn(app, alice)
    const { agent: other } = await signedIn(app, bob)
    const midi = await readyFile(owner, 'midi', MIDI_HEAD)
    expect((await other.get(`/api/recordings/${midi}/playback-url`)).status).toBe(404)

    const project = new mongoose.Types.ObjectId()
    await Recording.updateOne({ _id: midi }, { $set: { project } })
    await mongoose.connection.collection('projects').insertOne({ _id: project, currentVersion: 2 })
    await Contribution.create({
      project,
      contributor: new mongoose.Types.ObjectId(),
      version: 2,
      parentVersion: 1,
      attachments: [new mongoose.Types.ObjectId(midi)],
    })
    expect((await other.get(`/api/recordings/${midi}/playback-url`)).status).toBe(200)
  })
})
