import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import PianoRoll from './PianoRoll.tsx'
import type { MidiNote, ParsedMidi } from './parseMidi.ts'

function note(pitch: number, start: number, length: number): MidiNote {
  return { pitch, start, length, velocity: 90, track: 0 }
}

function midi(notes: MidiNote[]): ParsedMidi {
  return { ticksPerQuarter: 100, notes, timeSignature: null }
}

const three = midi([note(60, 0, 100), note(62, 100, 100), note(64, 200, 100)])

describe('PianoRoll', () => {
  it('draws one rectangle per note', () => {
    const { container } = render(<PianoRoll data={three} fileName="riff.mid" />)
    expect(container.querySelectorAll('rect')).toHaveLength(3)
  })

  it('is a focusable scroll region named for the file', () => {
    render(<PianoRoll data={three} fileName="riff.mid" />)
    const region = screen.getByRole('region', { name: 'Piano roll of riff.mid' })
    expect(region).toHaveAttribute('tabindex', '0')
  })

  it('shows the summary and gives it to the drawing as its name', () => {
    render(<PianoRoll data={three} fileName="riff.mid" />)
    expect(screen.getByText('3 notes · 1 bar · C4–E4')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '3 notes · 1 bar · C4–E4' })).toBeInTheDocument()
  })

  it('pluralises bars and handles a single note', () => {
    render(<PianoRoll data={midi([note(60, 0, 100), note(60, 500, 100)])} fileName="a.mid" />)
    expect(screen.getByText('2 notes · 2 bars · C4')).toBeInTheDocument()
  })

  it('says so when a file has no notes', () => {
    render(<PianoRoll data={midi([])} fileName="empty.mid" />)
    expect(screen.getByText('No notes')).toBeInTheDocument()
  })

  it('tells the reader when only the start of a file is drawn', () => {
    const notes = Array.from({ length: 10_001 }, (_, i) => note(60 + (i % 12), i * 10, 10))
    const { container } = render(<PianoRoll data={midi(notes)} fileName="big.mid" />)
    expect(container.querySelectorAll('rect')).toHaveLength(10_000)
    expect(screen.getByText(/only the start of this file/)).toHaveTextContent(/Download for the whole file/)
  })

  it('says nothing about truncation for a normal file', () => {
    render(<PianoRoll data={three} fileName="riff.mid" />)
    expect(screen.queryByText(/only the start/)).not.toBeInTheDocument()
  })
})
