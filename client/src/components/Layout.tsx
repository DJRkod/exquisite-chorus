import { useState, type MouseEvent } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { errorMessage } from '../auth/errorMessage.ts'
import { useAuth } from '../auth/useAuth.ts'
import { beatTarget } from '../motion/beatTargets.ts'
import MusicMotion from '../motion/MusicMotion.tsx'
import { useSpotlight } from '../motion/useSpotlight.ts'
import PlayerBar from '../player/PlayerBar.tsx'
import PlayerProvider from '../player/PlayerProvider.tsx'
import { usePlayer } from '../player/usePlayer.ts'
import CreditsFooter from './CreditsFooter.tsx'
import { focusMain, MAIN_ID } from './focusMain.ts'

/** Moves focus past the header to the page's <main>. */
function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault()
  focusMain()
}

/**
 * The signed-in shell: header with the main navigation, the user's name (to
 * edit skills), and Sign out, and the player bar under every page. Playback
 * carries on across these pages and stops on signing out.
 */
export default function Layout() {
  return (
    <PlayerProvider>
      <Shell />
    </PlayerProvider>
  )
}

function Shell() {
  const { user, signOut } = useAuth()
  const { engine } = usePlayer()
  const [error, setError] = useState<string | null>(null)
  useSpotlight()

  async function handleSignOut() {
    // Before the request, so the bar goes at once.
    engine.close()
    setError(null)
    try {
      await signOut()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <>
      <MusicMotion />
      <a className="skip-link" href={`#${MAIN_ID}`} onClick={skipToContent}>
        Skip to content
      </a>
      <header className="app-header">
        <div className="app-header-inner">
          {/* The dot pulses on the beat of whatever plays. */}
          <Link to="/" className="app-name">
            <span ref={beatTarget} className="logo-dot" aria-hidden="true" />
            Exquisite Chorus
          </Link>
          <nav className="app-nav" aria-label="Main">
            <NavLink to="/" end>
              Feed
            </NavLink>
            <NavLink to="/projects/new">Start a project</NavLink>
            <NavLink to="/my">My projects</NavLink>
            <NavLink to="/friends">Friends</NavLink>
          </nav>
          <div className="app-user">
            <NavLink to="/skills" className="user-name">
              {user?.displayName}
              <span className="visually-hidden"> (your skills)</span>
            </NavLink>
            <button type="button" onClick={handleSignOut}>
              Sign out
            </button>
          </div>
        </div>
        {error && (
          <p className="form-error app-header-error" role="alert">
            {error}
          </p>
        )}
      </header>
      <Outlet />
      <CreditsFooter />
      <PlayerBar />
    </>
  )
}
