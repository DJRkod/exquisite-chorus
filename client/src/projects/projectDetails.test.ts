import type { ProjectDto } from '@exquisite-chorus/shared'
import { describe, expect, it } from 'vitest'
import {
  BPM_INVALID,
  detailsFromProject,
  EMPTY_PROJECT_DETAILS,
  TITLE_REQUIRED,
  updateFromDetails,
  validateDetails,
} from './projectDetails.ts'

const PROJECT: ProjectDto = {
  id: 'p1',
  ownerId: 'u1',
  title: 'Porch Song',
  description: null,
  bpm: null,
  musicalKey: null,
  genres: [],
  genreNote: null,
  moods: [],
  moodNote: null,
  needs: ['Bass'],
  needNotes: {},
  status: 'open',
  currentVersion: 1,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
}

const details = (extra: Partial<typeof EMPTY_PROJECT_DETAILS>) => ({ ...EMPTY_PROJECT_DETAILS, title: 'Song', ...extra })

describe('validateDetails', () => {
  it.each(['', '   ', '\u200B', ' \u200C\u200D\u2060\uFEFF '])('asks for a title when it is %j', (title) => {
    expect(validateDetails(details({ title })).title).toBe(TITLE_REQUIRED)
  })

  it('counts an emoji as one character of the title', () => {
    expect(validateDetails(details({ title: '🎸'.repeat(140) }))).toEqual({})
    expect(validateDetails(details({ title: '🎸'.repeat(141) })).title).toBe('Keep the title under 141 characters.')
  })

  it.each(['19', '401', '92.5'])('refuses BPM %s', (bpm) => {
    expect(validateDetails(details({ bpm })).bpm).toBe(BPM_INVALID)
  })

  it.each(['20', '400', ''])('accepts BPM %j', (bpm) => {
    expect(validateDetails(details({ bpm }))).toEqual({})
  })
})

describe('detailsFromProject', () => {
  it('splits a key on its last space', () => {
    const d = detailsFromProject({ ...PROJECT, musicalKey: 'C♯ minor' })
    expect([d.keyNote, d.keyMode]).toEqual(['C♯', 'minor'])
  })

  it('turns a missing key into no note and major', () => {
    const d = detailsFromProject(PROJECT)
    expect([d.keyNote, d.keyMode]).toEqual(['', 'major'])
  })

  it('turns null fields into empty text', () => {
    expect(detailsFromProject({ ...PROJECT, bpm: 84, description: null })).toMatchObject({ bpm: '84', description: '' })
  })
})

describe('updateFromDetails', () => {
  it('sends blank details as null and no tags as empty lists, and never sends needs', () => {
    const update = updateFromDetails(details({ title: '  Song  ', description: ' ​ ' }))
    expect(update).toEqual({
      title: 'Song',
      description: null,
      bpm: null,
      musicalKey: null,
      genres: [],
      genreNote: null,
      moods: [],
      moodNote: null,
    })
    expect(update).not.toHaveProperty('needs')
    expect(update).not.toHaveProperty('needNotes')
  })

  it('sends a typed genre only while the genres include Other', () => {
    expect(updateFromDetails(details({ genres: ['Rock', 'Other'], genreNote: ' Shoegaze ' })).genreNote).toBe('Shoegaze')
    expect(updateFromDetails(details({ genres: ['Rock'], genreNote: 'Shoegaze' })).genreNote).toBeNull()
  })

  it('sends the BPM as a number and the key as note and mode', () => {
    expect(updateFromDetails(details({ bpm: '92', keyNote: 'G', keyMode: 'minor' }))).toMatchObject({
      bpm: 92,
      musicalKey: 'G minor',
    })
  })
})
