import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import CreditsFooter from './CreditsFooter.tsx'

it('credits every icon with a link to its Noun Project page and its creator', () => {
  render(<CreditsFooter />)
  const footer = screen.getByRole('contentinfo')
  expect(within(footer).getByText('Icon credits')).toBeInTheDocument()

  const items = within(footer).getAllByRole('listitem')
  expect(items).toHaveLength(55)
  for (const item of items) {
    const link = within(item).getByRole('link')
    expect(link.getAttribute('href')).toMatch(/^https:\/\/thenounproject\.com\/icon\/.+/)
    expect(item).toHaveTextContent(/ by (Eucalyp|Meko|Side Project|D\. Das|Amethyst Studio|Gianluca Manzana|ing\.mixa)$/)
  }

  const microphone = within(footer).getByRole('link', { name: 'Microphone' })
  expect(microphone).toHaveAttribute('href', 'https://thenounproject.com/icon/microphone-2610161/')
  expect(microphone.closest('li')).toHaveTextContent('Microphone by Eucalyp')
  const check = within(footer).getByRole('link', { name: 'Check Mark' })
  expect(check.closest('li')).toHaveTextContent('Check Mark by Meko')
  const organ = within(footer).getByRole('link', { name: 'organ' })
  expect(organ).toHaveAttribute('href', 'https://thenounproject.com/icon/organ-8495923/')
  expect(organ.closest('li')).toHaveTextContent('organ by Side Project')
  const samples = within(footer).getByRole('link', { name: 'Multitrack Recording' })
  expect(samples).toHaveAttribute('href', 'https://thenounproject.com/icon/multitrack-recording-3158991/')
  expect(samples.closest('li')).toHaveTextContent('Multitrack Recording by Eucalyp')
  const midi = within(footer).getByRole('link', { name: 'MIDI' })
  expect(midi).toHaveAttribute('href', 'https://thenounproject.com/icon/midi-5620393/')
  expect(midi.closest('li')).toHaveTextContent('MIDI by D. Das')
  const laurel = within(footer).getByRole('link', { name: 'Laurel Wreath' })
  expect(laurel).toHaveAttribute('href', 'https://thenounproject.com/icon/laurel-wreath-3154133/')
  expect(laurel.closest('li')).toHaveTextContent('Laurel Wreath by Eucalyp')
})

it('links the Noun Project and the CC BY 3.0 license', () => {
  render(<CreditsFooter />)
  expect(screen.getByRole('link', { name: 'Noun Project' })).toHaveAttribute('href', 'https://thenounproject.com/')
  expect(screen.getByRole('link', { name: 'CC BY 3.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/3.0/',
  )
})
