// The shared stems rules: how a new version's stem list is built from its
// base, what it adds, and the checks both the server and the contribute page
// apply. They live in shared/src/stems.ts so the page previews exactly what
// the server will store.
import { SKILL_CATEGORIES } from '@exquisite-chorus/shared/vocabulary'
import {
  STUDIO_WORK,
  addedParts,
  applyBalance,
  countedParts,
  lengthWarnings,
  MIX_STEM_NAME,
  mixStemLabels,
  planStemEdit,
  planStems,
  stemsLossless,
  uploadsAFile,
  type StemEntry,
} from '@exquisite-chorus/shared/stems'
import { describe, expect, it } from 'vitest'

const stem = (recordingId: string, over: Partial<StemEntry> = {}): StemEntry => ({
  recordingId,
  labels: ['Bass'],
  name: null,
  playerId: 'kai',
  addedIn: 2,
  edits: [],
  replaces: null,
  volume: 1,
  muted: false,
  ...over,
})

// Copper Wire v3: Ana's guitar and vocals from v1, Kai's bass from v2, Maya's drums from v3.
const v3: StemEntry[] = [
  stem('guitar', { labels: ['Electric guitar'], playerId: 'ana', addedIn: 1 }),
  stem('vocals', { labels: ['Vocals'], playerId: 'ana', addedIn: 1, volume: 0.8 }),
  stem('bass', { labels: ['Bass'], playerId: 'kai', addedIn: 2, volume: 0.6 }),
  stem('drums', { labels: ['Drums'], playerId: 'maya', addedIn: 3 }),
]

describe('building a version from its base', () => {
  it('keeps, replaces and adds stems, crediting edits to the original player', () => {
    const plan = planStems({
      base: v3,
      choices: [
        { recordingId: 'guitar', action: 'keep' },
        { recordingId: 'vocals', action: 'keep' },
        { recordingId: 'bass', action: 'replace', with: 'bass-mixed', tags: ['Mixing'] },
        { recordingId: 'drums', action: 'replace', with: 'drums-mixed', tags: ['Mixing'] },
      ],
      newStems: [{ recordingId: 'shaker', labels: ['Percussion'], name: 'Shaker' }],
      sender: 'jo',
      version: 4,
    })
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.stems.map((s) => s.recordingId)).toEqual(['guitar', 'vocals', 'bass-mixed', 'drums-mixed', 'shaker'])
    const bass = plan.stems[2]
    expect(bass).toMatchObject({
      labels: ['Bass'],
      playerId: 'kai',
      addedIn: 4,
      edits: [{ editorId: 'jo', tags: ['Mixing'] }],
      replaces: 'bass',
      volume: 0.6,
    })
    expect(plan.stems[1]).toEqual(v3[1])
    expect(plan.stems[4]).toMatchObject({ labels: ['Percussion'], name: 'Shaker', playerId: 'jo', addedIn: 4, volume: 1, edits: [] })
    expect(addedParts({ stems: plan.stems, version: 4, finishedMixTags: null, attachmentParts: [] })).toEqual(['Mixing', 'Percussion'])
  })

  it('leaves a stem out of the new version only', () => {
    const plan = planStems({
      base: v3,
      choices: [
        { recordingId: 'guitar', action: 'keep' },
        { recordingId: 'vocals', action: 'keep' },
        { recordingId: 'bass', action: 'leaveOut' },
        { recordingId: 'drums', action: 'keep' },
      ],
      newStems: [{ recordingId: 'keys', labels: ['Keys'] }],
      sender: 'jo',
      version: 4,
    })
    expect(plan.ok && plan.stems.map((s) => s.recordingId)).toEqual(['guitar', 'vocals', 'drums', 'keys'])
    expect(v3.map((s) => s.recordingId)).toContain('bass')
  })

  it('keeps the whole chain of editors on an edit of an edit', () => {
    const v4 = [stem('bass-mixed', { playerId: 'kai', edits: [{ editorId: 'jo', tags: ['Mixing'] }], replaces: 'bass', addedIn: 4 })]
    const plan = planStems({
      base: v4,
      choices: [{ recordingId: 'bass-mixed', action: 'replace', with: 'bass-mastered', tags: ['Mastering'] }],
      newStems: [],
      sender: 'lee',
      version: 5,
    })
    expect(plan.ok && plan.stems[0].edits).toEqual([
      { editorId: 'jo', tags: ['Mixing'] },
      { editorId: 'lee', tags: ['Mastering'] },
    ])
    expect(plan.ok && plan.stems[0].playerId).toBe('kai')
  })

  it('refuses a choice list that skips one of the base stems', () => {
    const plan = planStems({
      base: v3,
      choices: [{ recordingId: 'guitar', action: 'keep' }],
      newStems: [{ recordingId: 'keys', labels: ['Keys'] }],
      sender: 'jo',
      version: 4,
    })
    expect(plan).toEqual({ ok: false, error: 'base-stem-missing' })
  })

  it('refuses a choice for a stem the base does not play', () => {
    const plan = planStems({
      base: [v3[0]],
      choices: [{ recordingId: 'guitar', action: 'keep' }, { recordingId: 'bass', action: 'keep' }],
      newStems: [],
      sender: 'jo',
      version: 4,
    })
    expect(plan).toEqual({ ok: false, error: 'unknown-base-stem' })
  })

  it('refuses the same recording twice', () => {
    const plan = planStems({
      base: [v3[0]],
      choices: [{ recordingId: 'guitar', action: 'replace', with: 'new', tags: ['Mixing'] }],
      newStems: [{ recordingId: 'new', labels: ['Keys'] }],
      sender: 'jo',
      version: 4,
    })
    expect(plan).toEqual({ ok: false, error: 'duplicate-stem' })
  })

  it('refuses a new stem labelled with studio work, or with no part', () => {
    const base = { base: [], choices: [], sender: 'ana', version: 1 }
    expect(planStems({ ...base, newStems: [{ recordingId: 'a', labels: ['Mixing'] }] })).toEqual({ ok: false, error: 'studio-label' })
    expect(planStems({ ...base, newStems: [{ recordingId: 'a', labels: [] }] })).toEqual({ ok: false, error: 'stem-needs-part' })
    expect(planStems({ ...base, newStems: [{ recordingId: 'a', labels: ['Bass', 'Other studio skill'] }] }).ok).toBe(true)
  })

  it('refuses an edit with nothing said about what was done', () => {
    const plan = planStems({
      base: [v3[0]],
      choices: [{ recordingId: 'guitar', action: 'replace', with: 'g2', tags: [] }],
      newStems: [],
      sender: 'jo',
      version: 4,
    })
    expect(plan).toEqual({ ok: false, error: 'edit-needs-tag' })
  })
})

