import { describe, expect, it } from 'vitest'
import { clearDraft, readDraft, saveDraft } from './newProjectDraft.ts'

const EMPTY = { title: '', genres: [] as string[], notes: {} as Record<string, string> }
const DRAFT = { title: 'Porch Chords', genres: ['Folk'], notes: { Bass: 'fretless' } }

/** The storage key a saved draft landed under. */
function savedKey(userId: string) {
  saveDraft(userId, DRAFT)
  return window.sessionStorage.key(0)!
}

describe('the New Project draft', () => {
  it('reads back what was saved for the same user', () => {
    saveDraft('u1', DRAFT)
    expect(readDraft('u1', EMPTY)).toEqual(DRAFT)
  })

  it('is not visible to another user', () => {
    saveDraft('u1', DRAFT)
    expect(readDraft('u2', EMPTY)).toBeNull()
  })

  it('is gone once cleared', () => {
    saveDraft('u1', DRAFT)
    clearDraft('u1')
    expect(readDraft('u1', EMPTY)).toBeNull()
  })

  it('gives nothing for text that is not JSON', () => {
    window.sessionStorage.setItem(savedKey('u1'), '{not json')
    expect(readDraft('u1', EMPTY)).toBeNull()
  })

  it('gives nothing for a draft missing a field or with a field of the wrong kind', () => {
    const key = savedKey('u1')
    window.sessionStorage.setItem(key, JSON.stringify({ title: 'x', genres: ['Folk'] }))
    expect(readDraft('u1', EMPTY)).toBeNull()
    window.sessionStorage.setItem(key, JSON.stringify({ ...DRAFT, genres: 'Folk' }))
    expect(readDraft('u1', EMPTY)).toBeNull()
    window.sessionStorage.setItem(key, JSON.stringify({ ...DRAFT, notes: { Bass: 3 } }))
    expect(readDraft('u1', EMPTY)).toBeNull()
    window.sessionStorage.setItem(key, JSON.stringify(null))
    expect(readDraft('u1', EMPTY)).toBeNull()
  })

  it('ignores a draft saved under an older shape version', () => {
    const key = savedKey('u1')
    window.sessionStorage.removeItem(key)
    window.sessionStorage.setItem(key.replace(/:v\d+:/, ':v0:'), JSON.stringify(DRAFT))
    expect(readDraft('u1', EMPTY)).toBeNull()
  })

  it('restores descriptions saved as lists', () => {
    const described = { ...DRAFT, notes: { 'Other Strings': ['viola', 'contrabass'] } }
    saveDraft('u1', described)
    expect(readDraft('u1', EMPTY)).toEqual(described)
  })

  it('drops fields the form no longer has', () => {
    window.sessionStorage.setItem(savedKey('u1'), JSON.stringify({ ...DRAFT, retired: 'x' }))
    expect(readDraft('u1', EMPTY)).toEqual(DRAFT)
  })
})
