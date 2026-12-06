// Per-kind upload limits and the rule for when a version may go without an
// audio mix. Both live in `shared`, which has no test runner.
import {
  MIX_REQUIRED,
  UPLOAD_LIMITS,
  mayOmitMix,
} from '@exquisite-chorus/shared/recordings'
import { describe, expect, it } from 'vitest'

describe('upload limits', () => {
  it('allows audio up to 100 MiB, MIDI up to 1 MiB and text up to 100 KiB', () => {
    expect(UPLOAD_LIMITS.audio.bytes).toBe(100 * 1024 * 1024)
    expect(UPLOAD_LIMITS.midi.bytes).toBe(1024 * 1024)
    expect(UPLOAD_LIMITS.text.bytes).toBe(100 * 1024)
    expect([UPLOAD_LIMITS.audio.label, UPLOAD_LIMITS.midi.label, UPLOAD_LIMITS.text.label]).toEqual(['100 MB', '1 MB', '100 KB'])
  })
})

describe('mayOmitMix', () => {
  it.each([
    ['no attachments', ['Bass'], [], false],
    ['no attachments, even when the part is MIDI', ['MIDI'], [], false],
    ['only MIDI files when the added parts include MIDI', ['MIDI'], ['midi'], true],
    ['only text files when the added parts include Lyrics', ['Lyrics', 'Vocals'], ['text', 'text'], true],
    ['MIDI and text files when the added parts include both', ['Lyrics', 'MIDI'], ['midi', 'text'], true],
    ['MIDI files when the added part is Bass', ['Bass'], ['midi'], false],
    ['text files when the added part is MIDI', ['MIDI'], ['text'], false],
    ['MIDI and text files when only MIDI was added', ['MIDI'], ['midi', 'text'], false],
    ['an audio attachment', ['MIDI'], ['audio'], false],
  ])('%s: %s', (_name, skills, kinds, expected) => {
    expect(mayOmitMix(skills, kinds)).toBe(expected)
  })

  it('names the rule in its refusal', () => {
    expect(MIX_REQUIRED).toMatch(/mix/i)
    expect(MIX_REQUIRED).toMatch(/MIDI/)
    expect(MIX_REQUIRED).toMatch(/Lyrics/)
  })
})