describe('what a version adds', () => {
  it('is the finished mix’s tags when every stem is kept', () => {
    expect(addedParts({ stems: v3, version: 4, finishedMixTags: ['Mastering'], attachmentParts: [] })).toEqual(['Mastering'])
  })

  it('counts MIDI or Lyrics from attached files only when the version uploads no audio', () => {
    const withBass = [...v3, stem('bass2', { addedIn: 4 })]
    expect(addedParts({ stems: withBass, version: 4, finishedMixTags: null, attachmentParts: ['MIDI'] })).toEqual(['Bass'])
    expect(addedParts({ stems: v3, version: 4, finishedMixTags: null, attachmentParts: ['MIDI'] })).toEqual(['MIDI'])
  })

  it('lists version 1’s parts from its stem labels', () => {
    const v1 = [stem('d', { labels: ['Drums'], addedIn: 1 }), stem('s', { labels: ['Synth'], addedIn: 1 })]
    expect(addedParts({ stems: v1, version: 1, finishedMixTags: null, attachmentParts: [] })).toEqual(['Drums', 'Synth'])
  })
})

describe('counting what a version adds', () => {
  const strings = (id: string) => stem(id, { labels: ['Other Strings'], addedIn: 4 })

  it('counts a part once per stem that plays it, where addedParts lists it once', () => {
    const stems = [...v3, strings('viola'), strings('contrabass')]
    expect(countedParts({ stems, version: 4, finishedMixTags: null, attachmentParts: [] })).toEqual(['Other Strings', 'Other Strings'])
    expect(addedParts({ stems, version: 4, finishedMixTags: null, attachmentParts: [] })).toEqual(['Other Strings'])
  })

  it('does not count a finished mix tag that a stem already supplies', () => {
    const stems = [...v3, strings('viola')]
    expect(countedParts({ stems, version: 4, finishedMixTags: ['Other Strings', 'Mixing'], attachmentParts: [] })).toEqual(['Other Strings', 'Mixing'])
  })

  it('counts attached files only when the version uploads no audio, as addedParts does', () => {
    expect(countedParts({ stems: v3, version: 4, finishedMixTags: null, attachmentParts: ['MIDI'] })).toEqual(['MIDI'])
    expect(countedParts({ stems: [...v3, strings('viola')], version: 4, finishedMixTags: null, attachmentParts: ['MIDI'] })).toEqual(['Other Strings'])
  })
})

