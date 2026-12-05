import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { envelope } from '../test/fakeApi.ts'
import { renderApp } from '../test/renderApp.tsx'

const ADA = { id: 'u1', email: 'ada@example.com', displayName: 'Ada Lovelace', skills: ['Bass'] }
const HEADLINE = 'Finish your unfinished tracks with musicians who play what they need.'

const address = () => screen.getByTestId('address')

describe('Welcome and the home page', () => {
  it('shows Welcome to a signed-out visitor at home, with both ways in and the three steps', async () => {
    renderApp('/')

    expect(await screen.findByRole('heading', { level: 1, name: HEADLINE })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup')
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/signin')
    for (const step of ['Post a track', 'Get matched', 'Pass it on']) {
      expect(screen.getByRole('heading', { name: step })).toBeInTheDocument()
    }
    // Welcome sits outside the signed-in shell, but still credits the icons.
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('contentinfo')).getByText('Icon credits')).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/$/)
  })

  it('shows the Feed at home once signed in', async () => {
    renderApp('/', {
      'GET /api/auth/me': envelope(200, 'OK', ADA),
      'GET /api/projects?matched=true': envelope(200, 'OK', []),
    })

    expect(await screen.findByRole('heading', { level: 1, name: 'Projects that need you' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: HEADLINE })).not.toBeInTheDocument()
  })

  it('takes a visitor from Welcome to sign-up and on to the Feed', async () => {
    renderApp('/', {
      'POST /api/auth/signup': envelope(201, 'Account created', ADA),
      'GET /api/projects?matched=true': envelope(200, 'OK', []),
    })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('link', { name: 'Create an account' }))
    await user.type(await screen.findByLabelText('Display name'), 'Ada Lovelace')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('checkbox', { name: 'Bass' }))
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { name: 'Projects that need you' })).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/$/)
  })

  it('keeps sending a signed-out visit to a project page through sign-in and back', async () => {
    renderApp('/projects/abc', {
      'POST /api/auth/login': envelope(200, 'Signed in', ADA),
    })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Email'), 'ada@example.com')
    expect(address()).toHaveTextContent(/^\/signin$/)
    expect(screen.queryByRole('heading', { name: HEADLINE })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await screen.findByRole('navigation', { name: 'Main' })
    expect(address()).toHaveTextContent(/^\/projects\/abc$/)
  })
})
