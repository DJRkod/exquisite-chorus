// The skill vocabulary and its family matching rule. The rule lives in the
// shared package, which has no test runner of its own, so it is tested here.
import { describe, expect, it } from 'vitest'
import type { Skill } from '@exquisite-chorus/shared'
import {
  AI_LEVELS,
  EFFECTS_LEVELS,
  GENRES,
  LEVEL_FIELDS,
  LEVEL_SCALES,
  MOODS,
  OTHER,
  OTHER_SKILLS,
  POST_PROCESSING_LEVELS,
  SKILL_CATEGORIES,
  SKILL_NOTE_MAX,
  SKILL_FAMILIES,
  SKILLS,
  fitsNeed,
  matchingSkills,
  remainingDescribedNeeds,
  remainingNeeds,
  skillLabel,
  skillsMatch,
} from '@exquisite-chorus/shared/vocabulary'

const INSTRUMENTS = [
  'Vocals', 'Choir', 'Guitar', 'Electric guitar', 'Bass', 'Banjo', 'Mandolin', 'Harmonica',
  'Percussion', 'Drums', 'Tambourine', 'Maracas', 'Xylophone', 'Keys', 'Organ', 'Accordion',
  'Synth', 'Turntables', 'Samples', 'MIDI', 'Strings', 'Violin', 'Harp', 'Brass', 'Trumpet', 'French horn',
  'Woodwinds', 'Saxophone', 'Clarinet', 'Flute', 'Recorder', 'Bagpipes', 'Cello', 'Piano', 'Sitar', 'Modular',
]
const OTHERS = [
  'Other Strings', 'Other Brass', 'Other Woodwinds', 'Other Percussion', 'Other Keys', 'Other Guitar',
  'Other voice', 'Other folk', 'Other electronic', 'Other instrument',
]
const STUDIO = ['Production', 'Mixing', 'Mastering', 'Lyrics', 'Other studio skill']

