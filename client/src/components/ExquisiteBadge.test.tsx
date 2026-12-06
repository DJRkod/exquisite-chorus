import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import ExquisiteBadge from './ExquisiteBadge.tsx'

it('reads as "Exquisite", with its laurel hidden from assistive technology', () => {
  const { container } = render(<ExquisiteBadge />)
  expect(screen.getByText('Exquisite')).toHaveClass('badge', 'exquisite')
  expect(container.querySelector('.icon')).toHaveAttribute('aria-hidden', 'true')
})
