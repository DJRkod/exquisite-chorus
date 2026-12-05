import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import CreditsFooter from './CreditsFooter.tsx'

it('credits every icon with a link to its Noun Project page and its creator', () => {
  render(<CreditsFooter />)
  const footer = screen.getByRole('contentinfo')
  expect(within(footer).getByText('Icon credits')).toBeInTheDocument()

  const items = within(footer).getAllByRole('listitem')
  expect(items).toHaveLength(14)
  for (const item of items) {
    const link = within(item).getByRole('link')
    expect(link.getAttribute('href')).toMatch(/^https:\/\/thenounproject\.com\/icon\/.+/)
    expect(item).toHaveTextContent(/ by (Eucalyp|Meko)$/)
  }

  const microphone = within(footer).getByRole('link', { name: 'Microphone' })
  expect(microphone).toHaveAttribute('href', 'https://thenounproject.com/icon/microphone-2610161/')
  expect(microphone.closest('li')).toHaveTextContent('Microphone by Eucalyp')
  const check = within(footer).getByRole('link', { name: 'Check Mark' })
  expect(check.closest('li')).toHaveTextContent('Check Mark by Meko')
})

it('links the Noun Project and the CC BY 3.0 license', () => {
  render(<CreditsFooter />)
  expect(screen.getByRole('link', { name: 'Noun Project' })).toHaveAttribute('href', 'https://thenounproject.com/')
  expect(screen.getByRole('link', { name: 'CC BY 3.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/3.0/',
  )
})
