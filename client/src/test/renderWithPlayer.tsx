import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import PlayerBar from '../player/PlayerBar.tsx'
import PlayerProvider from '../player/PlayerProvider.tsx'

/**
 * Renders `ui` inside a player and its bar, under a router (the bar links
 * back to pages). Rerendering keeps the same player.
 */
export function renderWithPlayer(ui: ReactNode, { route = '/' }: { route?: string } = {}) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={[route]}>
        <PlayerProvider>
          {children}
          <PlayerBar />
        </PlayerProvider>
      </MemoryRouter>
    )
  }
  return render(ui, { wrapper: Wrapper })
}

/** The shared element single files play through. */
export const playerAudio = () => document.querySelector('audio')!
