// The Exquisite rule. It lives in the shared package, which has no test runner
// of its own, so it is tested here.
import { describe, expect, it } from 'vitest'
import { isExquisite, isLosslessType } from '@exquisite-chorus/shared/exquisite'

const fullyTagged = { musicalKey: 'G major', bpm: 92, genres: ['Folk'], moods: ['Hopeful'] }
const qualifying = { losslessAudio: true, postProcessing: 'Raw', effects: 'Light', ai: 'None' } as const

describe('isLosslessType', () => {
  it.each([
    'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave',
    'audio/flac', 'audio/x-flac', 'audio/aiff', 'audio/x-aiff',
    'AUDIO/FLAC', 'audio/wav; rate=44100', ' audio/x-aiff ',
  ])('counts %s as lossless', (type) => {
    expect(isLosslessType(type)).toBe(true)
  })

  it.each(['audio/mp4;codecs=alac', 'audio/x-m4a; codecs="alac"', 'audio/mp4; CODECS=ALAC'])(
    'counts MP4 audio declared as ALAC (%s) as lossless',
    (type) => {
      expect(isLosslessType(type)).toBe(true)
    },
  )

  it.each([
    'audio/webm;codecs=opus', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a',
    'audio/mp4;codecs=mp4a.40.2', 'audio/flac-ish', 'audio/webm;codecs=alac', '',
  ])('does not count %s as lossless', (type) => {
    expect(isLosslessType(type)).toBe(false)
  })
})

describe('isExquisite', () => {
  it('passes a lossless, fully stated, AI-free version on a fully tagged project', () => {
    expect(isExquisite(qualifying, fullyTagged)).toBe(true)
  })

  it('fails when the audio is not lossless', () => {
    expect(isExquisite({ ...qualifying, losslessAudio: false }, fullyTagged)).toBe(false)
  })

  it.each([
    ['AI not stated', { ai: null }],
    ['AI left out', { ai: undefined }],
    ['some AI', { ai: 'Minimal' }],
    ['post-processing not stated', { postProcessing: null }],
    ['effects not stated', { effects: null }],
  ] as const)('fails with %s', (_label, change) => {
    expect(isExquisite({ ...qualifying, ...change }, fullyTagged)).toBe(false)
  })

  it.each([
    ['no key', { musicalKey: null }],
    ['no BPM', { bpm: null }],
    ['no genre', { genres: [] }],
    ['no mood', { moods: [] }],
  ] as const)('fails on a project with %s', (_label, change) => {
    expect(isExquisite(qualifying, { ...fullyTagged, ...change })).toBe(false)
  })

  it('counts Other as a genre', () => {
    expect(isExquisite(qualifying, { ...fullyTagged, genres: ['Other'] })).toBe(true)
  })
})