describe('the at-least-one-file rule', () => {
  it('fails when the version only keeps or leaves out stems', () => {
    expect(uploadsAFile({ stems: v3.slice(0, 2), version: 4, finishedMix: false, attachments: 0 })).toBe(false)
  })

  it('passes with a new stem, an edit, a finished mix or a file', () => {
    expect(uploadsAFile({ stems: [stem('x', { addedIn: 4 })], version: 4, finishedMix: false, attachments: 0 })).toBe(true)
    expect(uploadsAFile({ stems: v3, version: 4, finishedMix: true, attachments: 0 })).toBe(true)
    expect(uploadsAFile({ stems: v3, version: 4, finishedMix: false, attachments: 1 })).toBe(true)
  })
})

describe('stem lengths', () => {
  it('warns about a stem much shorter or longer than the longest', () => {
    expect(lengthWarnings([111_000, 12_000])).toEqual([false, true])
    expect(lengthWarnings([111_000, 110_000])).toEqual([false, false])
  })

  it('ignores stems whose length is unknown', () => {
    expect(lengthWarnings([111_000, null, 108_000])).toEqual([false, false, true])
  })
})

describe('lossless stems', () => {
  it('needs every stem and the finished mix to be lossless', () => {
    expect(stemsLossless([true, true], null)).toBe(true)
    expect(stemsLossless([true, true], false)).toBe(false)
    expect(stemsLossless([true, false], true)).toBe(false)
    expect(stemsLossless([], null)).toBe(false)
  })
})

describe('saving a balance', () => {
  it('sets volume and mute on the named stems only', () => {
    const result = applyBalance(v3, [{ recordingId: 'bass', volume: 0.3, muted: true }])
    expect(result.ok && result.stems[2]).toMatchObject({ volume: 0.3, muted: true })
    expect(result.ok && result.stems[0]).toEqual(v3[0])
  })

  it('refuses a stem the version does not play or a volume out of range', () => {
    expect(applyBalance(v3, [{ recordingId: 'nope', volume: 1, muted: false }])).toEqual({ ok: false })
    expect(applyBalance(v3, [{ recordingId: 'bass', volume: 1.5, muted: false }])).toEqual({ ok: false })
  })
})

describe('studio work', () => {
  it('names parts that are all in the Studio group', () => {
    for (const part of STUDIO_WORK) expect(SKILL_CATEGORIES.Studio).toContain(part)
    expect([...STUDIO_WORK].sort()).toEqual(['Mastering', 'Mixing', 'Production'])
  })
})

describe('the stem a version made before stems plays', () => {
  it('is labelled with the parts the version lists, leaving out studio work', () => {
    expect(mixStemLabels(['Bass', 'Mixing'])).toEqual(['Bass'])
    expect(mixStemLabels(['Guitar', 'Vocals'])).toEqual(['Guitar', 'Vocals'])
  })

  it('is Other instrument when the version lists no parts it plays', () => {
    expect(mixStemLabels([])).toEqual(['Other instrument'])
    expect(mixStemLabels(['Production'])).toEqual(['Other instrument'])
  })

  it('is named as the full mix', () => {
    expect(MIX_STEM_NAME).toBe('Full mix')
  })
})

