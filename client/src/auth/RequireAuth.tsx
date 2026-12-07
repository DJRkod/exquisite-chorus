import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth, type FromState } from './useAuth.ts'

/**
 * Renders children for a signed-in user; otherwise sends them to sign in, or
 * home to Welcome when they have just signed out.
 */
export default function RequireAuth({ children }: { children: ReactNode }) {
  const { status, signedOutHere } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <p role="status">Loading…</p>
  if (status === 'signedOut' && signedOutHere) return <Navigate to="/" replace />
  if (status === 'signedOut') {
    const state: FromState = {
      from: { pathname: location.pathname, search: location.search, hash: location.hash },
    }
    return <Navigate to="/signin" replace state={state} />
  }
  return <>{children}</>
}
