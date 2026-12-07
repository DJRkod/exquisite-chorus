// The app's only S3 access: presigned POST for uploads; HeadObject, a ranged
// GetObject of the first bytes and copy/delete for confirm; and presigned GET
// for playback.
// Tests inject an S3Client with fake credentials and mock its commands.
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { Config } from '../config.js'

/**
 * How long an upload link lasts. The browser starts the upload as soon as it has
 * the link. S3 checks expiry when the POST starts, not when it ends: on the dev
 * bucket a throttled 60 MB upload started inside its 5-minute link finished
 * 3.5 minutes after the link expired and was accepted (#67).
 */
export const UPLOAD_POLICY_SECONDS = 2 * 60
export const PLAYBACK_URL_SECONDS = 60 * 60

/** One client per app. Explicit keys if configured, else the default provider chain. */
export function createS3Client(config: Config): S3Client {
  const { region, accessKeyId, secretAccessKey } = config.aws
  return new S3Client({
    region,
    ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
    // Keep the SDK from adding checksum parameters that presigned browser
    // requests cannot satisfy.
    requestChecksumCalculation: 'WHEN_REQUIRED',
  })
}

export interface ObjectInfo {
  size: number
  contentType: string
  /** Identifies this version of the object, so later reads can insist on the same bytes. */
  etag?: string
}

export interface Storage {
  /** A form for one upload of exactly `contentType`, from 1 byte to `maxBytes`. */
  presignUpload(input: { key: string; contentType: string; maxBytes: number }): Promise<{
    url: string
    fields: Record<string, string>
  }>
  /** Throws the SDK's NotFound when the object is missing (see isMissingObject). */
  headObject(key: string): Promise<ObjectInfo>
  /**
   * The object's first `bytes` bytes; throws NoSuchKey when it is missing (see
   * isMissingObject), and PreconditionFailed when `etag` no longer matches (see isChangedObject).
   */
  readHead(key: string, bytes: number, etag?: string): Promise<Uint8Array>
  /** Copies `fromKey` to `toKey`; with `etag`, only if the source is still that version. */
  promote(fromKey: string, toKey: string, etag?: string): Promise<void>
  deleteObject(key: string): Promise<void>
  presignPlayback(key: string): Promise<{ url: string; expiresAt: string }>
}

function encodeKey(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/')
}

export function s3Storage(client: S3Client, bucket: string): Storage {
  return {
    async presignUpload({ key, contentType, maxBytes }) {
      return createPresignedPost(client, {
        Bucket: bucket,
        Key: key,
        Conditions: [
          ['content-length-range', 1, maxBytes],
          ['eq', '$Content-Type', contentType],
          { key },
        ],
        Fields: { 'Content-Type': contentType },
        Expires: UPLOAD_POLICY_SECONDS,
      })
    },

    async headObject(key) {
      const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
      return { size: head.ContentLength ?? 0, contentType: head.ContentType ?? '', etag: head.ETag }
    },

    async readHead(key, bytes, etag) {
      const res = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${bytes - 1}`, IfMatch: etag }),
      )
      return res.Body ? res.Body.transformToByteArray() : new Uint8Array()
    },

    async promote(fromKey, toKey, etag) {
      await client.send(
        new CopyObjectCommand({
          Bucket: bucket,
          Key: toKey,
          CopySource: `${encodeURIComponent(bucket)}/${encodeKey(fromKey)}`,
          CopySourceIfMatch: etag,
        }),
      )
    },

    async deleteObject(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    },

    async presignPlayback(key) {
      const expiresAt = new Date(Date.now() + PLAYBACK_URL_SECONDS * 1000).toISOString()
      const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: PLAYBACK_URL_SECONDS,
      })
      return { url, expiresAt }
    },
  }
}

/** True for the SDK errors S3 returns when an object does not exist. */
export function isMissingObject(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  const { name, $metadata } = err as { name?: unknown; $metadata?: { httpStatusCode?: number } }
  return name === 'NotFound' || name === 'NoSuchKey' || $metadata?.httpStatusCode === 404
}

/** True for the SDK error S3 returns when an If-Match condition fails: the object was replaced. */
export function isChangedObject(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  const { name, $metadata } = err as { name?: unknown; $metadata?: { httpStatusCode?: number } }
  return name === 'PreconditionFailed' || $metadata?.httpStatusCode === 412
}
