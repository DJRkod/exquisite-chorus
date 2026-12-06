import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it } from 'vitest'
import type { PickedAttachment } from '../recordings/upload.ts'
import AttachmentPicker from './AttachmentPicker.tsx'

/** A Standard MIDI File: the MThd header, then one MTrk holding only the end of track. */
const MIDI = new Uint8Array([
  ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 0x60],
  ...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0, 0xff, 0x2f, 0],
])
const PNG_HEAD = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52])

const bass = () => new File([MIDI], 'bass.mid', { type: 'audio/midi' })
const lyrics = () => new File(['Verse one\nLa la la\n'], 'lyrics.txt', { type: 'text/plain' })
const photo = () => new File([PNG_HEAD], 'photo.mid', { type: 'audio/midi' })

function Harness({ disabled = false }: { disabled?: boolean }) {
  const [files, setFiles] = useState<PickedAttachment[]>([])
  return <AttachmentPicker id="att" label="MIDI and text files" files={files} onChange={setFiles} disabled={disabled} />
}

const input = () => screen.getByLabelText('Choose MIDI or text files')
const listed = () => screen.queryAllByRole('listitem').map((item) => item.textContent)

it('lists several picked files with their kinds and removes one', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  expect(screen.getByRole('group', { name: 'MIDI and text files' })).toBeInTheDocument()
  expect(input()).toHaveAccessibleDescription(/MIDI files up to 1 MB/)

  await user.upload(input(), [bass(), lyrics()])

  expect(await screen.findByText('bass.mid')).toBeInTheDocument()
  expect(listed()).toEqual(['MIDIbass.midRemove', 'Textlyrics.txtRemove'])

  await user.click(screen.getByRole('button', { name: 'Remove bass.mid' }))
  expect(listed()).toEqual(['Textlyrics.txtRemove'])
})

it('adds to the files already picked', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.upload(input(), [lyrics()])
  await screen.findByText('lyrics.txt')
  await user.upload(input(), [bass()])
  expect(await screen.findByText('bass.mid')).toBeInTheDocument()
  expect(listed()).toHaveLength(2)
})

it('names a refused file without dropping the others', async () => {
  const user = userEvent.setup({ applyAccept: false })
  render(<Harness />)

  await user.upload(input(), [bass(), photo(), lyrics()])

  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('photo.mid: That isn’t a MIDI file.')
  expect(listed()).toEqual(['MIDIbass.midRemove', 'Textlyrics.txtRemove'])
})

it('locks picking and removing while sending', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<Harness />)
  await user.upload(input(), [bass()])
  await screen.findByText('bass.mid')

  rerender(<Harness disabled />)
  // The harness keeps its state across the rerender, so the file stays listed.
  expect(input()).toBeDisabled()
  expect(within(screen.getByRole('list')).getByRole('button', { name: 'Remove bass.mid' })).toBeDisabled()
})
