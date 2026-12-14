import type { StemDto } from '@exquisite-chorus/shared'
import { describe, expect, it } from 'vitest'
import type { VersionNode } from './types.ts'
import { allNeeds, buildTree, defaultVersion, descendantCounts, lineage, versionElements } from './versionTree.ts'

let day = 0
function v(version: number, extra: Partial<VersionNode> = {}): VersionNode {
  day += 1
  return {
    id: `c${version}-${day}`,
    projectId: 'p1',
    contributorId: 'u1',
    version,
    note: null,
    recordingId: null,
    createdAt: new Date(Date.UTC(2026, 10, day)).toISOString(),
    ...extra,
  }
}

describe('buildTree', () => {
  it('chains versions with no parent into a straight trunk', () => {
    const tree = buildTree([1, 2, 3, 4, 5].map((n) => v(n)))
    expect(tree.root?.version).toBe(1)
    expect([1, 2, 3, 4].map((n) => tree.children(n).map((c) => c.version))).toEqual([[2], [3], [4], [5]])
    expect(tree.children(5)).toEqual([])
  })

  it('branches on explicit parents', () => {
    const tree = buildTree([v(1), v(2), v(3, { parentVersion: 2 }), v(4, { parentVersion: 2 })])
    expect(tree.children(2).map((c) => c.version)).toEqual([3, 4])
    expect(tree.parentOf(4)).toBe(2)
  })

  it('falls back to the version below for a missing or later parent', () => {
    const tree = buildTree([v(1), v(2), v(3, { parentVersion: 9 }), v(4, { parentVersion: 4 }), v(5, { parentVersion: 6 }), v(6)])
    expect(tree.parentOf(3)).toBe(2)
    expect(tree.parentOf(4)).toBe(3)
    expect(tree.parentOf(5)).toBe(4)
  })

  it('attaches to the root when the version below is missing too', () => {
    const tree = buildTree([v(1), v(4, { parentVersion: 9 })])
    expect(tree.parentOf(4)).toBe(1)
  })

  it('keeps the earliest of two versions with the same number', () => {
    const first = v(2, { note: 'first' })
    const tree = buildTree([v(1), v(2, { note: 'second', createdAt: '2027-01-01T00:00:00.000Z' }), first])
    expect(tree.get(2)?.note).toBe('first')
    expect(tree.nodes).toHaveLength(2)
  })

  it('roots at the lowest version when there is no v1', () => {
    const tree = buildTree([v(3), v(5)])
    expect(tree.root?.version).toBe(3)
    expect(tree.parentOf(3)).toBeNull()
    expect(tree.parentOf(5)).toBe(3)
  })

  it('has no root for an empty list', () => {
    const tree = buildTree([])
    expect(tree.root).toBeNull()
    expect(tree.nodes).toEqual([])
  })
})

describe('defaultVersion', () => {
  it('opens the newest approved version', () => {
    const tree = buildTree([
      v(1),
      v(6, { parentVersion: 1, approved: true, createdAt: '2026-11-10T00:00:00.000Z' }),
      v(9, { parentVersion: 1, approved: true, createdAt: '2026-11-12T00:00:00.000Z' }),
      v(10, { parentVersion: 1, createdAt: '2026-11-20T00:00:00.000Z' }),
    ])
    expect(defaultVersion(tree)).toBe(9)
  })

  it('breaks a tie on time with the higher version', () => {
    const at = '2026-11-12T00:00:00.000Z'
    const tree = buildTree([v(1), v(2, { approved: true, createdAt: at }), v(3, { approved: true, createdAt: at })])
    expect(defaultVersion(tree)).toBe(3)
  })

  it('opens the original when nothing is approved', () => {
    expect(defaultVersion(buildTree([v(1), v(2), v(3)]))).toBe(1)
  })

  it('is null with no versions', () => {
    expect(defaultVersion(buildTree([]))).toBeNull()
  })
})

describe('lineage and descendants', () => {
  const tree = buildTree([
    v(1),
    v(2, { parentVersion: 1 }),
    v(3, { parentVersion: 2 }),
    v(4, { parentVersion: 1 }),
    v(7, { parentVersion: 3 }),
  ])

  it('walks from a version down to the root', () => {
    expect(lineage(tree, 7)).toEqual([7, 3, 2, 1])
    expect(lineage(tree, 1)).toEqual([1])
  })

  it('counts everything built on a version', () => {
    expect(descendantCounts(tree).get(1)).toBe(4)
    expect(descendantCounts(tree).get(2)).toBe(2)
    expect(descendantCounts(tree).get(7)).toBe(0)
  })
})

