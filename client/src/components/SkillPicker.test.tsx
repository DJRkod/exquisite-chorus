import type { Skill, SkillNotes } from '@exquisite-chorus/shared'
import { SKILL_CATEGORIES, SKILLS, skillLabel } from '@exquisite-chorus/shared/vocabulary'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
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
  expect(screen.getByTestId('notes')).toHaveTextContent('{"Other Strings":["cello"]}')
})

it('discards the description when its entry is unticked, so a re-tick starts empty', async () => {
  render(<NotesHarness initial={['Other Strings']} initialNotes={{ 'Other Strings': ['cello'] }} />)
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

describe('several descriptions under one Other entry', () => {
  const boxes = () => screen.getAllByRole('textbox')
  const notes = () => JSON.parse(screen.getByTestId('notes').textContent!) as SkillNotes

  function FormHarness({ onSubmit }: { onSubmit: (notes: SkillNotes) => void }) {
    const [value, setValue] = useState<Skill[]>(['Other Strings'])
    const [described, setDescribed] = useState<SkillNotes>({})
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit(described)
        }}
      >
        <SkillPicker id="t" legend="Your skills" value={value} onChange={setValue} notes={described} onNotesChange={setDescribed} />
        <button type="submit">Save</button>
      </form>
    )
  }

  it('adds an empty box after Enter confirms a description, moving focus to it without sending the form', async () => {
    const onSubmit = vi.fn()
    render(
      <form onSubmit={onSubmit}>
        <NotesHarness initial={['Other Guitar']} />
      </form>,
    )
    const user = userEvent.setup()
    expect(boxes()).toHaveLength(1)
    await user.type(screen.getByRole('textbox', { name: 'Describe Other guitar' }), '7 string{Enter}')
    expect(boxes()).toHaveLength(2)
    expect(screen.getByRole('textbox', { name: 'Describe Other guitar, 2 of 5' })).toHaveFocus()
    await user.keyboard('8 string{Enter}lap steel{Enter}')
    expect(boxes().map((box) => (box as HTMLInputElement).value)).toEqual(['7 string', '8 string', 'lap steel', ''])
    expect(notes()).toEqual({ 'Other Guitar': ['7 string', '8 string', 'lap steel'] })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('shows no empty box with five descriptions, and brings it back when one is removed', async () => {
    render(<NotesHarness initial={['Other Strings']} initialNotes={{ 'Other Strings': ['a', 'b', 'c', 'd', 'e'] }} />)
    expect(boxes()).toHaveLength(5)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Remove c' }))
    expect(boxes().map((box) => (box as HTMLInputElement).value)).toEqual(['a', 'b', 'd', 'e', ''])
    expect(boxes()[2]).toHaveFocus()
  })

  it('reports typed text at once, and adds the next box only when the box is left', async () => {
    render(<NotesHarness initial={['Other Strings']} />)
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Describe Other strings' }), 'viola')
    expect(notes()).toEqual({ 'Other Strings': ['viola'] })
    expect(boxes()).toHaveLength(1)
    await user.tab()
    expect(boxes()).toHaveLength(2)
  })

  it('leaves Enter in an empty box alone', async () => {
    render(<NotesHarness initial={['Other Strings']} />)
    await userEvent.setup().type(screen.getByRole('textbox', { name: 'Describe Other strings' }), '{Enter}')
    expect(boxes()).toHaveLength(1)
  })

  it('sends text still in the box when the form’s button is pressed, adding no box first', async () => {
    const onSubmit = vi.fn()
    render(<FormHarness onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Describe Other strings' }), 'viola')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledWith({ 'Other Strings': ['viola'] })
    expect(boxes()).toHaveLength(1)
  })

  it('still adds no box on a button press after another entry’s boxes are gone', async () => {
    function TwoEntries({ onSubmit }: { onSubmit: () => void }) {
      const [value, setValue] = useState<Skill[]>(['Other Strings', 'Other Brass'])
      const [described, setDescribed] = useState<SkillNotes>({})
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit()
          }}
        >
          <SkillPicker id="t" legend="Your skills" value={value} onChange={setValue} notes={described} onNotesChange={setDescribed} />
          <button type="submit">Save</button>
        </form>
      )
    }
    const onSubmit = vi.fn()
    render(<TwoEntries onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('checkbox', { name: 'Other brass' }))
    await user.type(screen.getByRole('textbox', { name: 'Describe Other strings' }), 'viola')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(boxes()).toHaveLength(1)
  })

  it('adds a box when a description is confirmed after an earlier press on a button', async () => {
    render(<FormHarness onSubmit={() => {}} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.type(screen.getByRole('textbox', { name: 'Describe Other strings' }), 'viola')
    await user.tab()
    expect(boxes()).toHaveLength(2)
  })

  it('turns a cleared unconfirmed description back into the empty box', async () => {
    render(<NotesHarness initial={['Other Strings']} />)
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Describe Other strings' }), 'v{Backspace}')
    expect(notes()).toEqual({})
    expect(boxes()).toHaveLength(1)
    expect(boxes()[0]).toHaveFocus()
  })

  it('moves Enter in a confirmed description to the next box', async () => {
    render(<NotesHarness initial={['Other Strings']} initialNotes={{ 'Other Strings': ['viola', 'cello'] }} />)
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Describe Other strings' }), '{Enter}')
    expect(screen.getByRole('textbox', { name: 'Describe Other strings, 2 of 5' })).toHaveFocus()
    expect(boxes()).toHaveLength(3)
  })

  it('removes one description and keeps the rest in order', async () => {
    render(<NotesHarness initial={['Other Guitar']} initialNotes={{ 'Other Guitar': ['7 string', '8 string', 'lap steel'] }} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Remove 8 string' }))
    expect(notes()).toEqual({ 'Other Guitar': ['7 string', 'lap steel'] })
  })
})

it('pops a tile when it is ticked, but not when unticked or already ticked on arrival', async () => {
  const user = userEvent.setup()
  function Picker() {
    const [value, setValue] = useState<Skill[]>(['Bass'])
    return <SkillPicker id="t" legend="Your skills" value={value} onChange={setValue} />
  }
  render(<Picker />)
  const tile = (skill: Skill) => screen.getByRole('checkbox', { name: skillLabel(skill) }).closest('label')!
  expect(tile('Bass')).not.toHaveClass('pop')
  await user.click(screen.getByRole('checkbox', { name: 'Vocals' }))
  expect(tile('Vocals')).toHaveClass('pop')
  await user.click(screen.getByRole('checkbox', { name: 'Bass' }))
  expect(tile('Bass')).not.toHaveClass('pop')
})
