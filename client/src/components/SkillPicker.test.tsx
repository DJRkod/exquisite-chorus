import { SKILLS } from '@exquisite-chorus/shared/vocabulary'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import SkillPicker from './SkillPicker.tsx'

it('shows each skill with its icon, keeping the checkbox names to the skill alone', () => {
  render(<SkillPicker id="t" legend="Your skills" value={[]} onChange={() => {}} />)
  for (const skill of SKILLS) {
    const box = screen.getByRole('checkbox', { name: skill })
    const icon = box.closest('label')!.querySelector('.icon')
    expect(icon).not.toBeNull()
    expect(icon).toHaveAttribute('aria-hidden', 'true')
  }
})