describe('what is in a full mix', () => {
  // Versions made before stems: each plays its full mix as one stem, labelled with what it added.
  const old = (version: number, skillsAdded: StemDto['labels'], parentVersion: number | null) =>
    v(version, {
      parentVersion,
      skillsAdded,
      stems: [{
        recordingId: `r${version}`, labels: skillsAdded.length ? skillsAdded : ['Other instrument'], name: 'Full mix', fromMix: true,
        playerId: 'u1', addedIn: version, edits: [], replaces: null, volume: 1, muted: false,
      }],
    })
  const tree = buildTree([old(1, ['Guitar'], null), old(2, ['Bass'], 1), old(3, ['Drums', 'Bass'], 2), old(4, ['Keys'], 1)])

  it('lists every part added along the line, oldest first, marking the version’s own', () => {
    expect(versionElements(tree, 3)).toEqual([
      { skill: 'Guitar', own: false },
      { skill: 'Bass', own: true },
      { skill: 'Drums', own: true },
    ])
    expect(versionElements(tree, 2)).toEqual([{ skill: 'Guitar', own: false }, { skill: 'Bass', own: true }])
  })

  it('leaves out other branches', () => {
    expect(versionElements(tree, 4)).toEqual([{ skill: 'Guitar', own: false }, { skill: 'Keys', own: true }])
  })

  it('lists Other instrument for an original that lists no parts', () => {
    expect(versionElements(buildTree([old(1, [], null)]), 1)).toEqual([{ skill: 'Other instrument', own: false }])
  })

  it('keeps listing what a kept full mix held after its own version is edited', () => {
    const edited = v(1, { skillsAdded: ['Drums', 'Synth'], stems: [{ recordingId: 'd', labels: ['Drums'], name: null, playerId: 'u1', addedIn: 1, edits: [], replaces: null, volume: 1, muted: false }] })
    const child = v(2, { parentVersion: 1, skillsAdded: ['Bass'], stems: [old(1, [], null).stems![0], { recordingId: 'b', labels: ['Bass'], name: null, playerId: 'u2', addedIn: 2, edits: [], replaces: null, volume: 1, muted: false }] })
    expect(versionElements(buildTree([edited, child]), 2)).toEqual([
      { skill: 'Other instrument', own: false },
      { skill: 'Bass', own: true },
    ])
  })

  it('treats a stem someone named Full mix like any other stem', () => {
    const named = v(5, { parentVersion: 3, skillsAdded: ['Keys'], stems: [{ recordingId: 'k5', labels: ['Keys'], name: 'Full mix', playerId: 'u1', addedIn: 5, edits: [], replaces: null, volume: 1, muted: false }] })
    expect(versionElements(buildTree([...tree.nodes, named]), 5)).toEqual([{ skill: 'Keys', own: true }])
  })

  it('still lists the line in a version that keeps the full mix', () => {
    const kept = v(5, { parentVersion: 3, skillsAdded: ['Keys'], stems: [tree.get(3)!.stems![0], { ...tree.get(4)!.stems![0], recordingId: 'k5', labels: ['Keys'], name: null, addedIn: 5, fromMix: undefined }] })
    const withChild = buildTree([...tree.nodes, kept])
    expect(versionElements(withChild, 5)).toEqual([
      { skill: 'Guitar', own: false },
      { skill: 'Bass', own: false },
      { skill: 'Drums', own: false },
      { skill: 'Keys', own: true },
    ])
  })
})

describe('versionElements on a stems version', () => {
  const stem = (recordingId: string, labels: StemDto['labels'], addedIn: number, extra: Partial<StemDto> = {}): StemDto => ({
    recordingId,
    labels,
    name: null,
    playerId: 'u1',
    addedIn,
    edits: [],
    replaces: null,
    volume: 1,
    muted: false,
    ...extra,
  })
  const guitar = stem('sg', ['Guitar'], 1)
  const vocals = stem('sv', ['Vocals'], 1)
  const bass = stem('sb', ['Bass'], 2)
  const mixedBass = stem('sbm', ['Bass'], 3, { replaces: 'sb', edits: [{ editorId: 'u3', tags: ['Mixing'] }] })
  const tree = buildTree([
    v(1, { stems: [guitar, vocals], skillsAdded: ['Guitar', 'Vocals'] }),
    v(2, { stems: [guitar, vocals, bass], skillsAdded: ['Bass'] }),
    v(3, {
      parentVersion: 2,
      stems: [guitar, mixedBass],
      finishedMix: { recordingId: 'fm', tags: ['Mastering'] },
      skillsAdded: ['Mixing', 'Mastering'],
    }),
  ])

  it('lists the original’s own parts from its stems', () => {
    expect(versionElements(tree, 1)).toEqual([
      { skill: 'Guitar', own: true },
      { skill: 'Vocals', own: true },
    ])
  })

  it('lists what the stems it plays carry, with the edits’ and finished mix’s work, and leaves out a stem it dropped', () => {
    expect(versionElements(tree, 3)).toEqual([
      { skill: 'Guitar', own: false },
      { skill: 'Bass', own: false },
      { skill: 'Mixing', own: true },
      { skill: 'Mastering', own: true },
    ])
  })

  it('still lists a MIDI or Lyrics part a version adds without audio', () => {
    const lyrics = buildTree([v(1, { stems: [guitar], skillsAdded: ['Guitar'] }), v(2, { stems: [guitar], skillsAdded: ['Lyrics'] })])
    expect(versionElements(lyrics, 2)).toEqual([
      { skill: 'Guitar', own: false },
      { skill: 'Lyrics', own: true },
    ])
  })
})

describe('allNeeds', () => {
  it('lists every version’s needs in vocabulary order, with the lowest version’s description', () => {
    const versions = [
      v(2, { needs: ['Keys', 'Other Strings'], needNotes: { 'Other Strings': ['viola'] } }),
      v(1, { needs: ['Drums', 'Other Strings'], needNotes: { 'Other Strings': ['cello'] } }),
    ]
    expect(allNeeds(versions)).toEqual({ needs: ['Drums', 'Keys', 'Other Strings'], needNotes: { 'Other Strings': ['cello'] } })
    const listed = [v(3, { needs: ['Other Strings'], needNotes: { 'Other Strings': ['harp'] } }), v(1, { needs: ['Other Strings'], needNotes: { 'Other Strings': ['viola', 'cello'] } })]
    expect(allNeeds(listed).needNotes).toEqual({ 'Other Strings': ['viola', 'cello'] })
  })

  it('is empty when no version needs anything', () => {
    expect(allNeeds([v(1, { needs: [] })])).toEqual({ needs: [], needNotes: {} })
  })
})
