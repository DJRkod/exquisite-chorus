// Holds the signed-in user. The server session cookie (KTD3) is the source of
// truth: on mount this asks /api/auth/me, which answers null when signed out.
import type { SignInRequest, SignUpRequest, Skill, SkillNotes } from '@exquisite-chorus/shared'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import * as api from '../api/client.ts'
import { AuthContext, type AuthState } from './useAuth.ts'

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Pick<AuthState, 'status' | 'user' | 'signedOutHere'>>({
    status: 'loading',
    user: null,
    signedOutHere: false,
  })

  useEffect(() => {
    let current = true
    api.getMe().then(
      (user) =>
        current &&
        setState(user ? { status: 'signedIn', user, signedOutHere: false } : { status: 'signedOut', user: null, signedOutHere: false }),
      // A failure also leaves the visitor signed out; the sign-in form then
      // surfaces real server errors.
      () => current && setState({ status: 'signedOut', user: null, signedOutHere: false }),
    )
    return () => {
      current = false
    }
  }, [])

  const signIn = useCallback(async (input: SignInRequest) => {
    const user = await api.signIn(input)
    setState({ status: 'signedIn', user, signedOutHere: false })
  }, [])

  const signUp = useCallback(async (input: SignUpRequest) => (await api.signUp(input)).email, [])

  const confirmEmail = useCallback(async (token: string, password: string) => {
    const user = await api.confirmEmail(token, password)
    setState({ status: 'signedIn', user, signedOutHere: false })
  }, [])

  const signOut = useCallback(async () => {
    await api.signOut()
    setState({ status: 'signedOut', user: null, signedOutHere: true })
  }, [])

  const updateSkills = useCallback(async (skills: Skill[], skillNotes: SkillNotes) => {
    const user = await api.updateSkills(skills, skillNotes)
    setState({ status: 'signedIn', user, signedOutHere: false })
  }, [])

  const value = useMemo<AuthState>(
    () => ({ ...state, signIn, signUp, confirmEmail, signOut, updateSkills }),
    [state, signIn, signUp, confirmEmail, signOut, updateSkills],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
