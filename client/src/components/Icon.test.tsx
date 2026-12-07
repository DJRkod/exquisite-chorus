import { SKILLS } from '@exquisite-chorus/shared/vocabulary'
import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import credits from '../assets/icons/credits.json'
import { Icon, SkillIcon } from './Icon.tsx'
import { preloadIcons } from './preloadIcons.ts'

const iconOf = (container: HTMLElement) => container.querySelector<HTMLElement>('.icon')

describe('SkillIcon', () => {
  it.each(SKILLS)('draws an icon for %s, hidden from assistive technology', (skill) => {
    const { container } = render(<SkillIcon skill={skill} />)
    const icon = iconOf(container)
    expect(icon).not.toBeNull()
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(icon!.style.getPropertyValue('--icon')).toMatch(/^url\(".+"\)$/)
  })

  it.each(SKILLS)('credits the icon drawn for %s exactly once', (skill) => {
    expect(credits.filter((c) => c.used_for.includes(skill))).toHaveLength(1)
  })

  it('draws Violin and Trumpet with their family icon', () => {
    const src = (skill: string) => iconOf(render(<SkillIcon skill={skill} />).container)!.style.getPropertyValue('--icon')
    expect(src('Violin')).toBe(src('Strings'))
    expect(src('Trumpet')).toBe(src('Brass'))
    expect(src('Saxophone')).not.toBe(src('Woodwinds'))
  })

  it('draws Other Strings and Other Brass with their family icon, and other Other entries with their own', () => {
    const src = (skill: string) => iconOf(render(<SkillIcon skill={skill} />).container)!.style.getPropertyValue('--icon')
    expect(src('Other Strings')).toBe(src('Strings'))
    expect(src('Other Brass')).toBe(src('Brass'))
    expect(src('Other Woodwinds')).not.toBe(src('Woodwinds'))
    expect(src('Other voice')).not.toBe(src('Vocals'))
  })

  it('draws nothing for a skill it does not know', () => {
    const { container } = render(<SkillIcon skill="Kazoo" />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('Icon', () => {
  it.each(['play', 'pause', 'check', 'laurel'] as const)('draws the %s icon', (name) => {
    const { container } = render(<Icon name={name} />)
    expect(iconOf(container)!.style.getPropertyValue('--icon')).toMatch(/^url\(".+"\)$/)
  })
})

describe('preloadIcons', () => {
  it('fetches every skill icon, once, ahead of the skill picker', () => {
    const made: string[] = []
    vi.stubGlobal(
      'Image',
      class {
        set src(url: string) {
          made.push(url)
        }
      },
    )
    try {
      preloadIcons()
      preloadIcons()
    } finally {
      vi.unstubAllGlobals()
    }
    expect(new Set(made).size).toBe(made.length)
    const fetched = made.map((url) => `url("${url}")`)
    for (const skill of SKILLS) {
      expect(fetched).toContain(iconOf(render(<SkillIcon skill={skill} />).container)!.style.getPropertyValue('--icon'))
    }
  })
})
