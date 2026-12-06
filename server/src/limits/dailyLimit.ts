// Daily per-account limits over a rolling 24 hours. A counted action first
// reserves a usage record, then counts; over the limit it takes its record
// back and answers 429. Two requests racing for the last slot can both be
// refused, but never both allowed.
import type { DailyAllowanceDto } from '@exquisite-chorus/shared'
import type { Types } from 'mongoose'
import { HttpError } from '../http.js'
import { Usage, USAGE_WINDOW_MS, type UsageKind } from './usage.model.js'

/** Each limit, and how its over-limit message names it. */
export const DAILY_LIMITS: Record<UsageKind, { limit: number; what: string; verb: string }> = {
  upload: { limit: 50, what: 'uploads', verb: 'upload' },
  publish: { limit: 20, what: 'new projects and versions', verb: 'publish' },
}

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? '' : 's'}`
}

/** "about 3 hours" or "about 15 minutes": relative, so it needs no time zone. */
function about(seconds: number): string {
  if (seconds < 60 * 60) return `about ${plural(Math.max(1, Math.ceil(seconds / 60)), 'minute')}`
  return `about ${plural(Math.round(seconds / 3600), 'hour')}`
}

/** The over-limit message, which also names the wait. */
function overLimitMessage(kind: UsageKind, waitSeconds: number): string {
  const { limit, what, verb } = DAILY_LIMITS[kind]
  return `You’ve reached the limit of ${limit} ${what} a day. You can ${verb} again in ${about(waitSeconds)}.`
}

const windowStart = (now: Date) => new Date(now.getTime() - USAGE_WINDOW_MS)

/**
 * Seconds until one more action of `kind` fits, given `counted` records in
 * the window (at least the limit): the moment enough of the oldest age out.
 */
async function waitSeconds(owner: Types.ObjectId, kind: UsageKind, counted: number, now: Date): Promise<number> {
  const freeing = await Usage.findOne({ owner, kind, createdAt: { $gt: windowStart(now) } }, { createdAt: 1 })
    .sort({ createdAt: 1 })
    .skip(counted - DAILY_LIMITS[kind].limit)
    .lean()
  if (!freeing) return 0
  return Math.max(1, Math.ceil((freeing.createdAt.getTime() + USAGE_WINDOW_MS - now.getTime()) / 1000))
}

function countSince(owner: Types.ObjectId, kind: UsageKind, now: Date): Promise<number> {
  return Usage.countDocuments({ owner, kind, createdAt: { $gt: windowStart(now) } })
}

/** What is left of today's `kind` limit, without using any of it. */
export async function dailyAllowance(owner: Types.ObjectId, kind: UsageKind): Promise<DailyAllowanceDto> {
  const now = new Date()
  const { limit } = DAILY_LIMITS[kind]
  const counted = await countSince(owner, kind, now)
  const remaining = Math.max(0, limit - counted)
  const message = remaining > 0 ? null : overLimitMessage(kind, await waitSeconds(owner, kind, counted, now))
  return { limit, remaining, message }
}

/**
 * Counts one action of `kind` against the owner's limit and returns its
 * record's id, or throws a 429 naming the wait, with Retry-After in seconds.
 */
export async function reserveDaily(owner: Types.ObjectId, kind: UsageKind): Promise<Types.ObjectId> {
  const now = new Date()
  const record = await Usage.create({ owner, kind, createdAt: now })
  const counted = await countSince(owner, kind, now)
  if (counted <= DAILY_LIMITS[kind].limit) return record._id

  await Usage.deleteOne({ _id: record._id })
  const wait = await waitSeconds(owner, kind, counted - 1, now)
  throw new HttpError(429, overLimitMessage(kind, wait), { 'Retry-After': String(wait) })
}

/** Gives back a reservation whose action failed, so it doesn't count. */
export async function releaseDaily(id: Types.ObjectId): Promise<void> {
  await Usage.deleteOne({ _id: id })
}
