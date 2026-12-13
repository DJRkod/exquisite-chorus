import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from './useAuth.ts'
import { ReauthForm } from './ReauthForm.tsx'

function renderForm(label: string, onSignedIn = () => {}) {
  const auth: AuthState = {
    status: 'signedIn',
    user: { id: 'u1', email: 'ada@example.com', displayName: 'Ada' } as AuthState['user'],
    signedOutHere: false,
    signIn: vi.fn(async () => {}),
    signUp: vi.fn(),
    confirmEmail: vi.fn(),
    signOut: vi.fn(),
    updateSkills: vi.fn(),
  }
  render(
    <AuthContext.Provider value={auth}>
      <ReauthForm label={label} onSignedIn={onSignedIn} />
    </AuthContext.Provider>,
  )
  return auth
}

it('shows the button label its caller supplies', () => {
  renderForm('Sign in and retry')
  expect(screen.getByRole('button', { name: 'Sign in and retry' })).toBeInTheDocument()
})

it('signs in with the entered password, then hands back to the caller', async () => {
  const user = userEvent.setup()
  const onSignedIn = vi.fn()
  const auth = renderForm('Sign in and save', onSignedIn)
  expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com')
  await user.type(screen.getByLabelText('Password'), 'hunter22')
  await user.click(screen.getByRole('button', { name: 'Sign in and save' }))
  expect(auth.signIn).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'hunter22' })
  expect(onSignedIn).toHaveBeenCalledOnce()
})
