// The project title that glides from a card into the project page's header
// during the page transition. Only the card being opened carries the
// transition's name, since a name may appear once on a page.
import type { CSSProperties } from 'react'
import { useViewTransitionState, type To } from 'react-router-dom'

/** The style that names this element as the project title while a page transition to `to` runs. */
export function useTitleMorph(to: To): CSSProperties | undefined {
  return useViewTransitionState(to) ? { viewTransitionName: 'project-title' } : undefined
}
