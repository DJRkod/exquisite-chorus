import {
  CONFIRM_LINK_EXPIRED,
  CONFIRM_LINK_INVALID,
  CONFIRM_LINK_USED,
  CONFIRMATION_RESENT,
} from '@exquisite-chorus/shared/messages'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { envelope, sentBody, type Routes } from '../test/fakeApi.ts'
import { renderApp } from '../test/renderApp.tsx'

const ADA = { id: 'u1', email: 'ada@example.com', displayName: 'Ada Lovelace', skills: ['Bass'], skillNotes: {} }
const FEED = 'Projects that need you'
const RESENT = envelope(200, CONFIRMATION_RESENT)
const address = () => screen.getByTestId('address')

/** "Check your email" as sign-up leaves it, with the address in router state. */
async function checkEmailFor(email: string, routes: Routes = {}) {
  const app = renderApp('/signin', routes)
  await screen.findByRole('heading', { name: 'Sign in' })
  await act(() => app.router.navigate('/check-email', { state: { email } }))
  await screen.findByRole('heading', { name: 'Check your email' })
  return app
}

function calls(fetch: ReturnType<typeof renderApp>['fetch'], key: string) {
  return fetch.mock.calls.filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}` === key)
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Check your email', () => {
  it('names the address and sends a new link for it', async () => {
    const { fetch } = await checkEmailFor('ada@example.com', { 'POST /api/auth/resend-confirmation': RESENT })
    const user = userEvent.setup()

    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Send a new link' }))

    expect(await screen.findByText(CONFIRMATION_RESENT)).toBeInTheDocument()
    expect(sentBody(fetch, 'POST /api/auth/resend-confirmation')).toEqual({ email: 'ada@example.com' })
  })

  it('shows the wait message when resends are rate-limited', async () => {
    await checkEmailFor('ada@example.com', {
      'POST /api/auth/resend-confirmation': envelope(429, 'Too many attempts. Try again in a few minutes.'),
    })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Send a new link' }))

    expect(await screen.findByText('Too many attempts. Try again in a few minutes.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send a new link' })).toBeEnabled()
  })

  it('keeps the button disabled for a minute after a link is sent', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await checkEmailFor('ada@example.com', { 'POST /api/auth/resend-confirmation': RESENT })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const button = screen.getByRole('button', { name: 'Send a new link' })

    await user.click(button)
    await screen.findByText(CONFIRMATION_RESENT)
    expect(button).toBeDisabled()

    act(() => vi.advanceTimersByTime(59_000))
    expect(button).toBeDisabled()
    act(() => vi.advanceTimersByTime(1_000))
    expect(button).toBeEnabled()
  })

  it('asks for the address when opened directly', async () => {
    const { fetch } = renderApp('/check-email', { 'POST /api/auth/resend-confirmation': RESENT })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Email'), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Send a new link' }))

    expect(await screen.findByText(CONFIRMATION_RESENT)).toBeInTheDocument()
    expect(sentBody(fetch, 'POST /api/auth/resend-confirmation')).toEqual({ email: 'ada@example.com' })
  })
})

describe('Confirm your email', () => {
  it('sends nothing when the link is opened, then confirms with the password and shows the signed-in feed', async () => {
    const { fetch } = renderApp('/confirm-email?token=abc', {
      'POST /api/auth/confirm-email': envelope(200, 'Email confirmed', ADA),
      'GET /api/projects?matched=true': envelope(200, 'OK', []),
    })
    const user = userEvent.setup()

    const password = await screen.findByLabelText('Password')
    expect(calls(fetch, 'POST /api/auth/confirm-email')).toHaveLength(0)
    await user.type(password, 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Confirm email' }))

    expect(await screen.findByRole('heading', { name: FEED })).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(address()).toHaveTextContent(/^\/$/)
    expect(calls(fetch, 'POST /api/auth/confirm-email')).toHaveLength(1)
    expect(sentBody(fetch, 'POST /api/auth/confirm-email')).toEqual({ token: 'abc', password: 'hunter22!' })
  })

  it('says a used link is already confirmed and links to sign-in, with no new link offered', async () => {
    renderApp('/confirm-email?token=abc', { 'POST /api/auth/confirm-email': envelope(409, CONFIRM_LINK_USED) })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Confirm email' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(CONFIRM_LINK_USED)
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/signin')
    expect(screen.queryByRole('button', { name: 'Send a new link' })).not.toBeInTheDocument()
  })

  it('says an expired link expired and sends a new one for its token', async () => {
    const { fetch } = renderApp('/confirm-email?token=abc', {
      'POST /api/auth/confirm-email': envelope(410, CONFIRM_LINK_EXPIRED),
      'POST /api/auth/resend-confirmation': RESENT,
    })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Confirm email' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(CONFIRM_LINK_EXPIRED)
    await user.click(screen.getByRole('button', { name: 'Send a new link' }))
    expect(await screen.findByText(CONFIRMATION_RESENT)).toBeInTheDocument()
    expect(sentBody(fetch, 'POST /api/auth/resend-confirmation')).toEqual({ token: 'abc' })
  })

  it('keeps the form after a wrong password or dead link, and offers a new link by address', async () => {
    const { fetch } = renderApp('/confirm-email?token=abc', {
      'POST /api/auth/confirm-email': envelope(400, CONFIRM_LINK_INVALID),
      'POST /api/auth/resend-confirmation': RESENT,
    })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Password'), 'wrong-pass')
    await user.click(screen.getByRole('button', { name: 'Confirm email' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(CONFIRM_LINK_INVALID)
    expect(screen.getByLabelText('Password')).toHaveValue('')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Send a new link' }))
    await waitFor(() =>
      expect(sentBody(fetch, 'POST /api/auth/resend-confirmation')).toEqual({ email: 'ada@example.com' }),
    )
  })

  it('says a link without a token is incomplete and asks for the address', async () => {
    const { fetch } = renderApp('/confirm-email')

    expect(await screen.findByText(/This link is incomplete/)).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    expect(calls(fetch, 'POST /api/auth/confirm-email')).toHaveLength(0)
  })

  it('says the link was not used after a network failure, and trying again sends the same token', async () => {
    let attempts = 0
    const { fetch } = renderApp('/confirm-email?token=abc', {
      // The first attempt never reaches the server; the second does.
      'POST /api/auth/confirm-email': () =>
        ++attempts === 1 ? Promise.reject(new TypeError('Failed to fetch')) : envelope(200, 'Email confirmed', ADA),
      'GET /api/projects?matched=true': envelope(200, 'OK', []),
    })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Confirm email' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/wasn’t used/)

    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Confirm email' }))
    expect(await screen.findByRole('heading', { name: FEED })).toBeInTheDocument()
    const bodies = calls(fetch, 'POST /api/auth/confirm-email').map(([, init]) => JSON.parse(String(init?.body)))
    expect(bodies).toEqual([
      { token: 'abc', password: 'hunter22!' },
      { token: 'abc', password: 'hunter22!' },
    ])
  })
})
