import { GENRES, MOODS } from '@exquisite-chorus/shared/vocabulary'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import TagPicker from './TagPicker.tsx'

const GENRE_WARNING = 'Users may see a large number of genres as spam rather than accuracy. Pick anyway?'
const MOOD_WARNING = 'Users may see a large number of moods as spam rather than accuracy. Pick anyway?'

afterEach(() => {
  vi.restoreAllMocks()
})

it('shows genres as large chips rather than skill tiles', () => {
  render(<Harness />)
  const box = screen.getByRole('checkbox', { name: GENRES[0] })
  expect(box.closest('fieldset')).toHaveClass('tag-chips')
  expect(box.closest('label')).not.toHaveClass('skill-tile')
})

function Harness({ noun = 'genre', initial = [] as string[] }: { noun?: 'genre' | 'mood'; initial?: string[] }) {
  const [value, setValue] = useState<string[]>(initial)
  const [note, setNote] = useState('')
  return (
    <>
      <TagPicker
        id="t"
        legend={noun === 'genre' ? 'Genres' : 'Moods'}
        noun={noun}
        options={noun === 'genre' ? GENRES : MOODS}
        value={value}
        onChange={setValue}
        note={note}
        onNoteChange={setNote}
      />
      <output data-testid="value">{value.join(',')}</output>
      <output data-testid="note">{note}</output>
    </>
  )
}

const tick = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const chosen = () => screen.getByTestId('value').textContent

it('shows every option as a checkbox in a named group', () => {
  render(<Harness />)
  const group = screen.getByRole('group', { name: 'Genres' })
  expect(group.querySelectorAll('input[type="checkbox"]')).toHaveLength(GENRES.length)
})

it('keeps choices in vocabulary order, whatever order they were ticked in', async () => {
  render(<Harness />)
  await tick('Ambient')
  await tick('Folk')
  expect(chosen()).toBe('Folk,Ambient')
})

it('picks up to four without asking', async () => {
  const confirm = vi.spyOn(window, 'confirm')
  render(<Harness />)
  for (const genre of ['Indie', 'Folk', 'Lo-fi', 'Jazz']) await tick(genre)
  expect(confirm).not.toHaveBeenCalled()
  expect(chosen()).toBe('Indie,Folk,Lo-fi,Jazz')
})

it('asks before a fifth genre, and again before a sixth', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  render(<Harness initial={['Indie', 'Folk', 'Lo-fi', 'Jazz']} />)

  await tick('Rock')
  expect(confirm).toHaveBeenCalledWith(GENRE_WARNING)
  expect(screen.getByRole('checkbox', { name: 'Rock' })).not.toBeChecked()
  expect(chosen()).toBe('Indie,Folk,Lo-fi,Jazz')

  await tick('Rock')
  expect(screen.getByRole('checkbox', { name: 'Rock' })).toBeChecked()
  expect(chosen()).toBe('Indie,Folk,Lo-fi,Jazz,Rock')

  await tick('Pop')
  expect(confirm).toHaveBeenCalledTimes(3)
  expect(chosen()).toBe('Indie,Folk,Lo-fi,Jazz,Rock,Pop')
})

it('never asks when unticking, and asks again after going back to four', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<Harness initial={['Indie', 'Folk', 'Lo-fi', 'Jazz', 'Rock']} />)
  await tick('Rock')
  expect(confirm).not.toHaveBeenCalled()
  await tick('Pop')
  expect(confirm).toHaveBeenCalledTimes(1)
})

it('words the warning for moods', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  render(<Harness noun="mood" initial={['Mellow', 'Dreamy', 'Upbeat', 'Dark']} />)
  await tick('Epic')
  expect(confirm).toHaveBeenCalledWith(MOOD_WARNING)
})

it('asks for a description only while Other is ticked, and forgets it when Other is unticked', async () => {
  render(<Harness />)
  expect(screen.queryByRole('textbox', { name: 'Describe genre' })).toBeNull()
  await tick('Other')
  await userEvent.type(screen.getByRole('textbox', { name: 'Describe genre' }), 'Shoegaze')
  expect(screen.getByTestId('note').textContent).toBe('Shoegaze')

  await tick('Other')
  expect(screen.queryByRole('textbox', { name: 'Describe genre' })).toBeNull()
  expect(screen.getByTestId('note').textContent).toBe('')

  await tick('Other')
  expect(screen.getByRole('textbox', { name: 'Describe genre' })).toHaveValue('')
})
