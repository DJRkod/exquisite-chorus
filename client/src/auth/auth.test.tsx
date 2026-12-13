import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EMAIL_NOT_CONFIRMED } from '@exquisite-chorus/shared/messages'
import { describe, expect, it } from 'vitest'
import { envelope, sentBody } from '../test/fakeApi.ts'
import { renderApp } from '../test/renderApp.tsx'

const ADA = { id: 'u1', email: 'ada@example.com', displayName: 'Ada Lovelace' }
const SIGNED_IN_AS_ADA = { 'GET /api/auth/me': envelope(200, 'OK', ADA) }
const FEED = 'Projects that need you'
const CHECK_EMAIL = 'Check your email'
const WELCOME = 'Finish your unfinished tracks with musicians who play what they need.'

const address = () => screen.getByTestId('address')

/** Fills sign-up step 1 and continues to "What do you play?". */
async function fillAccountStep(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(await screen.findByLabelText('Display name'), name)
  await user.type(screen.getByLabelText('Email'), 'ada@example.com')
  await user.type(screen.getByLabelText('Password'), 'hunter22!')
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await screen.findByRole('heading', { name: 'What do you play?' })
}

describe('auth flows', () => {
  it('widens the page for the skills step only', async () => {
    renderApp('/signup', {})
    const user = userEvent.setup()
    expect((await screen.findByLabelText('Display name')).closest('main')).not.toHaveClass('wide')
    await fillAccountStep(user, 'Ada Lovelace')
    expect(screen.getByRole('heading', { name: 'What do you play?' }).closest('main')).toHaveClass('wide')
  })

  it('signs up with valid input and is asked to check the email, still signed out', async () => {
    const { fetch } = renderApp('/signup', {
      'POST /api/auth/signup': envelope(201, 'Check your email', { email: 'ada@example.com' }),
    })
    const user = userEvent.setup()

    await fillAccountStep(user, 'Ada Lovelace')
    await user.click(screen.getByRole('checkbox', { name: 'Bass' }))
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { name: CHECK_EMAIL })).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/check-email$/)
    expect(sentBody(fetch, 'POST /api/auth/signup')).toEqual({
      displayName: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'hunter22!',
      skills: ['Bass'],
    })
  })

  it('sends a typed description for an Other skill, and none when left blank', async () => {
    const { fetch } = renderApp('/signup', {
      'POST /api/auth/signup': envelope(201, 'Check your email', { email: 'ada@example.com' }),
    })
    const user = userEvent.setup()

    await fillAccountStep(user, 'Ada Lovelace')
    await user.click(screen.getByRole('checkbox', { name: 'Other strings' }))
    await user.click(screen.getByRole('checkbox', { name: 'Other brass' }))
    await user.type(screen.getByRole('textbox', { name: 'Describe Other strings' }), 'cello')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { name: CHECK_EMAIL })).toBeInTheDocument()
    expect(sentBody(fetch, 'POST /api/auth/signup')).toMatchObject({
      skills: ['Other Strings', 'Other Brass'],
      skillNotes: { 'Other Strings': 'cello' },
    })
  })

  it('asks for a display name that shows something, and counts an emoji as one character', async () => {
    const { fetch } = renderApp('/signup', { 'POST /api/auth/signup': envelope(201, 'Check your email', { email: 'ada@example.com' }) })
    const user = userEvent.setup()
    const name = await screen.findByLabelText('Display name')
    fireEvent.change(name, { target: { value: ' \u200B ' } })
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(name).toHaveAccessibleDescription('Enter a display name.')
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('heading', { name: 'What do you play?' })).not.toBeInTheDocument()

    fireEvent.change(name, { target: { value: '🎸'.repeat(51) } })
    expect(name).toHaveValue('🎸'.repeat(50))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('checkbox', { name: 'Bass' }))
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await screen.findByRole('heading', { name: CHECK_EMAIL })
    expect(sentBody(fetch, 'POST /api/auth/signup')).toMatchObject({ displayName: '🎸'.repeat(50) })
  })

  it('shows the server message on a failed sign-up', async () => {
    renderApp('/signup', {
      'POST /api/auth/signup': envelope(500, 'Server error'),
    })
    const user = userEvent.setup()

    await fillAccountStep(user, 'Ada')
    await user.click(screen.getByRole('checkbox', { name: 'Vocals' }))
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Server error')
  })

  it('sends a taken email back to the email field, with a way to sign in', async () => {
    renderApp('/signup', {
      'POST /api/auth/signup': envelope(409, 'An account with that email already exists'),
    })
    const user = userEvent.setup()

    await fillAccountStep(user, 'Ada')
    await user.click(screen.getByRole('checkbox', { name: 'Vocals' }))
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    const email = await screen.findByLabelText('Email')
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument()
    expect(email).toHaveFocus()
    expect(email).toHaveValue('ada@example.com')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('An account with that email already exists')
    expect(screen.getByRole('link', { name: 'Sign in instead' })).toHaveAttribute('href', '/signin')

    // A new address clears the message; the picked skill is still there.
    await user.clear(email)
    await user.type(email, 'ada2@example.com')
    expect(email).toHaveFocus()
    expect(email).not.toHaveAttribute('aria-invalid')
    expect(email).not.toHaveAccessibleDescription()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('checkbox', { name: 'Vocals' })).toBeChecked()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('asks what you play before creating the account, and needs at least one skill', async () => {
    const { fetch } = renderApp('/signup', {
      'POST /api/auth/signup': envelope(201, 'Check your email', { email: 'ada@example.com' }),
    })
    const user = userEvent.setup()

    await fillAccountStep(user, 'Ada Lovelace')
    expect(fetch.mock.calls.some(([url]) => url === '/api/auth/signup')).toBe(false)
    expect(screen.getByText('Pick at least one')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled()
    expect(screen.getByRole('group', { name: 'Voice' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Woodwinds' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Studio' })).toBeInTheDocument()

    // Picked out of order; sent in picker order.
    await user.click(screen.getByRole('checkbox', { name: 'Mixing' }))
    await user.click(screen.getByRole('checkbox', { name: 'Guitar' }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { name: CHECK_EMAIL })).toBeInTheDocument()
    expect(sentBody(fetch, 'POST /api/auth/signup')).toMatchObject({ skills: ['Guitar', 'Mixing'] })
  })

  it('goes back from the skills step with the account details and picked skills kept', async () => {
    renderApp('/signup')
    const user = userEvent.setup()

    await fillAccountStep(user, 'Ada Lovelace')
    await user.click(screen.getByRole('checkbox', { name: 'Drums' }))
    await user.click(screen.getByRole('button', { name: 'Back' }))

    expect(await screen.findByRole('heading', { name: 'Create an account' })).toBeInTheDocument()
    expect(screen.getByLabelText('Display name')).toHaveValue('Ada Lovelace')
    expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com')

    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('checkbox', { name: 'Drums' })).toBeChecked()
  })

  it('shows the server message on wrong credentials and keeps the entered email', async () => {
    renderApp('/signin', {
      'POST /api/auth/login': envelope(401, 'Invalid email or password'),
    })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password')
    expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com')
    expect(address()).toHaveTextContent('/signin')
    expect(screen.queryByRole('button', { name: 'Send a new link' })).not.toBeInTheDocument()
  })

  it('asks an unconfirmed account to confirm first and offers a new link for the typed address', async () => {
    const { fetch } = renderApp('/signin', {
      'POST /api/auth/login': envelope(403, EMAIL_NOT_CONFIRMED),
      'POST /api/auth/resend-confirmation': envelope(200, 'sent'),
    })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(EMAIL_NOT_CONFIRMED)
    expect(address()).toHaveTextContent(/^\/signin$/)
    await user.click(screen.getByRole('button', { name: 'Send a new link' }))
    await waitFor(() =>
      expect(sentBody(fetch, 'POST /api/auth/resend-confirmation')).toEqual({ email: 'ada@example.com' }),
    )
  })

  it('sends unknown routes to home', async () => {
    renderApp('/somewhere', SIGNED_IN_AS_ADA)

    expect(await screen.findByRole('heading', { name: FEED })).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/$/)
  })

  it('redirects a signed-out visit to sign-in, then returns to the original route', async () => {
    renderApp('/friends?tab=mine', {
      'POST /api/auth/login': envelope(200, 'Signed in', ADA),
      'GET /api/friends': envelope(200, 'OK', []),
    })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Email'), 'ada@example.com')
    expect(address()).toHaveTextContent(/^\/signin$/)
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Friends' })).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/friends\?tab=mine$/)
  })

  it('ends a detour to sign-up at "Check your email", since the account waits for its link', async () => {
    renderApp('/friends?tab=mine', {
      'POST /api/auth/signup': envelope(201, 'Check your email', { email: 'ada@example.com' }),
    })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('link', { name: /create an account/i }))
    await fillAccountStep(user, 'Ada Lovelace')
    await user.click(screen.getByRole('checkbox', { name: 'Bass' }))
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { level: 1, name: CHECK_EMAIL })).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/check-email$/)
  })

  it('shows the home page directly when the session is already signed in', async () => {
    renderApp('/', SIGNED_IN_AS_ADA)

    expect(await screen.findByRole('heading', { name: FEED })).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
  })

  it('sends a signed-in visit to /signin on to home', async () => {
    renderApp('/signin', SIGNED_IN_AS_ADA)

    expect(await screen.findByRole('heading', { name: FEED })).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/$/)
  })

  it('signs out from home, clearing the user and showing Welcome', async () => {
    const { fetch } = renderApp('/', {
      ...SIGNED_IN_AS_ADA,
      'POST /api/auth/logout': { status: 204 },
    })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Sign out' }))

    expect(await screen.findByRole('heading', { name: WELCOME })).toBeInTheDocument()
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/$/)
    expect(fetch.mock.calls.some(([url, init]) => url === '/api/auth/logout' && init?.method === 'POST')).toBe(true)
  })

  it('signs out from another page onto Welcome, not the sign-in page', async () => {
    renderApp('/friends', {
      ...SIGNED_IN_AS_ADA,
      'GET /api/friends': envelope(200, 'OK', []),
      'POST /api/auth/logout': { status: 204 },
    })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Sign out' }))

    expect(await screen.findByRole('heading', { name: WELCOME })).toBeInTheDocument()
    await waitFor(() => expect(address()).toHaveTextContent(/^\/$/))
  })

  it('waits for health before asking who is signed in', async () => {
    const { fetch } = renderApp('/')

    await screen.findByRole('heading', { name: WELCOME })
    const urls = fetch.mock.calls.map(([url]) => String(url))
    expect(urls.indexOf('/api/health')).toBe(0)
    expect(urls.indexOf('/api/auth/me')).toBeGreaterThan(0)
  })

  it('links sign-in and sign-up pages to each other', async () => {
    renderApp('/signin')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('link', { name: /create an account/i }))
    expect(await screen.findByRole('heading', { name: 'Create an account' })).toBeInTheDocument()
    expect(screen.getByText(/at least 8 characters/i)).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /sign in/i }))
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    await waitFor(() => expect(address()).toHaveTextContent('/signin'))
  })
})
