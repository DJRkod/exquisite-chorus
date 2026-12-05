import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { errorMessage } from '../auth/errorMessage.ts'
import { useAuth } from '../auth/useAuth.ts'
import CreditsFooter from './CreditsFooter.tsx'

/** The signed-in shell: header with the main navigation, the user's name (to edit skills), and Sign out. */
export default function Layout() {
  const { user, signOut } = useAuth()
  const [error, setError] = useState<string | null>(null)

  async function handleSignOut() {
    setError(null)
    try {
      await signOut()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          <span className="app-name">
            <span className="logo-dot" aria-hidden="true" />
            Exquisite Chorus
          </span>
          <nav className="app-nav" aria-label="Main">
            <NavLink to="/" end>
              Feed
            </NavLink>
            <NavLink to="/projects/new">Start a project</NavLink>
            <NavLink to="/my">My projects</NavLink>
            <NavLink to="/recordings">Recordings</NavLink>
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
    </>
  )
}
