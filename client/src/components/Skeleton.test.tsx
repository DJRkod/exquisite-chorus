import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import Skeleton from './Skeleton.tsx'

it('announces loading once and hides its placeholder cards from assistive technology', () => {
  const { container } = render(<Skeleton label="Loading projects…" />)
  expect(screen.getByRole('status')).toHaveTextContent('Loading projects…')
  const cards = container.querySelectorAll('.skeleton-card')
  expect(cards).toHaveLength(3)
  expect(cards[0].closest('[aria-hidden="true"]')).not.toBeNull()
})
