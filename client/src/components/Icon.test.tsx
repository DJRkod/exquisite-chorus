import { SKILL_CATEGORIES, SKILLS } from '@exquisite-chorus/shared/vocabulary'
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

  it.each(Object.entries(SKILL_CATEGORIES))('draws a different image for each skill in %s', (_group, skills) => {
    const src = (skill: string) => iconOf(render(<SkillIcon skill={skill} />).container)!.style.getPropertyValue('--icon')
    const images = skills.map(src)
    expect(new Set(images).size).toBe(images.length)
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