describe('skill list', () => {
  it('has the 36 instruments, 10 Other entries and 5 studio skills, each once', () => {
    expect(INSTRUMENTS).toHaveLength(36)
    expect(SKILLS).toHaveLength(51)
    expect([...SKILLS].sort()).toEqual([...INSTRUMENTS, ...OTHERS, ...STUDIO].sort())
  })

  it('lists the eleven Other entries, and the 40-character limit on their descriptions', () => {
    expect([...OTHER_SKILLS].sort()).toEqual([...OTHERS, 'Other studio skill'].sort())
    expect(SKILL_NOTE_MAX).toBe(40)
  })

  it('offers Other last among genres and moods', () => {
    expect(OTHER).toBe('Other')
    expect(GENRES.at(-1)).toBe(OTHER)
    expect(MOODS.at(-1)).toBe(OTHER)
  })

  it('lists every genre and mood once, the original ones first and Other last', () => {
    expect(GENRES).toEqual([
      'Indie', 'Folk', 'Lo-fi', 'Hip-hop', 'R&B', 'Jazz', 'Electronic', 'Rock',
      'Pop', 'Soul', 'Funk', 'Blues', 'Country', 'Metal', 'Punk', 'Classical', 'Ambient', 'Reggae',
      'Other',
    ])
    expect(MOODS).toEqual([
      'Mellow', 'Dreamy', 'Upbeat', 'Dark', 'Driving',
      'Melancholy', 'Romantic', 'Epic', 'Playful', 'Tense', 'Hopeful', 'Aggressive',
      'Other',
    ])
  })

  it('keeps every name the app shipped with, spelled the same', () => {
    for (const name of ['Vocals', 'Guitar', 'Bass', 'Drums', 'Keys', 'Synth', 'Strings', 'Brass', 'Production', 'Mixing', 'Lyrics']) {
      expect(SKILLS).toContain(name)
    }
  })

  it('shows the picker groups in order, and lists skills in that order', () => {
    expect(Object.keys(SKILL_CATEGORIES)).toEqual([
      'Voice', 'Guitar & bass', 'Folk', 'Drums & percussion', 'Keys', 'Electronic',
      'Strings', 'Brass', 'Woodwinds', 'Other', 'Studio',
    ])
    expect(SKILLS).toEqual(Object.values(SKILL_CATEGORIES).flat())
  })

  it('lists Samples, MIDI, Modular and then Other electronic in the Electronic group, after Synth and Turntables, in no family', () => {
    expect(SKILL_CATEGORIES.Electronic).toEqual(['Synth', 'Turntables', 'Samples', 'MIDI', 'Modular', 'Other electronic'])
    expect(matchingSkills(['Samples'])).toEqual(['Samples'])
    expect(matchingSkills(['Modular'])).toEqual(['Modular'])
    expect(matchingSkills(['MIDI'])).toEqual(['MIDI'])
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

describe('skillsMatch, the rule for filling a need', () => {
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

describe('Other entries, when filling a need', () => {
  it('match their family both ways, and others in the same entry', () => {
    expect(skillsMatch('Other Strings', 'Strings')).toBe(true)
    expect(skillsMatch('Strings', 'Other Strings')).toBe(true)
    expect(skillsMatch('Other Strings', 'Other Strings')).toBe(true)
    expect(skillsMatch('Other Guitar', 'Guitar')).toBe(true)
    expect(skillsMatch('Other Percussion', 'Percussion')).toBe(true)
  })

  it('do not match a sibling in the family', () => {
    expect(skillsMatch('Other Strings', 'Violin')).toBe(false)
    expect(skillsMatch('Other Brass', 'Trumpet')).toBe(false)
  })

  it('make Vocals a family of Other voice only', () => {
    expect(skillsMatch('Other voice', 'Vocals')).toBe(true)
    expect(skillsMatch('Vocals', 'Other voice')).toBe(true)
    expect(skillsMatch('Choir', 'Vocals')).toBe(false)
  })

  it('leave Other folk and Other electronic on their own, as no family covers them', () => {
    expect(matchingSkills(['Other folk'])).toEqual(['Other folk'])
    expect(matchingSkills(['Other electronic'])).toEqual(['Other electronic'])
  })

  it('leave Other instrument and Other studio skill on their own', () => {
    expect(matchingSkills(['Other instrument'])).toEqual(['Other instrument'])
    expect(matchingSkills(['Other studio skill'])).toEqual(['Other studio skill'])
  })
})

describe('Cello, Piano and Sitar', () => {
  it('sit in Strings, Keys and Folk, Piano before Organ and the Other entries last', () => {
    expect(SKILL_CATEGORIES.Strings).toEqual(['Strings', 'Violin', 'Cello', 'Harp', 'Other Strings'])
    expect(SKILL_CATEGORIES.Keys).toEqual(['Keys', 'Piano', 'Organ', 'Accordion', 'Other Keys'])
    expect(SKILL_CATEGORIES.Folk).toEqual(['Banjo', 'Mandolin', 'Harmonica', 'Sitar', 'Other folk'])
  })

  it('match Cello with Strings and Piano with Keys both ways, but not their siblings', () => {
    expect(skillsMatch('Cello', 'Strings')).toBe(true)
    expect(skillsMatch('Strings', 'Cello')).toBe(true)
    expect(skillsMatch('Piano', 'Keys')).toBe(true)
    expect(skillsMatch('Keys', 'Piano')).toBe(true)
    expect(skillsMatch('Cello', 'Violin')).toBe(false)
    expect(skillsMatch('Piano', 'Organ')).toBe(false)
  })

  it('match Sitar only with itself', () => {
    expect(matchingSkills(['Sitar'])).toEqual(['Sitar'])
    expect(skillsMatch('Sitar', 'Banjo')).toBe(false)
  })

  it('let a Cello part fill a need for Strings', () => {
    expect(remainingNeeds(['Strings', 'Drums'], ['Cello'])).toEqual(['Drums'])
  })
})

describe('matchingSkills', () => {
  const sorted = (skills: readonly Skill[]) => [...skills].sort()

  it('does not add the family to a named member', () => {
    expect(matchingSkills(['Saxophone'])).toEqual(['Saxophone'])
    expect(matchingSkills(['Xylophone'])).toEqual(['Xylophone'])
  })

  it('adds the family to an Other member', () => {
    expect(sorted(matchingSkills(['Other Woodwinds']))).toEqual(['Other Woodwinds', 'Woodwinds'])
  })

  it('adds every member to a family', () => {
    expect(sorted(matchingSkills(['Woodwinds']))).toEqual(
      ['Bagpipes', 'Clarinet', 'Flute', 'Other Woodwinds', 'Recorder', 'Saxophone', 'Woodwinds'],
    )
  })

  it('leaves skills with no family alone', () => {
    expect(sorted(matchingSkills(['Choir', 'Mixing']))).toEqual(['Choir', 'Mixing'])
  })

  it('returns nothing for nothing, and no duplicates', () => {
    expect(matchingSkills([])).toEqual([])
    const both = matchingSkills(['Strings', 'Violin'])
    expect(new Set(both).size).toBe(both.length)
    expect(sorted(both)).toEqual(['Cello', 'Harp', 'Other Strings', 'Strings', 'Violin'])
  })
})

describe('fitsNeed, the rule for who a need fits', () => {
  it('lets a family player fit a member need, but not a member player a family need', () => {
    expect(fitsNeed('Percussion', 'Xylophone')).toBe(true)
    expect(fitsNeed('Xylophone', 'Percussion')).toBe(false)
    expect(fitsNeed('Woodwinds', 'Saxophone')).toBe(true)
    expect(fitsNeed('Saxophone', 'Woodwinds')).toBe(false)
  })

  it('lets an Other player fit a need for their family, and the family fit an Other need', () => {
    expect(fitsNeed('Other Strings', 'Strings')).toBe(true)
    expect(fitsNeed('Violin', 'Strings')).toBe(false)
    expect(fitsNeed('Strings', 'Other Strings')).toBe(true)
    expect(fitsNeed('Other voice', 'Vocals')).toBe(true)
    expect(fitsNeed('Vocals', 'Other voice')).toBe(true)
  })

  it('does not let an Other player fit a sibling need', () => {
    expect(fitsNeed('Other Strings', 'Violin')).toBe(false)
  })

  it('fits a skill to itself, but not to a sibling', () => {
    expect(fitsNeed('Bass', 'Bass')).toBe(true)
    expect(fitsNeed('Saxophone', 'Clarinet')).toBe(false)
    expect(fitsNeed('Clarinet', 'Saxophone')).toBe(false)
  })

  it('leaves Other entries in no family on their own', () => {
    for (const skill of ['Other folk', 'Other electronic', 'Other instrument', 'Other studio skill'] as const) {
      expect(matchingSkills([skill])).toEqual([skill])
    }
  })

  it('follows the same rule in every family', () => {
    for (const [family, members] of Object.entries(SKILL_FAMILIES) as [Skill, readonly Skill[]][]) {
      for (const member of members) {
        const isOther = OTHER_SKILLS.includes(member)
        expect(fitsNeed(member, member), member).toBe(true)
        expect(fitsNeed(member, family), `${member} -> ${family}`).toBe(isOther)
        expect(fitsNeed(family, member), `${family} -> ${member}`).toBe(true)
      }
    }
  })
})

describe('remainingNeeds', () => {
  it('removes the need an added part fills and keeps the rest', () => {
    expect(remainingNeeds(['Bass', 'Drums'], ['Bass'])).toEqual(['Drums'])
  })

  it('lets a family member fill a family need', () => {
    expect(remainingNeeds(['Woodwinds'], ['Saxophone'])).toEqual([])
  })

  it('fills an exact need before a family need', () => {
    expect(remainingNeeds(['Woodwinds', 'Saxophone'], ['Saxophone'])).toEqual(['Woodwinds'])
  })

  it('fills each need once, so a second part of the same family fills nothing', () => {
    expect(remainingNeeds(['Woodwinds'], ['Saxophone', 'Clarinet'])).toEqual([])
  })

  it('takes exact matches across every part before any family match', () => {
    expect(remainingNeeds(['Woodwinds', 'Flute'], ['Saxophone', 'Flute'])).toEqual([])
  })

  it('lets a member part fill a family need, though its player does not fit that need', () => {
    expect(remainingNeeds(['Percussion'], ['Xylophone'])).toEqual([])
  })

  it('fills the first matching need in the list when a part could fill several', () => {
    expect(remainingNeeds(['Drums', 'Tambourine'], ['Percussion'])).toEqual(['Tambourine'])
  })

  it('leaves the needs alone for a part that fills none of them', () => {
    expect(remainingNeeds(['Bass'], ['Lyrics'])).toEqual(['Bass'])
  })

  it('returns the needs unchanged, in order, when either list is empty', () => {
    expect(remainingNeeds(['Vocals', 'Bass'], [])).toEqual(['Vocals', 'Bass'])
    expect(remainingNeeds([], ['Bass'])).toEqual([])
  })
})

describe('contribution levels', () => {
  it('lists the post-processing steps from raw to fully processed', () => {
    expect(POST_PROCESSING_LEVELS).toEqual(['Raw', 'Minimal', 'Lightly Corrected', 'Heavily Corrected', 'Fully Processed'])
  })

  it('lists the effects steps from raw to full', () => {
    expect(EFFECTS_LEVELS).toEqual(['Raw', 'Light', 'Heavy', 'Full'])
  })

  it('lists the AI steps from none to full', () => {
    expect(AI_LEVELS).toEqual(['None', 'Minimal', 'Medium', 'Full'])
  })

  it('maps each field to its steps, in the order forms show them', () => {
    expect(LEVEL_FIELDS).toEqual(['postProcessing', 'effects', 'ai'])
    expect(LEVEL_SCALES).toEqual({ postProcessing: POST_PROCESSING_LEVELS, effects: EFFECTS_LEVELS, ai: AI_LEVELS })
  })
})

describe('skillLabel', () => {
  it('shows every Other entry in sentence case', () => {
    expect(OTHER_SKILLS.map(skillLabel)).toEqual([
      'Other strings', 'Other brass', 'Other woodwinds', 'Other percussion', 'Other keys', 'Other guitar',
      'Other voice', 'Other folk', 'Other electronic', 'Other instrument', 'Other studio skill',
    ])
  })

  it('leaves every other skill and unknown text as it is', () => {
    for (const skill of SKILLS.filter((s) => !OTHER_SKILLS.includes(s))) expect(skillLabel(skill)).toBe(skill)
    expect(skillLabel('Other')).toBe('Other')
    expect(skillLabel('Other Things')).toBe('Other Things')
  })
})

describe('remainingDescribedNeeds', () => {
  const strings = { needs: ['Other Strings'] as Skill[], needNotes: { 'Other Strings': ['viola', 'contrabass'] } }

  it('fills one described need per added part, the earlier ones first', () => {
    expect(remainingDescribedNeeds(strings, ['Other Strings'])).toEqual({
      needs: ['Other Strings'],
      needNotes: { 'Other Strings': ['contrabass'] },
    })
  })

  it('removes the need once every description is filled', () => {
    expect(remainingDescribedNeeds(strings, ['Other Strings', 'Other Strings'])).toEqual({ needs: [], needNotes: {} })
  })

  it('gives an undescribed need one slot', () => {
    expect(remainingDescribedNeeds({ needs: ['Other Strings', 'Bass'], needNotes: {} }, ['Other Strings'])).toEqual({
      needs: ['Bass'],
      needNotes: {},
    })
  })

  it('fills slots exactly as remainingNeeds fills the same list with each description as its own need', () => {
    const needs: Skill[] = ['Strings', 'Other Strings']
    const expanded: Skill[] = ['Strings', 'Other Strings', 'Other Strings']
    for (const added of [['Violin'], ['Other Strings'], ['Violin', 'Other Strings'], ['Strings', 'Cello']] as Skill[][]) {
      const left = remainingNeeds(expanded, added).filter((need) => need === 'Other Strings').length
      const result = remainingDescribedNeeds({ needs, needNotes: { 'Other Strings': ['viola', 'contrabass'] } }, added)
      expect(result.needs).toEqual(needs.filter((need) => remainingNeeds(expanded, added).includes(need)))
      expect(result.needNotes['Other Strings'] ?? []).toEqual(['viola', 'contrabass'].slice(2 - left))
    }
  })

  it('agrees with remainingNeeds when no need is described', () => {
    const needs: Skill[] = ['Woodwinds', 'Saxophone', 'Bass', 'Drums']
    const added: Skill[] = ['Saxophone', 'Clarinet', 'Percussion']
    expect(remainingDescribedNeeds({ needs, needNotes: {} }, added)).toEqual({ needs: remainingNeeds(needs, added), needNotes: {} })
  })
})
