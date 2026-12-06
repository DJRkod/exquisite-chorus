import { describe, expect, it } from 'vitest'
import { levelText } from './levels.ts'

describe('levelText', () => {
  it('shows a stated level by its step name', () => {
    expect(levelText('Lightly Corrected')).toBe('Lightly Corrected')
  })

  it('shows a level left unset, or missing from an older version, as Not stated', () => {
    expect(levelText(null)).toBe('Not stated')
    expect(levelText(undefined)).toBe('Not stated')
  })
})
