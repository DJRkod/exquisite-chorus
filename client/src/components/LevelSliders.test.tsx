import type { ContributionLevels } from '@exquisite-chorus/shared'
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import LevelSliders, { FULL_AI_WARNING } from './LevelSliders.tsx'

afterEach(() => {
  vi.restoreAllMocks()
})

/** The component with its own state, as a page would hold it; every change is also reported. */
function Harness({ initial = {}, onChange = () => {} }: { initial?: ContributionLevels; onChange?: (next: ContributionLevels) => void }) {
  const [levels, setLevels] = useState(initial)
  return (
    <LevelSliders
      id="t"
      value={levels}
      onChange={(next) => {
        onChange(next)
        setLevels(next)
      }}
    />
  )
}

const slider = (name: string) => screen.getByRole('slider', { name })
const move = (name: string, position: number) => fireEvent.change(slider(name), { target: { value: String(position) } })

it('starts all three sliders at Not stated', () => {
  render(<Harness />)
  for (const name of ['Post-processing', 'Effects', 'AI']) {
    expect(slider(name)).toHaveValue('0')
    expect(slider(name)).toHaveAttribute('aria-valuetext', 'Not stated')
  }
  expect(screen.getAllByRole('slider')).toHaveLength(3)
})

it('names the chosen step, both to screen readers and on screen', () => {
  const onChange = vi.fn()
  render(<Harness onChange={onChange} />)
  move('Post-processing', 3)
  expect(onChange).toHaveBeenLastCalledWith({ postProcessing: 'Lightly Corrected' })
  expect(slider('Post-processing')).toHaveAttribute('aria-valuetext', 'Lightly Corrected')
  expect(slider('Post-processing').closest('.level-slider')).toHaveTextContent('Lightly Corrected')
})

it('returns a slider to Not stated at the far left', () => {
  const onChange = vi.fn()
  render(<Harness initial={{ effects: 'Heavy', ai: 'None' }} onChange={onChange} />)
  move('Effects', 0)
  expect(onChange).toHaveBeenLastCalledWith({ ai: 'None' })
  expect(slider('Effects')).toHaveAttribute('aria-valuetext', 'Not stated')
})

it('explains what post-processing and effects cover', () => {
  render(<Harness />)
  expect(slider('Post-processing')).toHaveAccessibleDescription(/digital noise reduction, pitch and time correction/i)
  expect(slider('Effects')).toHaveAccessibleDescription(/delay, distortion, chorus and other traditional effects/i)
})

it('asks before AI goes to Full, and keeps the earlier step when declined', () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  const onChange = vi.fn()
  render(<Harness initial={{ ai: 'Medium' }} onChange={onChange} />)
  move('AI', 4)
  expect(confirm).toHaveBeenCalledOnce()
  expect(confirm).toHaveBeenCalledWith(FULL_AI_WARNING)
  expect(onChange).not.toHaveBeenCalled()
  expect(slider('AI')).toHaveAttribute('aria-valuetext', 'Medium')
  expect(slider('AI')).toHaveValue('3')

  confirm.mockReturnValue(true)
  move('AI', 4)
  expect(onChange).toHaveBeenLastCalledWith({ ai: 'Full' })
  expect(slider('AI')).toHaveAttribute('aria-valuetext', 'Full')
})

it('uses the warning text word for word', () => {
  expect(FULL_AI_WARNING).toBe(
    'Exquisite Chorus allows all kinds of music on our site, but we are primarily meant to put musicians in contact with other musicians. Fully AI contributions are generally discouraged. Are you sure you want to continue?',
  )
})

it('also asks when AI jumps straight from Not stated to Full', () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const onChange = vi.fn()
  render(<Harness onChange={onChange} />)
  move('AI', 4)
  expect(confirm).toHaveBeenCalledOnce()
  expect(onChange).toHaveBeenLastCalledWith({ ai: 'Full' })
})

it('does not ask when AI leaves Full or another slider reaches its top step', () => {
  const confirm = vi.spyOn(window, 'confirm')
  render(<Harness initial={{ ai: 'Full' }} />)
  move('AI', 2)
  move('Post-processing', 5)
  move('Effects', 4)
  expect(confirm).not.toHaveBeenCalled()
  expect(slider('Effects')).toHaveAttribute('aria-valuetext', 'Full')
})

it('asks once per mouse drag, so a held drag that is declined does not ask again until released', () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  render(<Harness initial={{ ai: 'Minimal' }} />)
  fireEvent.pointerDown(slider('AI'))
  move('AI', 4)
  move('AI', 4)
  move('AI', 4)
  expect(confirm).toHaveBeenCalledOnce()
  expect(slider('AI')).toHaveAttribute('aria-valuetext', 'Minimal')

  fireEvent.pointerUp(window)
  move('AI', 4)
  expect(confirm).toHaveBeenCalledTimes(2)
})

it('asks again after a cancelled drag', () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  render(<Harness />)
  fireEvent.pointerDown(slider('AI'))
  move('AI', 4)
  fireEvent.pointerCancel(window)
  move('AI', 4)
  expect(confirm).toHaveBeenCalledTimes(2)
})

it('asks on a key press even if the release of a declined drag never arrived', () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  render(<Harness />)
  fireEvent.pointerDown(slider('AI'))
  move('AI', 4)
  fireEvent.keyDown(slider('AI'), { key: 'End' })
  move('AI', 4)
  expect(confirm).toHaveBeenCalledTimes(2)
})

it('asks again on each key press after a decline', () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  render(<Harness />)
  move('AI', 4)
  move('AI', 4)
  expect(confirm).toHaveBeenCalledTimes(2)
})

it('disables all three sliders while the page is busy', () => {
  render(<LevelSliders id="t" value={{}} onChange={() => {}} disabled />)
  for (const s of screen.getAllByRole('slider')) expect(s).toBeDisabled()
})
