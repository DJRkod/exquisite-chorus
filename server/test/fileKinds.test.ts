// Per-kind upload limits, which live in `shared`, which has no test runner.
import { UPLOAD_LIMITS } from '@exquisite-chorus/shared/recordings'
import { describe, expect, it } from 'vitest'

describe('upload limits', () => {
  it('allows audio up to 100 MiB, MIDI up to 1 MiB and text up to 100 KiB', () => {
    expect(UPLOAD_LIMITS.audio.bytes).toBe(100 * 1024 * 1024)
    expect(UPLOAD_LIMITS.midi.bytes).toBe(1024 * 1024)
    expect(UPLOAD_LIMITS.text.bytes).toBe(100 * 1024)
    expect([UPLOAD_LIMITS.audio.label, UPLOAD_LIMITS.midi.label, UPLOAD_LIMITS.text.label]).toEqual(['100 MB', '1 MB', '100 KB'])
  })
})
