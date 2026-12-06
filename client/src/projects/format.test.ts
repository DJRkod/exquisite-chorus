import type { ProjectDto } from '@exquisite-chorus/shared'
import { describe, expect, it } from 'vitest'
import { levelText, projectTagList, projectTags, withNote } from './format.ts'

const base: ProjectDto = {
  id: 'p1',
  ownerId: 'u1',
  title: 'Song',
  description: null,
  bpm: 92,
  musicalKey: 'G major',
  genre: 'Rock',
  genreNote: null,
  mood: 'Mellow',
  moodNote: null,
  needs: ['Bass'],
  needNotes: {},
  status: 'open',
  currentVersion: 1,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
}

describe('withNote', () => {
  it('adds a description to a chip or to plain text', () => {
    expect(withNote('Other Strings', 'cello')).toBe('Other Strings · cello')
    expect(withNote('Other Strings', 'cello', 'plain')).toBe('Other Strings (cello)')
  })

  it('leaves a name with no description as it is', () => {
    expect(withNote('Bass', undefined)).toBe('Bass')
    expect(withNote('Other Brass', '', 'plain')).toBe('Other Brass')
  })
})

describe('projectTags', () => {
  it('lists BPM, key, genre and mood', () => {
    expect(projectTags(base)).toBe('92 BPM · G major · Rock · Mellow')
  })

  it('shows a custom genre and mood in place of Other', () => {
    const custom = { ...base, genre: 'Other', genreNote: 'Shoegaze', mood: 'Other', moodNote: 'Hazy' }
    expect(projectTagList(custom)).toEqual(['92 BPM', 'G major', 'Shoegaze', 'Hazy'])
  })

  it('shows Other when no custom text was given', () => {
    expect(projectTags({ ...base, genre: 'Other', mood: null })).toBe('92 BPM · G major · Other')
  })

  it('is null for a project with no tags', () => {
    expect(projectTags({ ...base, bpm: null, musicalKey: null, genre: null, mood: null })).toBeNull()
  })
})

describe('levelText', () => {
  it('shows a stated level by its step name', () => {
    expect(levelText('Lightly Corrected')).toBe('Lightly Corrected')
  })

  it('shows a level left unset, or missing from an older version, as Not stated', () => {
    expect(levelText(null)).toBe('Not stated')
    expect(levelText(undefined)).toBe('Not stated')
  })
})
