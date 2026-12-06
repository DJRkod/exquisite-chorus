// The skill vocabulary and its family matching rule. The rule lives in the
// shared package, which has no test runner of its own, so it is tested here.
import { describe, expect, it } from 'vitest'
import type { Skill } from '@exquisite-chorus/shared'
import {
  SKILL_CATEGORIES,
  SKILL_FAMILIES,
  SKILLS,
  matchingSkills,
  skillsMatch,
} from '@exquisite-chorus/shared/vocabulary'

const INSTRUMENTS = [
  'Vocals', 'Choir', 'Guitar', 'Electric guitar', 'Bass', 'Banjo', 'Mandolin', 'Harmonica',
  'Percussion', 'Drums', 'Tambourine', 'Maracas', 'Xylophone', 'Keys', 'Organ', 'Accordion',
  'Synth', 'Turntables', 'Strings', 'Violin', 'Harp', 'Brass', 'Trumpet', 'French horn',
  'Woodwinds', 'Saxophone', 'Clarinet', 'Flute', 'Recorder', 'Bagpipes',
]
const STUDIO = ['Production', 'Mixing', 'Lyrics']

describe('skill list', () => {
  it('has the 30 instruments and 3 studio skills, each once', () => {
    expect(INSTRUMENTS).toHaveLength(30)
    expect([...SKILLS].sort()).toEqual([...INSTRUMENTS, ...STUDIO].sort())
  })

  it('keeps every name the app shipped with, spelled the same', () => {
    for (const name of ['Vocals', 'Guitar', 'Bass', 'Drums', 'Keys', 'Synth', 'Strings', 'Brass', ...STUDIO]) {
      expect(SKILLS).toContain(name)
    }
  })

  it('shows the picker groups in order, and lists skills in that order', () => {
    expect(Object.keys(SKILL_CATEGORIES)).toEqual([
      'Voice', 'Guitar & bass', 'Folk', 'Drums & percussion', 'Keys', 'Electronic',
      'Strings', 'Brass', 'Woodwinds', 'Studio',
    ])
    expect(SKILLS).toEqual(Object.values(SKILL_CATEGORIES).flat())
  })

  it('puts each family and its members in the same picker group, the family first', () => {
    for (const [family, members] of Object.entries(SKILL_FAMILIES)) {
      const group = Object.values(SKILL_CATEGORIES).find((g) => (g as readonly string[]).includes(family))!
      expect(group, family).toBeDefined()
      for (const member of members) expect(group, member).toContain(member)
      const familyFirst = members.every((m) => group.indexOf(m as never) > group.indexOf(family as never))
      expect(familyFirst, family).toBe(true)
    }
  })

  it('gives every member exactly one family, and every name is a known skill', () => {
    const members = Object.values(SKILL_FAMILIES).flat()
    expect(new Set(members).size).toBe(members.length)
    for (const name of [...Object.keys(SKILL_FAMILIES), ...members]) expect(SKILLS).toContain(name)
    for (const member of members) expect(Object.hasOwn(SKILL_FAMILIES, member), member).toBe(false)
  })
})

describe('skillsMatch', () => {
  it('matches a family and its member both ways', () => {
    expect(skillsMatch('Saxophone', 'Woodwinds')).toBe(true)
    expect(skillsMatch('Woodwinds', 'Saxophone')).toBe(true)
    expect(skillsMatch('Drums', 'Percussion')).toBe(true)
    expect(skillsMatch('Guitar', 'Electric guitar')).toBe(true)
  })

  it('matches a skill to itself', () => {
    expect(skillsMatch('Bass', 'Bass')).toBe(true)
    expect(skillsMatch('Mixing', 'Mixing')).toBe(true)
  })

  it('does not match members of the same family, or unrelated skills', () => {
    expect(skillsMatch('Saxophone', 'Clarinet')).toBe(false)
    expect(skillsMatch('Guitar', 'Banjo')).toBe(false)
    expect(skillsMatch('Keys', 'Synth')).toBe(false)
    expect(skillsMatch('Bass', 'Guitar')).toBe(false)
  })
})

describe('matchingSkills', () => {
  const sorted = (skills: readonly Skill[]) => [...skills].sort()

  it('adds the family to a member', () => {
    expect(sorted(matchingSkills(['Saxophone']))).toEqual(['Saxophone', 'Woodwinds'])
  })

  it('adds every member to a family', () => {
    expect(sorted(matchingSkills(['Woodwinds']))).toEqual(
      ['Bagpipes', 'Clarinet', 'Flute', 'Recorder', 'Saxophone', 'Woodwinds'],
    )
  })

  it('leaves skills with no family alone', () => {
    expect(sorted(matchingSkills(['Vocals', 'Mixing']))).toEqual(['Mixing', 'Vocals'])
  })

  it('returns nothing for nothing, and no duplicates', () => {
    expect(matchingSkills([])).toEqual([])
    const both = matchingSkills(['Strings', 'Violin'])
    expect(new Set(both).size).toBe(both.length)
    expect(sorted(both)).toEqual(['Harp', 'Strings', 'Violin'])
  })
})
