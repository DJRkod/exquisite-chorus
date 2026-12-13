import type { PublicUser, SignInRequest, SignUpRequest, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { createContext, useContext } from 'react'

export interface AuthState {
  status: 'loading' | 'signedIn' | 'signedOut'
  user: PublicUser | null
  /**
   * True once the user signed out with Sign out, until they sign in again:
   * signed-in pages then send them home to Welcome rather than to sign in.
   */
  signedOutHere: boolean
  /** Each rejects with an ApiError carrying the server's message. */
  signIn: (input: SignInRequest) => Promise<void>
  /** Creates the account unconfirmed and resolves with its address; the visitor stays signed out. */
  signUp: (input: SignUpRequest) => Promise<string>
  /** Confirms the address with the emailed token and the password, and signs in. */
  confirmEmail: (token: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Replaces the signed-in user's skills and descriptions and keeps the returned user. */
  updateSkills: (skills: Skill[], skillNotes: SkillNotes) => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside AuthProvider')
  return auth
}

/** Where RequireAuth was headed when it sent the visitor to sign in. */
export interface FromState {
  from?: { pathname: string; search: string; hash: string }
}

/** The route to return to after signing in or up. */
export function returnTo(state: unknown): string {
  const from = (state as FromState | null)?.from
  return from ? `${from.pathname}${from.search}${from.hash}` : '/'
}