describe('editing a version’s stems', () => {
  // v3 by jo plays kai's bass kept from v2, jo's own mix, and jo's edit of ana's guitar.
  const current = [
    stem('bass', { addedIn: 2 }),
    stem('mix', { addedIn: 3, playerId: 'jo', labels: ['Other instrument'], name: 'Full mix', volume: 0.8, fromMix: true }),
    stem('gtr-edit', { addedIn: 3, playerId: 'ana', labels: ['Guitar'], edits: [{ editorId: 'jo', tags: ['Mixing'] }], replaces: 'gtr' }),
  ]
  const keepAll = [
    { recordingId: 'mix', action: 'keep' as const, labels: ['Other instrument' as const], name: 'Full mix' },
    { recordingId: 'gtr-edit', action: 'keep' as const, labels: ['Guitar' as const] },
  ]
  const edit = (over: Partial<Parameters<typeof planStemEdit>[0]> = {}) =>
    planStemEdit({ current, choices: keepAll, newStems: [], author: 'jo', version: 3, ...over })

  it('relabels a stem, keeping its file, player and level', () => {
    const result = edit({ choices: [{ ...keepAll[0], labels: ['Guitar'], name: undefined }, keepAll[1]] })
    expect(result).toEqual({
      ok: true,
      replaced: [],
      stems: [current[0], { ...current[1], labels: ['Guitar'], name: null }, current[2]],
    })
  })

  it('replaces a stem with several files in its place, each the author’s own take at its level', () => {
    const result = edit({
      choices: [
        { recordingId: 'mix', action: 'replace', with: [{ recordingId: 'g', labels: ['Guitar'] }, { recordingId: 'd', labels: ['Drums'], name: 'Kit' }] },
        keepAll[1],
      ],
    })
    expect(result).toMatchObject({ ok: true, replaced: ['mix'] })
    if (!result.ok) return
    expect(result.stems.map((s) => s.recordingId)).toEqual(['bass', 'g', 'd', 'gtr-edit'])
    // A file replacing the full mix is an ordinary stem.
    expect(result.stems[1]).toEqual({
      recordingId: 'g', labels: ['Guitar'], name: null, playerId: 'jo', addedIn: 3, edits: [], replaces: null, volume: 0.8, muted: false,
    })
    expect(result.stems[2]).toMatchObject({ name: 'Kit', playerId: 'jo', volume: 0.8 })
  })

  it('keeps the player and edit chain when one file replaces an edit', () => {
    const result = edit({ choices: [keepAll[0], { recordingId: 'gtr-edit', action: 'replace', with: [{ recordingId: 'gtr2', labels: ['Guitar'] }] }] })
    if (!result.ok) throw new Error(result.error)
    expect(result.stems[2]).toEqual({ ...current[2], recordingId: 'gtr2' })
  })

  it('credits the author when several files replace an edit, so their parts count', () => {
    const result = edit({
      choices: [keepAll[0], { recordingId: 'gtr-edit', action: 'replace', with: [{ recordingId: 'a', labels: ['Guitar'] }, { recordingId: 'b', labels: ['Drums'] }] }],
    })
    if (!result.ok) throw new Error(result.error)
    expect(result.stems.slice(2)).toMatchObject([{ playerId: 'jo', edits: [], replaces: null }, { playerId: 'jo', edits: [], replaces: null }])
    expect(addedParts({ stems: result.stems, version: 3, finishedMixTags: null, attachmentParts: [] })).toEqual(['Other instrument', 'Guitar', 'Drums'])
  })

  it('adds new stems at full volume, credited to the author', () => {
    const result = edit({ newStems: [{ recordingId: 'shaker', labels: ['Percussion'], name: 'Shaker' }] })
    if (!result.ok) throw new Error(result.error)
    expect(result.stems[3]).toEqual({
      recordingId: 'shaker', labels: ['Percussion'], name: 'Shaker', playerId: 'jo', addedIn: 3, edits: [], replaces: null, volume: 1, muted: false,
    })
  })

  it('leaves stems kept from earlier versions alone and refuses to name them', () => {
    expect(edit({ choices: [...keepAll, { recordingId: 'bass', action: 'keep', labels: ['Bass'] }] })).toEqual({ ok: false, error: 'unknown-base-stem' })
  })

  it('refuses a request that misses one of the version’s own stems', () => {
    expect(edit({ choices: [keepAll[0]] })).toEqual({ ok: false, error: 'base-stem-missing' })
  })

  it('refuses a stem with no part, a studio label, or a replacement with no file', () => {
    expect(edit({ choices: [{ ...keepAll[0], labels: [] }, keepAll[1]] })).toEqual({ ok: false, error: 'stem-needs-part' })
    expect(edit({ choices: [{ ...keepAll[0], labels: ['Mixing'] }, keepAll[1]] })).toEqual({ ok: false, error: 'studio-label' })
    expect(edit({ choices: [{ recordingId: 'mix', action: 'replace', with: [] }, keepAll[1]] })).toEqual({ ok: false, error: 'replace-needs-file' })
    expect(edit({ choices: [{ recordingId: 'mix', action: 'replace', with: [{ recordingId: 'g', labels: ['Mastering'] }] }, keepAll[1]] }))
      .toEqual({ ok: false, error: 'studio-label' })
  })

  it('refuses the same file twice', () => {
    expect(edit({ newStems: [{ recordingId: 'mix', labels: ['Bass'] }] })).toEqual({ ok: false, error: 'duplicate-stem' })
  })

  it('refuses a replacement or new stem that reuses a file the version already plays', () => {
    const replace = (recordingId: string, by: string) => ({ recordingId, action: 'replace' as const, with: [{ recordingId: by, labels: ['Bass' as const] }] })
    expect(edit({ choices: [replace('mix', 'mix'), keepAll[1]] })).toEqual({ ok: false, error: 'duplicate-stem' })
    expect(edit({ choices: [replace('mix', 'gtr-edit'), replace('gtr-edit', 'mix')] })).toEqual({ ok: false, error: 'duplicate-stem' })
    expect(edit({ choices: [replace('mix', 'new'), keepAll[1]], newStems: [{ recordingId: 'mix', labels: ['Bass'] }] })).toEqual({ ok: false, error: 'duplicate-stem' })
    expect(edit({ choices: [replace('mix', 'bass'), keepAll[1]] })).toEqual({ ok: false, error: 'duplicate-stem' })
  })
})
