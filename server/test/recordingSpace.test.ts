// The shared saved-recordings space wording lives in `shared`, which has no
// test runner, so it is checked here.
import { formatSpace, formatSpaceUsed, SAVED_RECORDINGS_LIMIT_BYTES } from '@exquisite-chorus/shared/recordings'
import { describe, expect, it } from 'vitest'

const MB = 1024 * 1024

describe('saved recordings space', () => {
  it('reads whole MB under 1000 MB and GB to two decimals from there', () => {
    expect(formatSpaceUsed(980 * MB)).toBe('980 MB of 1 GB used')
    expect(formatSpaceUsed(1000 * MB)).toBe('1 GB of 1 GB used')
    expect(formatSpaceUsed(1020 * MB)).toBe('1.02 GB of 1 GB used')
  })

  it('shows nothing as 0 MB and a small file as 1 MB', () => {
    expect(formatSpace(0)).toBe('0 MB')
    expect(formatSpace(10_000)).toBe('1 MB')
  })

  it('limits saved recordings to 1000 MB, so 980 MB plus 40 MB does not fit', () => {
    expect(SAVED_RECORDINGS_LIMIT_BYTES).toBe(1000 * MB)
    expect(980 * MB + 40 * MB).toBeGreaterThan(SAVED_RECORDINGS_LIMIT_BYTES)
  })
})
