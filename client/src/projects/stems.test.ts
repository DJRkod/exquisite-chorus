import type { StemDto } from '@exquisite-chorus/shared'
import { describe, expect, it, vi } from 'vitest'
import { downloadFiles, fileLine, finishedMixFileName, stemFileName, newStemLabel, stemBalance, stemCredit, stemTitle, stemTrackId, stemTracks } from './stems.ts'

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

  it('gives each track its stem’s outline and length, for its waveform', () => {
    const [bass, drums] = stemTracks({ stems: [stem({ outline: 'A'.repeat(344), durationMs: 111_000 }), stem({ recordingId: 'r-drums' })] }, async () => '')
    expect(bass).toMatchObject({ outline: 'A'.repeat(344), durationMs: 111_000 })
    expect(drums).toMatchObject({ outline: null, durationMs: null })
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

describe('fileLine', () => {
  it('shows a picked file with its length when known', () => {
    const file = new File(['x'], 'bass.flac', { type: 'audio/flac' })
    expect(fileLine({ file, kind: 'audio', contentType: 'audio/flac', durationMs: 111_000 })).toBe('bass.flac · 1:51')
    expect(fileLine({ file, kind: 'audio', contentType: 'audio/flac' })).toBe('bass.flac')
  })
})

describe('single-file names', () => {
  it('names one stem or the finished mix exactly as Download all names it in the zip', () => {
    const stems = [
      stem({ recordingId: 'sd', labels: ['Drums'], playerDisplayName: 'Sam', contentType: 'audio/wav' }),
      stem({ recordingId: 'ss', labels: ['Percussion'], name: 'Shaker', playerDisplayName: 'Jo', contentType: 'audio/flac' }),
    ]
    const finishedMix = { recordingId: 'fm', tags: ['Mastering' as const], contentType: 'audio/mpeg' }
    const zipped = downloadFiles({ stems, finishedMix }, async (id) => id).map((f) => f.name)
    expect([stemFileName(stems[0]!, 0), stemFileName(stems[1]!, 1), finishedMixFileName(finishedMix)]).toEqual(zipped)
    expect(stemFileName(stems[1]!, 1)).toBe('02 Shaker (Percussion) - Jo.flac')
  })
})

describe('downloadFiles', () => {
  const url = vi.fn(async (id: string) => `https://s3/${id}`)

  it('names every stem by its order, part and player, then the finished mix, then the MIDI and text files', async () => {
    const files = downloadFiles(
      {
        stems: [
          stem({ recordingId: 'sd', labels: ['Drums'], playerDisplayName: 'Sam', contentType: 'audio/wav' }),
          stem({ recordingId: 'ss', labels: ['Percussion'], name: 'Shaker', playerDisplayName: 'Jo', contentType: 'audio/flac' }),
          stem({ edits: [{ editorId: 'u-jo', editorDisplayName: 'Jo', tags: ['Mixing'] }], contentType: null }),
        ],
        finishedMix: { recordingId: 'fm', tags: ['Mastering'], contentType: 'audio/mpeg' },
        attachments: [
          { id: 'mid', kind: 'midi', name: 'bass-line.mid', size: 10 },
          { id: 'txt', kind: 'text', name: null, size: 10 },
        ],
      },
      url,
    )
    expect(files.map((f) => f.name)).toEqual([
      '01 Drums - Sam.wav',
      '02 Shaker (Percussion) - Jo.flac',
      '03 Bass - Kai',
      'Finished mix.mp3',
      'bass-line.mid',
      'Lyrics.txt',
    ])
    expect(await files[1].getUrl()).toBe('https://s3/ss')
    expect(await files[3].getUrl()).toBe('https://s3/fm')
    expect(await files[4].getUrl()).toBe('https://s3/mid')
  })

  it('names a MIDI or text file by its checked kind, whatever extension it was uploaded with', () => {
    const files = downloadFiles(
      {
        attachments: [
          { id: 'cmd', kind: 'text', name: 'x.cmd', size: 10 },
          { id: 'song', kind: 'midi', name: 'song.mid', size: 10 },
          { id: 'bare', kind: 'text', name: 'chords', size: 10 },
        ],
      },
      url,
    )
    expect(files.map((f) => f.name)).toEqual(['x.txt', 'song.mid', 'chords.txt'])
  })

  it('is empty for a version with nothing to download', () => {
    expect(downloadFiles({}, url)).toEqual([])
  })
})

describe('newStemLabel', () => {
  it('names a picked stem by its parts and name once it has a part', () => {
    const file = { name: 'bass5.flac' }
    expect(newStemLabel({ labels: [], file })).toBe('bass5.flac')
    expect(newStemLabel({ labels: ['Percussion'], name: 'Shaker', file })).toBe('Shaker (Percussion)')
    expect(newStemLabel({ labels: ['Bass'], name: '  ', file })).toBe('Bass')
  })
})
