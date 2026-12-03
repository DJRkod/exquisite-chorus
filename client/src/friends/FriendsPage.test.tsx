import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { envelope, type Routes } from '../test/fakeApi.ts'
import { renderApp } from '../test/renderApp.tsx'

const ada = { id: 'u1', email: 'ada@example.com', displayName: 'Ada', skills: ['Guitar'] }
const bob = { id: 'u2', displayName: 'Bob', skills: ['Drums'] }

function page(routes: Routes = {}) {
  return renderApp('/friends', {
    'GET /api/auth/me': envelope(200, 'OK', ada),
    'GET /api/friends': envelope(200, 'OK', []),
    'GET /api/users?search=Bob': envelope(200, 'OK', [bob]),
    'POST /api/friends/u2': envelope(200, 'Friend saved', bob),
    'DELETE /api/friends/u2': { status: 204 },
    ...routes,
  })
}

it('lets a signed-in musician search, add, and remove a friend', async () => {
  page()
  const user = userEvent.setup()
  expect(await screen.findByText(/No friends yet/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Friends' })).toHaveAttribute('aria-current', 'page')
  await user.type(screen.getByLabelText('Search by display name'), 'Bob')
  await user.click(screen.getByRole('button', { name: 'Search' }))
  await user.click(await screen.findByRole('button', { name: 'Add Bob' }))
  const saved = screen.getByRole('region', { name: 'Your friends' })
  expect(await within(saved).findByText('Bob')).toBeInTheDocument()
  expect(within(saved).getByText('Drums')).toBeInTheDocument()
  expect(screen.getByText('Added')).toBeInTheDocument()
  await user.click(within(saved).getByRole('button', { name: 'Remove Bob' }))
  expect(await screen.findByText(/No friends yet/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add Bob' })).toBeEnabled()
})

it('keeps the existing list when removing a friend fails', async () => {
  page({
    'GET /api/friends': envelope(200, 'OK', [bob]),
    'DELETE /api/friends/u2': envelope(500, 'Could not remove friend'),
  })
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Remove Bob' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not remove friend')
  expect(screen.getByRole('button', { name: 'Remove Bob' })).toBeEnabled()
})

it('offers a retry when loading friends fails', async () => {
  const { routes } = page({ 'GET /api/friends': envelope(500, 'Could not load friends') })
  const user = userEvent.setup()
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load friends')
  routes['GET /api/friends'] = envelope(200, 'OK', [bob])
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('button', { name: 'Remove Bob' })).toBeEnabled()
})

it('redirects signed-out visitors to sign in', async () => {
  renderApp('/friends')
  expect(await screen.findByTestId('address')).toBeInTheDocument()
  // Navigation happens after the initial health and session requests.
  await screen.findByRole('button', { name: /sign in/i })
  expect(screen.getByTestId('address')).toHaveTextContent('/signin')
})
