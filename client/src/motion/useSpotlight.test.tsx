import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useSpotlight } from './useSpotlight.ts'

function Cards() {
  useSpotlight()
  return (
    <ul>
      <li className="card" data-testid="card">
        <span data-testid="inside">Porch Chords</span>
      </li>
    </ul>
  )
}

describe('useSpotlight', () => {
  it('puts the glow under a mouse pointer on the card it is over', () => {
    const { getByTestId } = render(<Cards />)
    const card = getByTestId('card')
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 50 } as DOMRect)
    fireEvent.pointerMove(getByTestId('inside'), { pointerType: 'mouse', clientX: 130, clientY: 70 })
    expect(card.style.getPropertyValue('--mx')).toBe('30px')
    expect(card.style.getPropertyValue('--my')).toBe('20px')
  })

  it('ignores touch, where there is no pointer to follow', () => {
    const { getByTestId } = render(<Cards />)
    fireEvent.pointerMove(getByTestId('inside'), { pointerType: 'touch', clientX: 130, clientY: 70 })
    expect(getByTestId('card').style.getPropertyValue('--mx')).toBe('')
  })
})
