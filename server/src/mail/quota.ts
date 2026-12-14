// Counts confirmation emails against the sending plan's quota, so the app
// stops asking Resend once the plan's allowance is spent and can say so,
// instead of answering "check your email" for mail that will never arrive.
// Counts live in MongoDB, so a restart or a second server instance doesn't
// reset them. Days and months are UTC calendar periods; Resend's monthly
// allowance follows the billing period, so the month count is an estimate.
import { model, Schema } from 'mongoose'

/** Resend's free plan: 100 emails a day and 3,000 a month. */
export const DAILY_MAIL_LIMIT = 100
export const MONTHLY_MAIL_LIMIT = 3000

const KEEP_COUNTS_MS = 40 * 24 * 60 * 60 * 1000

interface MailCount {
  _id: string
  count: number
  expiresAt: Date
}

const mailCountSchema = new Schema<MailCount>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
    // Old periods remove themselves.
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
)

export const MailCount = model<MailCount>('MailCount', mailCountSchema, 'mailcounts')

interface Period {
  key: string
  limit: number
}

function periods(now: Date): Period[] {
  const day = now.toISOString().slice(0, 10)
  return [
    { key: `day:${day}`, limit: DAILY_MAIL_LIMIT },
    { key: `month:${day.slice(0, 7)}`, limit: MONTHLY_MAIL_LIMIT },
  ]
}

/** True when today's or this month's allowance is already spent. */
export async function mailQuotaSpent(now = new Date()): Promise<boolean> {
  const counts = await MailCount.find({ _id: { $in: periods(now).map((p) => p.key) } }).lean()
  return periods(now).some((p) => (counts.find((c) => c._id === p.key)?.count ?? 0) >= p.limit)
}

/** Takes one email from one period's allowance; false when it is spent. Atomic, so racing sends can't overshoot. */
async function takeFrom({ key, limit }: Period, now: Date): Promise<boolean> {
  try {
    await MailCount.updateOne(
      { _id: key, count: { $lt: limit } },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + KEEP_COUNTS_MS) } },
      { upsert: true },
    )
    return true
  } catch (err) {
    // The filter missed because the count is at the limit, so the upsert
    // tried to insert a second document with the same _id.
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === 11000) return false
    throw err
  }
}

/**
 * Takes one email from both today's and this month's allowance, or neither:
 * false when either is spent.
 */
export async function takeMailSlot(now = new Date()): Promise<boolean> {
  const [day, month] = periods(now)
  if (!(await takeFrom(day!, now))) return false
  if (await takeFrom(month!, now)) return true
  await MailCount.updateOne({ _id: day!.key }, { $inc: { count: -1 } })
  return false
}
