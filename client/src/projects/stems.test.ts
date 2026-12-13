import type { StemDto } from '@exquisite-chorus/shared'
import { describe, expect, it, vi } from 'vitest'
import { fileLine, STEM_PARTS, stemBalance, stemCredit, stemTitle, stemTrackId, stemTracks } from './stems.ts'

function stem(over: Partial<StemDto> = {}): StemDto {
  return {
    recordingId: 'r-bass',
    labels: ['Bass'],
    name: null,
    playerId: 'u-kai',
    playerDisplayName: 'Kai',
    addedIn: 2,
    edits: [],
    replaces: null,
    volume: 1,
    muted: false,
    ...over,
  }
}

describe('stemTitle', () => {
  it('names a stem by its parts, with its own name first when it has one', () => {
    expect(stemTitle(stem())).toBe('Bass')
    expect(stemTitle(stem({ labels: ['Guitar', 'Vocals'] }))).toBe('Guitar, Vocals')
    expect(stemTitle(stem({ labels: ['Percussion'], name: 'Shaker' }))).toBe('Shaker (Percussion)')
    expect(stemTitle(stem({ labels: ['Other Strings'] }))).toBe('Other strings')
  })
})

describe('stemCredit', () => {
  it('credits the player of an original take', () => {
    expect(stemCredit(stem())).toBe('Bass — Kai')
  })

  it('keeps the player and adds who edited it and what they did, in order', () => {
    const edited = stem({
      edits: [
        { editorId: 'u-jo', editorDisplayName: 'Jo', tags: ['Mixing'] },
        { editorId: 'u-lee', editorDisplayName: 'Lee', tags: ['Production', 'Mastering'] },
      ],
    })
    expect(stemCredit(edited)).toBe('Bass — Kai, mixed by Jo, produced and mastered by Lee')
  })

  it('says edited for a tag that is not studio work, and someone for an unknown name', () => {
    const edited = stem({ playerDisplayName: undefined, edits: [{ editorId: 'u-x', tags: ['Bass'] }] })
    expect(stemCredit(edited)).toBe('Bass — Someone, edited by someone')
  })
})

describe('stemTracks', () => {
  it('makes one track per stem, keyed by its recording, loading it through its playback URL', async () => {
    const recordingUrl = vi.fn(async (id: string) => `https://s3/${id}`)
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('bytes'))
    const tracks = stemTracks({ stems: [stem(), stem({ recordingId: 'r-drums', labels: ['Drums'], playerDisplayName: 'Maya' })] }, recordingUrl)
    expect(tracks.map(({ id, label }) => ({ id, label }))).toEqual([
      { id: 'stem:r-bass', label: 'Bass — Kai' },
      { id: 'stem:r-drums', label: 'Drums — Maya' },
    ])
    await tracks[1].load()
    expect(recordingUrl).toHaveBeenCalledWith('r-drums')
    expect(fetch).toHaveBeenCalledWith('https://s3/r-drums')
    fetch.mockRestore()
  })

  it('makes no tracks for a version without stems', () => {
    expect(stemTracks({}, async () => '')).toEqual([])
  })
})

describe('stemBalance', () => {
  it('gives each stem track its saved level', () => {
    expect(stemBalance([stem({ volume: 0.8 }), stem({ recordingId: 'r-drums', muted: true })])).toEqual({
      [stemTrackId('r-bass')]: { volume: 0.8, muted: false },
      'stem:r-drums': { volume: 1, muted: true },
    })
  })
})

describe('STEM_PARTS', () => {
  it('offers every part except studio work', () => {
    expect(STEM_PARTS).toContain('Percussion')
    expect(STEM_PARTS).toContain('Lyrics')
    for (const studio of ['Production', 'Mixing', 'Mastering']) expect(STEM_PARTS).not.toContain(studio)
  })
})

describe('fileLine', () => {
  it('shows a picked file with its length when known', () => {
    const file = new File(['x'], 'bass.flac', { type: 'audio/flac' })
    expect(fileLine({ file, kind: 'audio', contentType: 'audio/flac', durationMs: 111_000 })).toBe('bass.flac · 1:51')
    expect(fileLine({ file, kind: 'audio', contentType: 'audio/flac' })).toBe('bass.flac')
  })
})
