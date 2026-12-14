// A soft accent glow on a card that follows the mouse pointer. One listener
// for the whole page tells the card under the pointer where the pointer is
// (--mx, --my); motion.css draws the glow there while the card is hovered.
// Touch has no pointer to follow, so it is left out.
import { useEffect } from 'react'

export function useSpotlight(): void {
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return
      const card = event.target.closest<HTMLElement>('.card')
      if (!card) return
      const box = card.getBoundingClientRect()
      card.style.setProperty('--mx', `${event.clientX - box.left}px`)
      card.style.setProperty('--my', `${event.clientY - box.top}px`)
    }
    document.addEventListener('pointermove', onMove, { passive: true })
    return () => document.removeEventListener('pointermove', onMove)
  }, [])
}
