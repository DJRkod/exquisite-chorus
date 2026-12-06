import { SKILL_CATEGORIES, SKILLS } from '@exquisite-chorus/shared/vocabulary'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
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

it('shows the groups in order, each named by its heading, with its skills in order', () => {
  render(<SkillPicker id="t" legend="Your skills" value={[]} onChange={() => {}} />)
  const groups = screen.getAllByRole('group').filter((g) => g.tagName !== 'FIELDSET')
  expect(groups.map((g) => g.querySelector('.skill-group-name')!.textContent)).toEqual(Object.keys(SKILL_CATEGORIES))
  for (const [name, skills] of Object.entries(SKILL_CATEGORIES)) {
    const group = screen.getByRole('group', { name })
    expect(within(group).getAllByRole('checkbox').map((box) => box.closest('label')!.textContent)).toEqual(skills)
  }
})

it('shows stored skills as checked, wherever they now sit', () => {
  render(<SkillPicker id="t" legend="Your skills" value={['Strings', 'Drums']} onChange={() => {}} />)
  expect(screen.getByRole('checkbox', { name: 'Strings' })).toBeChecked()
  const percussion = screen.getByRole('group', { name: 'Drums & percussion' })
  expect(within(percussion).getByRole('checkbox', { name: 'Drums' })).toBeChecked()
})

it('reports choices in picker order', async () => {
  const onChange = vi.fn()
  const { rerender } = render(<SkillPicker id="t" legend="Your skills" value={[]} onChange={onChange} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('checkbox', { name: 'Saxophone' }))
  rerender(<SkillPicker id="t" legend="Your skills" value={onChange.mock.lastCall![0]} onChange={onChange} />)
  await user.click(screen.getByRole('checkbox', { name: 'Vocals' }))
  expect(onChange).toHaveBeenLastCalledWith(['Vocals', 'Saxophone'])
})
