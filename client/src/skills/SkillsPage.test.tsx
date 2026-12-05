import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { envelope, sentBody, type Routes } from '../test/fakeApi.ts'
import { renderApp } from '../test/renderApp.tsx'

const ADA = { id: 'u1', email: 'ada@example.com', displayName: 'Ada Lovelace', skills: ['Vocals', 'Bass'] }
const MATCHED = 'GET /api/projects?matched=true'

function page(routes: Routes = {}, at = '/skills') {
  return renderApp(at, {
    'GET /api/auth/me': envelope(200, 'OK', ADA),
    [MATCHED]: envelope(200, 'OK', []),
    ...routes,
  })
}

const calls = (fetch: ReturnType<typeof renderApp>['fetch'], key: string) =>
  fetch.mock.calls.filter(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}` === key).length

describe('Edit skills', () => {
  it('opens from the name in the header', async () => {
    page({}, '/')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('link', { name: /Ada Lovelace/ }))

    expect(await screen.findByRole('heading', { level: 1, name: 'What do you play?' })).toBeInTheDocument()
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/skills$/)
    expect(screen.getByRole('link', { name: /Ada Lovelace/ })).toHaveAttribute('aria-current', 'page')
  })

  it('preselects the current skills and needs at least one', async () => {
    page()
    const user = userEvent.setup()

    expect(await screen.findByRole('checkbox', { name: 'Vocals' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Bass' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Drums' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Save skills' })).toBeEnabled()

    await user.click(screen.getByRole('checkbox', { name: 'Vocals' }))
    await user.click(screen.getByRole('checkbox', { name: 'Bass' }))

    expect(screen.getByRole('button', { name: 'Save skills' })).toBeDisabled()
    expect(screen.getByText('Pick at least one')).toBeInTheDocument()
  })

  it('saves, announces it, keeps focus on Save, and the Feed then matches the new skills', async () => {
    const updated = { ...ADA, skills: ['Vocals', 'Bass', 'Drums'] }
    const { fetch } = page({ 'PATCH /api/auth/me': envelope(200, 'Skills updated', updated) })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('checkbox', { name: 'Drums' }))
    const save = screen.getByRole('button', { name: 'Save skills' })
    await user.click(save)

    expect(await screen.findByRole('status')).toHaveTextContent('Skills saved.')
    expect(save).toHaveFocus()
    expect(sentBody(fetch, 'PATCH /api/auth/me')).toEqual({ skills: ['Vocals', 'Bass', 'Drums'] })
    const header = screen.getByRole('banner')
    expect(within(header).getByText('Ada Lovelace')).toBeInTheDocument()

    expect(calls(fetch, MATCHED)).toBe(0)
    await user.click(within(header).getByRole('link', { name: 'Feed' }))
    expect(await screen.findByText(/Matched to what you play:/)).toHaveTextContent('Vocals, Bass, Drums')
    expect(calls(fetch, MATCHED)).toBe(1)
  })

  it('shows the server message when saving fails', async () => {
    page({ 'PATCH /api/auth/me': envelope(400, 'Unknown skill') })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Save skills' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Unknown skill')
    expect(screen.getByRole('status')).toHaveTextContent('')
  })

  it('signs back in and saves when the session expired', async () => {
    const { routes, fetch } = page({
      'PATCH /api/auth/me': envelope(401, 'Not signed in'),
      'POST /api/auth/login': envelope(200, 'Signed in', ADA),
    })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('checkbox', { name: 'Drums' }))
    await user.click(screen.getByRole('button', { name: 'Save skills' }))
    expect(await screen.findByText('Your session expired. Sign in again to continue.')).toBeInTheDocument()

    routes['PATCH /api/auth/me'] = envelope(200, 'Skills updated', { ...ADA, skills: ['Vocals', 'Bass', 'Drums'] })
    await user.type(screen.getByLabelText('Password'), 'hunter22!')
    await user.click(screen.getByRole('button', { name: 'Sign in and save' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Skills saved.')
    expect(calls(fetch, 'PATCH /api/auth/me')).toBe(2)
    expect(screen.getByRole('checkbox', { name: 'Drums' })).toBeChecked()
  })
})
