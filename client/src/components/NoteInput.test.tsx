import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it } from 'vitest'
import NoteInput from './NoteInput.tsx'

function Harness() {
  const [value, setValue] = useState('')
  return <NoteInput id="t" entry="Other Strings" value={value} onChange={setValue} />
}

it('is labelled for its entry and marked optional', () => {
  render(<Harness />)
  const box = screen.getByRole('textbox', { name: 'Describe Other Strings' })
  expect(box).toHaveAccessibleDescription(/optional/i)
})

it('counts an emoji as one character, never cutting one in half', async () => {
  render(<Harness />)
  const box = screen.getByRole('textbox', { name: 'Describe Other Strings' })
  const family = '👨‍👩‍👧‍👦'
  fireEvent.change(box, { target: { value: family.repeat(45) } })
  expect(box).toHaveValue(family.repeat(40))
  expect(box).toHaveAccessibleDescription('Optional, up to 40 characters.')
})

it('refuses typing into a full field instead of dropping its last character', async () => {
  render(<Harness />)
  const box = screen.getByRole('textbox', { name: 'Describe Other Strings' })
  const full = 'a'.repeat(39) + 'z'
  fireEvent.change(box, { target: { value: full } })
  fireEvent.change(box, { target: { value: 'X' + full } })
  expect(box).toHaveValue(full)
})

it('stops typing at 40 characters', async () => {
  render(<Harness />)
  const box = screen.getByRole('textbox', { name: 'Describe Other Strings' })
  await userEvent.setup().type(box, 'x'.repeat(45))
  expect(box).toHaveValue('x'.repeat(40))
})
