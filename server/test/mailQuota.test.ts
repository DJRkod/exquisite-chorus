import { describe, expect, it } from 'vitest'
import { DAILY_MAIL_LIMIT, MailCount, mailQuotaSpent, MONTHLY_MAIL_LIMIT, takeMailSlot } from '../src/mail/quota.js'

const noon = new Date('2026-12-13T12:00:00Z')

async function setCount(key: string, count: number) {
  await MailCount.create({ _id: key, count, expiresAt: new Date(noon.getTime() + 86_400_000) })
}

describe('mail quota', () => {
  it('counts each email against the UTC day and month', async () => {
    expect(await takeMailSlot(noon)).toBe(true)
    expect(await takeMailSlot(noon)).toBe(true)
    const counts = await MailCount.find().sort({ _id: 1 }).lean()
    expect(counts.map((c) => [c._id, c.count])).toEqual([
      ['day:2026-12-13', 2],
      ['month:2026-12', 2],
    ])
    expect(await mailQuotaSpent(noon)).toBe(false)
  })

  it('refuses once the day is spent, and a new UTC day starts fresh', async () => {
    await setCount('day:2026-12-13', DAILY_MAIL_LIMIT - 1)
    expect(await takeMailSlot(noon)).toBe(true)
    expect(await mailQuotaSpent(noon)).toBe(true)
    expect(await takeMailSlot(noon)).toBe(false)
    expect((await MailCount.findById('day:2026-12-13').lean())?.count).toBe(DAILY_MAIL_LIMIT)

    const tomorrow = new Date('2026-12-14T00:00:01Z')
    expect(await mailQuotaSpent(tomorrow)).toBe(false)
    expect(await takeMailSlot(tomorrow)).toBe(true)
  })

  it('refuses once the month is spent and gives the day its email back', async () => {
    await setCount('month:2026-12', MONTHLY_MAIL_LIMIT)
    expect(await mailQuotaSpent(noon)).toBe(true)
    expect(await takeMailSlot(noon)).toBe(false)
    expect((await MailCount.findById('day:2026-12-13').lean())?.count).toBe(0)
  })

  it('never lets racing sends pass the limit', async () => {
    await setCount('day:2026-12-13', DAILY_MAIL_LIMIT - 3)
    const results = await Promise.all(Array.from({ length: 10 }, () => takeMailSlot(noon)))
    expect(results.filter(Boolean)).toHaveLength(3)
    expect((await MailCount.findById('day:2026-12-13').lean())?.count).toBe(DAILY_MAIL_LIMIT)
    expect((await MailCount.findById('month:2026-12').lean())?.count).toBe(3)
  })
})
