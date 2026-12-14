import { STEM_NEEDS_PART } from '@exquisite-chorus/shared/messages'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { NOT_AUDIO, pickedName, type PickedStem } from '../recordings/upload.ts'
import { installMedia } from '../test/fakeMedia.ts'
import StemsPicker from './StemsPicker.tsx'

let media: ReturnType<typeof installMedia>
beforeEach(() => {
  media = installMedia({ durationSeconds: 111 })
  reported = []
})
afterEach(() => media.restore())

/** Every list the picker reported, latest last. */
let reported: PickedStem[][] = []
const latest = () => reported.at(-1) ?? []

function Harness({ disabled }: { disabled?: boolean }) {
  const [stems, setStems] = useState<PickedStem[]>([])
  function change(next: PickedStem[]) {
    reported.push(next)
    setStems(next)
  }
  return <StemsPicker id="t" label="Add stems" stems={stems} onChange={change} disabled={disabled} />
}

const flac = (name: string) => new File(['fLaC-bytes'], name, { type: 'audio/flac' })

async function pick(user: ReturnType<typeof userEvent.setup>, ...files: File[]) {
  await user.upload(screen.getByLabelText('Choose stem files'), files)
  for (const file of files) await screen.findByText(`${file.name} · 1:51`)
}

it('lists each picked file with its length, and asks what it plays without offering studio work', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await pick(user, flac('shaker.flac'), flac('organ.flac'))

  const row = screen.getByRole('group', { name: 'What does shaker.flac play?' })
  expect(within(row).getByRole('checkbox', { name: 'Percussion' })).toBeInTheDocument()
  expect(within(row).getByRole('checkbox', { name: 'Lyrics' })).toBeInTheDocument()
  for (const studio of ['Production', 'Mixing', 'Mastering']) {
    expect(within(row).queryByRole('checkbox', { name: studio })).not.toBeInTheDocument()
  }
  expect(latest().map((s) => [pickedName(s), s.durationMs, s.labels])).toEqual([
    ['shaker.flac', 111000, []],
    ['organ.flac', 111000, []],
  ])
})

it('says on the row when a stem has no part yet, until one is picked', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await pick(user, flac('shaker.flac'))
  const row = screen.getByRole('group', { name: 'What does shaker.flac play?' })
  expect(within(row).getByRole('alert')).toHaveTextContent(STEM_NEEDS_PART)

  await user.click(within(row).getByRole('checkbox', { name: 'Percussion' }))
  expect(within(row).queryByRole('alert')).not.toBeInTheDocument()
  expect(latest()[0].labels).toEqual(['Percussion'])
})

it('keeps an optional name, and removes a stem', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await pick(user, flac('shaker.flac'), flac('organ.flac'))
  await user.type(screen.getByLabelText('Name for shaker.flac (optional)'), 'Shaker')
  expect(latest()[0].name).toBe('Shaker')

  await user.click(screen.getByRole('button', { name: 'Remove shaker.flac' }))
  expect(latest().map((s) => pickedName(s))).toEqual(['organ.flac'])
  expect(screen.queryByText(/shaker\.flac/)).not.toBeInTheDocument()
})

it('refuses a file that is not audio and keeps the rest', async () => {
  const user = userEvent.setup({ applyAccept: false })
  render(<Harness />)
  await user.upload(screen.getByLabelText('Choose stem files'), [new File(['x'], 'cover.png', { type: 'image/png' }), flac('bass.flac')])
  expect(await screen.findByText(`cover.png: ${NOT_AUDIO}`)).toBeInTheDocument()
  await screen.findByText('bass.flac · 1:51')
  expect(latest().map((s) => pickedName(s))).toEqual(['bass.flac'])
})

it('locks picking, naming, labelling and removing while disabled', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<Harness />)
  await pick(user, flac('shaker.flac'))
  rerender(<Harness disabled />)
  expect(screen.getByLabelText('Choose stem files')).toBeDisabled()
  expect(screen.getByLabelText('Name for shaker.flac (optional)')).toBeDisabled()
  expect(screen.getByRole('checkbox', { name: 'Percussion' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Remove shaker.flac' })).toBeDisabled()
})

it('offers no saved recordings outside a page that provides them', () => {
  render(<Harness />)
  expect(screen.queryByRole('button', { name: 'Choose from your recordings' })).not.toBeInTheDocument()
})

it('nudges toward separate stems for a stem with several parts or named as a mix, blocking nothing', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await pick(user, flac('band.flac'))
  const row = () => screen.getByRole('group', { name: 'What does band.flac play?' })
  const hint = /Separate stems let others mix and replace each part/
  await user.click(within(row()).getByRole('checkbox', { name: 'Guitar' }))
  expect(screen.queryByText(hint)).not.toBeInTheDocument()
  await user.click(within(row()).getByRole('checkbox', { name: 'Bass' }))
  await user.click(within(row()).getByRole('checkbox', { name: 'Drums' }))
  expect(screen.getByText(hint)).toBeInTheDocument()
  expect(latest()[0].labels).toEqual(['Guitar', 'Bass', 'Drums'])

  await user.click(within(row()).getByRole('checkbox', { name: 'Bass' }))
  await user.click(within(row()).getByRole('checkbox', { name: 'Drums' }))
  expect(screen.queryByText(hint)).not.toBeInTheDocument()
  await user.type(screen.getByLabelText(/^Name for band\.flac/), 'Full mix')
  expect(screen.getByText(hint)).toBeInTheDocument()
})
