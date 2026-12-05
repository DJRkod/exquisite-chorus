import { SKILLS } from '@exquisite-chorus/shared/vocabulary'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import credits from '../assets/icons/credits.json'
import { Icon, SkillIcon } from './Icon.tsx'

const iconOf = (container: HTMLElement) => container.querySelector<HTMLElement>('.icon')

describe('SkillIcon', () => {
  it.each(SKILLS)('draws an icon for %s, hidden from assistive technology', (skill) => {
    const { container } = render(<SkillIcon skill={skill} />)
    const icon = iconOf(container)
    expect(icon).not.toBeNull()
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(icon!.style.getPropertyValue('--icon')).toMatch(/^url\(".+"\)$/)
  })

  it.each(SKILLS)('credits the icon drawn for %s', (skill) => {
    expect(credits.map((c) => c.skill)).toContain(skill.toLowerCase())
  })

  it('draws nothing for a skill it does not know', () => {
    const { container } = render(<SkillIcon skill="Kazoo" />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('Icon', () => {
  it.each(['play', 'pause', 'check'] as const)('draws the %s icon', (name) => {
    const { container } = render(<Icon name={name} />)
    expect(iconOf(container)!.style.getPropertyValue('--icon')).toMatch(/^url\(".+"\)$/)
  })
})
