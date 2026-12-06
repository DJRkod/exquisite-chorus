import type { ProjectDto } from '@exquisite-chorus/shared'
import { describe, expect, it } from 'vitest'
import { noAudioNote, projectTagList, projectTags, withNote } from './format.ts'

const base: ProjectDto = {
  id: 'p1',
  ownerId: 'u1',
  title: 'Song',
  description: null,
  bpm: 92,
  musicalKey: 'G major',
  genres: ['Rock'],
  genreNote: null,
  moods: ['Mellow'],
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

  it('lists every genre, then every mood', () => {
    const many = { ...base, bpm: null, musicalKey: null, genres: ['Folk', 'Ambient'], moods: ['Hopeful', 'Melancholy'] }
    expect(projectTags(many)).toBe('Folk · Ambient · Hopeful · Melancholy')
  })

  it('shows a custom genre and mood in place of Other', () => {
    const custom = { ...base, genres: ['Other'], genreNote: 'Shoegaze', moods: ['Other'], moodNote: 'Hazy' }
    expect(projectTagList(custom)).toEqual(['92 BPM', 'G major', 'Shoegaze', 'Hazy'])
    expect(projectTags({ ...base, genres: ['Other', 'Rock'], genreNote: 'Shoegaze', moods: [] })).toBe('92 BPM · G major · Shoegaze · Rock')
  })

  it('shows Other when no custom text was given', () => {
    expect(projectTags({ ...base, genres: ['Other'], moods: [] })).toBe('92 BPM · G major · Other')
  })

  it('is null for a project with no tags', () => {
    expect(projectTags({ ...base, bpm: null, musicalKey: null, genres: [], moods: [] })).toBeNull()
  })
})

describe('noAudioNote', () => {
  const file = (kind: 'midi' | 'text') => ({ id: kind, kind, name: null, size: null })

  it.each([
    [[file('midi')], 'MIDI only'],
    [[file('midi'), file('midi')], 'MIDI only'],
    [[file('text')], 'Lyrics only'],
    [[file('text'), file('midi')], 'MIDI and lyrics'],
    [[], 'No recording yet'],
  ])('says why a version with %j has no Play', (attachments, note) => {
    expect(noAudioNote(attachments)).toBe(note)
  })
})
