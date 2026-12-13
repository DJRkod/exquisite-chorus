import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { SKILL_CATEGORIES, SKILLS, skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import SkillPicker from './SkillPicker.tsx'

it('shows each skill with its icon, keeping the checkbox names to the skill alone', () => {
  render(<SkillPicker id="t" legend="Your skills" value={[]} onChange={() => {}} />)
  for (const skill of SKILLS) {
    const box = screen.getByRole('checkbox', { name: skillLabel(skill) })
    const icon = box.closest('label')!.querySelector('.icon')
    expect(icon).not.toBeNull()
    expect(icon).toHaveAttribute('aria-hidden', 'true')
  }
})

it('shows each skill as a tile holding its checkbox, icon and name', () => {
  render(<SkillPicker id="t" legend="Your skills" value={['Bass']} onChange={() => {}} />)
  for (const skill of SKILLS) {
    const tile = screen.getByRole('checkbox', { name: skillLabel(skill) }).closest('label')!
    expect(tile).toHaveClass('skill-tile')
    expect(tile.parentElement).toHaveClass('tiles')
    expect(tile.querySelector('.skill-name')).toHaveTextContent(skillLabel(skill))
  }
})

it('locks every tile while disabled', () => {
  render(<SkillPicker id="t" legend="Your skills" value={['Bass']} onChange={() => {}} disabled />)
  for (const box of screen.getAllByRole('checkbox')) expect(box).toBeDisabled()
})

it('shows the groups in order, each named by its heading, with its skills in order', () => {
  render(<SkillPicker id="t" legend="Your skills" value={[]} onChange={() => {}} />)
  const groups = screen.getAllByRole('group').filter((g) => g.tagName !== 'FIELDSET')
  expect(groups.map((g) => g.querySelector('.skill-group-name')!.textContent)).toEqual(Object.keys(SKILL_CATEGORIES))
  for (const [name, skills] of Object.entries(SKILL_CATEGORIES)) {
    const group = screen.getByRole('group', { name })
    expect(within(group).getAllByRole('checkbox').map((box) => box.closest('label')!.textContent)).toEqual(skills.map(skillLabel))
  }
})

it('lists Samples, MIDI, Modular and then Other electronic in the Electronic group, after Synth and Turntables', () => {
  render(<SkillPicker id="t" legend="Your skills" value={[]} onChange={() => {}} />)
  const electronic = screen.getByRole('group', { name: 'Electronic' })
  expect(within(electronic).getAllByRole('checkbox').map((box) => box.closest('label')!.textContent)).toEqual([
    'Synth',
    'Turntables',
    'Samples',
    'MIDI',
    'Modular',
    'Other electronic',
  ])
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

function NotesHarness({ initial = [], initialNotes = {} }: { initial?: Skill[]; initialNotes?: SkillNotes }) {
  const [value, setValue] = useState<Skill[]>(initial)
  const [notes, setNotes] = useState<SkillNotes>(initialNotes)
  return (
    <>
      <SkillPicker id="t" legend="Your skills" value={value} onChange={setValue} notes={notes} onNotesChange={setNotes} />
      <output data-testid="notes">{JSON.stringify(notes)}</output>
    </>
  )
}

it('reveals a description box under its group when an Other entry is ticked, without moving focus', async () => {
  render(<NotesHarness />)
  const user = userEvent.setup()
  expect(screen.queryByRole('textbox')).toBeNull()
  const box = screen.getByRole('checkbox', { name: 'Other strings' })
  await user.click(box)
  expect(box).toHaveFocus()
  const strings = screen.getByRole('group', { name: 'Strings' })
  await user.type(within(strings).getByRole('textbox', { name: 'Describe Other strings' }), 'cello')
  expect(screen.getByTestId('notes')).toHaveTextContent('{"Other Strings":"cello"}')
})

it('discards the description when its entry is unticked, so a re-tick starts empty', async () => {
  render(<NotesHarness initial={['Other Strings']} initialNotes={{ 'Other Strings': 'cello' }} />)
  const user = userEvent.setup()
  expect(screen.getByRole('textbox', { name: 'Describe Other strings' })).toHaveValue('cello')
  await user.click(screen.getByRole('checkbox', { name: 'Other strings' }))
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(screen.getByTestId('notes')).toHaveTextContent('{}')
  await user.click(screen.getByRole('checkbox', { name: 'Other strings' }))
  expect(screen.getByRole('textbox', { name: 'Describe Other strings' })).toHaveValue('')
})

it('shows no description boxes when the caller does not collect descriptions', async () => {
  render(<SkillPicker id="t" legend="Your skills" value={['Other Strings']} onChange={() => {}} />)
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('offers only the given choices, leaving out groups that have none', async () => {
  const onChange = vi.fn()
  render(<SkillPicker id="t" legend="What did you do?" value={[]} onChange={onChange} skills={['Production', 'Mixing', 'Mastering']} />)
  expect(screen.getAllByRole('checkbox').map((box) => box.closest('label')!.textContent)).toEqual(['Production', 'Mixing', 'Mastering'])
  expect(screen.getAllByRole('group').filter((g) => g.tagName !== 'FIELDSET').map((g) => g.querySelector('.skill-group-name')!.textContent)).toEqual([
    'Studio',
  ])
  await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Mixing' }))
  expect(onChange).toHaveBeenCalledWith(['Mixing'])
})
