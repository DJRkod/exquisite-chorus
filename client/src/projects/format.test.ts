import type { ProjectDto } from '@exquisite-chorus/shared'
import { describe, expect, it } from 'vitest'
import { approvedLabel, audioExtension, describedSkills, filledNotes, formatDuration, listText, noAudioNote, projectTagList, projectTags, recordingLabel, withNote } from './format.ts'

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
    expect(withNote('Other Strings', 'cello')).toBe('Other strings · cello')
    expect(withNote('Other Strings', 'cello', 'plain')).toBe('Other strings (cello)')
  })

  it('shows a skill with no description by its label', () => {
    expect(withNote('Bass', undefined)).toBe('Bass')
    expect(withNote('Other Brass', '', 'plain')).toBe('Other brass')
  })
})

describe('describedSkills', () => {
  it('gives one label per description, and the bare label for a skill with none', () => {
    const notes = { 'Other Strings': ['viola', 'contrabass'] }
    expect(describedSkills(['Bass', 'Other Strings'], notes, 'plain')).toEqual(['Bass', 'Other strings (viola)', 'Other strings (contrabass)'])
    expect(describedSkills(['Other Strings'], notes)).toEqual(['Other strings · viola', 'Other strings · contrabass'])
    expect(describedSkills(['Other Brass'], undefined)).toEqual(['Other brass'])
  })
})

describe('filledNotes', () => {
  it('trims, drops blanks and repeats ignoring case, and drops an entry left empty', () => {
    expect(filledNotes({ 'Other Guitar': [' 7 string ', '', '7 String'], 'Other Brass': ['  '] })).toEqual({ 'Other Guitar': ['7 string'] })
  })
})

describe('listText', () => {
  it.each([
    [[], ''],
    [['Vocals'], 'Vocals'],
    [['Vocals', 'Bass'], 'Vocals or Bass'],
    [['Vocals', 'Bass', 'Drums', 'Strings'], 'Vocals, Bass, Drums or Strings'],
  ])('joins %j with commas and a final "or"', (items, text) => {
    expect(listText(items, 'or')).toBe(text)
  })

  it('joins with "and" too', () => {
    expect(listText(['Guitar', 'Vocals', 'Drums'], 'and')).toBe('Guitar, Vocals and Drums')
  })
})

describe('approvedLabel', () => {
  it('names the owner in full', () => {
    expect(approvedLabel('QA UX Alice')).toBe('Approved by QA UX Alice')
    expect(approvedLabel(null)).toBe('Approved')
  })
})

describe('formatDuration', () => {
  it.each([
    [null, null],
    [0, '0:00'],
    [1, '0:01'],
    [400, '0:01'],
    [1499, '0:01'],
    [61_000, '1:01'],
  ])('shows %s ms as %s, never 0:00 for a recording with any length', (ms, text) => {
    expect(formatDuration(ms)).toBe(text)
  })
})

describe('recordingLabel', () => {
  it('uses the file name, or the date when there is none', () => {
    expect(recordingLabel({ name: 'riff.wav', createdAt: '2026-12-01T12:00:00.000Z' })).toBe('riff.wav')
    expect(recordingLabel({ createdAt: 'not a date' })).toBe('Recording from not a date')
  })
})

describe('projectTags', () => {
  it('lists BPM, key, genre and mood, each kind of tag labelled', () => {
    expect(projectTags(base)).toBe('92 BPM · G major · Genre: Rock · Mood: Mellow')
  })

  it('lists every genre, then every mood, so the two stay apart', () => {
    const many = { ...base, bpm: null, musicalKey: null, genres: ['Folk', 'Ambient'], moods: ['Hopeful', 'Melancholy'] }
    expect(projectTags(many)).toBe('Genres: Folk, Ambient · Moods: Hopeful, Melancholy')
  })

  it('shows a custom genre and mood in place of Other', () => {
    const custom = { ...base, genres: ['Other'], genreNote: 'Shoegaze', moods: ['Other'], moodNote: 'Hazy' }
    expect(projectTagList(custom)).toEqual(['92 BPM', 'G major', 'Genre: Shoegaze', 'Mood: Hazy'])
    expect(projectTags({ ...base, genres: ['Other', 'Rock'], genreNote: 'Shoegaze', moods: [] })).toBe(
      '92 BPM · G major · Genres: Shoegaze, Rock',
    )
  })

  it('shows Other when no custom text was given', () => {
    expect(projectTags({ ...base, genres: ['Other'], moods: [] })).toBe('92 BPM · G major · Genre: Other')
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

describe('audioExtension', () => {
  it('names the extension for each audio type an upload may have, ignoring codec parameters', () => {
    expect(audioExtension('audio/wav')).toBe('.wav')
    expect(audioExtension('audio/x-wav')).toBe('.wav')
    expect(audioExtension('audio/flac')).toBe('.flac')
    expect(audioExtension('audio/mpeg')).toBe('.mp3')
    expect(audioExtension('audio/x-m4a')).toBe('.m4a')
    expect(audioExtension('audio/aiff')).toBe('.aif')
    expect(audioExtension('audio/webm;codecs=opus')).toBe('.webm')
    expect(audioExtension('audio/ogg; codecs=vorbis')).toBe('.ogg')
  })

  it('gives no extension when the type is unknown or missing', () => {
    expect(audioExtension('audio/something-new')).toBe('')
    expect(audioExtension(null)).toBe('')
    expect(audioExtension(undefined)).toBe('')
  })
})
