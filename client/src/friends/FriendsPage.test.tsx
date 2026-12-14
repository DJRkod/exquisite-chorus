import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { envelope, type Reply, type Routes } from '../test/fakeApi.ts'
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

it('shows a friend’s described skill in plain text', async () => {
  page({ 'GET /api/friends': envelope(200, 'OK', [{ ...bob, skills: ['Other Guitar', 'Drums'], skillNotes: { 'Other Guitar': ['7 string', '8 string'] } }]) })
  expect(await screen.findByText('Other guitar (7 string), Other guitar (8 string), Drums')).toBeInTheDocument()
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

const cy = { id: 'u3', displayName: 'Cy', skills: [] }

describe('keyboard focus', () => {
  it('keeps focus on the search input after a search', async () => {
    page()
    const user = userEvent.setup()
    const input = await screen.findByLabelText('Search by display name')
    await user.type(input, 'Bob{Enter}')
    await screen.findByRole('button', { name: 'Add Bob' })
    expect(input).toHaveFocus()
  })

  it('keeps focus on the search input when a search fails', async () => {
    page({ 'GET /api/users?search=Bob': envelope(500, 'Search failed') })
    const user = userEvent.setup()
    const input = await screen.findByLabelText('Search by display name')
    await user.type(input, 'Bob')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Search failed')
    expect(input).toHaveFocus()
  })

  it("keeps focus on the result's action after adding", async () => {
    page()
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search by display name'), 'Bob{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Add Bob' }))
    const added = await screen.findByRole('button', { name: 'Added Bob' })
    expect(added).toHaveTextContent('Added')
    expect(added).toHaveFocus()
  })

  it("moves focus to the next friend's Remove button after a remove", async () => {
    page({ 'GET /api/friends': envelope(200, 'OK', [bob, cy]) })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Remove Bob' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove Bob' })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Remove Cy' })).toHaveFocus()
  })

  it('moves focus to the friends heading after removing the last friend', async () => {
    page({ 'GET /api/friends': envelope(200, 'OK', [bob]) })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Remove Bob' }))
    await screen.findByText(/No friends yet/)
    expect(screen.getByRole('heading', { name: 'Your friends' })).toHaveFocus()
  })

  it('sends one request when Add is pressed twice while the first is pending', async () => {
    let finish: (reply: Reply) => void = () => {}
    const { fetch } = page({
      'POST /api/friends/u2': () => new Promise<Reply>((resolve) => { finish = resolve }),
    })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search by display name'), 'Bob{Enter}')
    const add = await screen.findByRole('button', { name: 'Add Bob' })
    await user.click(add)
    await user.click(add)
    expect(add).toHaveFocus()
    finish(envelope(200, 'Friend saved', bob))
    await screen.findByRole('button', { name: 'Added Bob' })
    const posts = fetch.mock.calls.filter(([, init]) => init?.method === 'POST')
    expect(posts).toHaveLength(1)
  })
})

describe('search results', () => {
  const players = Array.from({ length: 25 }, (_, i) => ({ id: `p${i}`, displayName: `Player ${i}`, skills: [] }))

  it('says there may be more when a search fills the result limit', async () => {
    page({ 'GET /api/users?search=Player': envelope(200, 'OK', players) })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search by display name'), 'Player{Enter}')
    expect(await screen.findByText('Showing 25 results. There may be more, so try a longer name.'))
      .toHaveAttribute('role', 'status')
  })

  it('shows no hint when a search returns fewer results than the limit', async () => {
    page({ 'GET /api/users?search=Player': envelope(200, 'OK', players.slice(0, 3)) })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search by display name'), 'Player{Enter}')
    await screen.findByText('Player 2')
    expect(screen.queryByText(/There may be more/)).not.toBeInTheDocument()
  })

  it('does not guess who is a friend until the friends list loads', async () => {
    const { routes } = page({ 'GET /api/friends': envelope(500, 'Could not load friends') })
    const user = userEvent.setup()
    await screen.findByRole('button', { name: 'Try again' })
    await user.type(screen.getByLabelText('Search by display name'), 'Bob{Enter}')
    const results = screen.getByRole('region', { name: 'Find musicians' })
    expect(await within(results).findByText('Load your friends first')).toBeInTheDocument()
    expect(within(results).queryByRole('button', { name: /Add/ })).not.toBeInTheDocument()
    routes['GET /api/friends'] = envelope(200, 'OK', [bob])
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await within(results).findByRole('button', { name: 'Added Bob' })).toBeInTheDocument()
  })
})

describe('expired session', () => {
  const expired = envelope(401, 'Not signed in')
  /** Answers 401 the first time, then the given reply. */
  function expiresOnce(reply: Reply) {
    let calls = 0
    return () => (calls++ === 0 ? expired : reply)
  }

  async function signInAgain(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('Password'), 'secret-pass')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
  }

  it('offers sign-in and retries the add', async () => {
    const { fetch } = page({
      'POST /api/friends/u2': expiresOnce(envelope(200, 'Friend saved', bob)),
      'POST /api/auth/login': envelope(200, 'Signed in', ada),
    })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search by display name'), 'Bob{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Add Bob' }))
    expect(await screen.findByText('Your session expired. Sign in again to continue.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveFocus()
    await signInAgain(user)
    const saved = screen.getByRole('region', { name: 'Your friends' })
    expect(await within(saved).findByText('Bob')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Added Bob' })).toHaveFocus()
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST' && init.body === undefined)).toHaveLength(2)
  })

  it('offers sign-in and reruns the same search', async () => {
    page({
      'GET /api/users?search=Bob': expiresOnce(envelope(200, 'OK', [bob])),
      'POST /api/auth/login': envelope(200, 'Signed in', ada),
    })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search by display name'), 'Bob{Enter}')
    expect(await screen.findByText('Your session expired. Sign in again to continue.')).toBeInTheDocument()
    await signInAgain(user)
    expect(await screen.findByRole('button', { name: 'Add Bob' })).toBeInTheDocument()
    expect(screen.getByLabelText('Search by display name')).toHaveFocus()
  })

  it('shows other failures without the sign-in form', async () => {
    page({ 'POST /api/friends/u2': envelope(500, 'Could not save friend') })
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Search by display name'), 'Bob{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Add Bob' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save friend')
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
  })
})

it('clears the added message when a new search starts', async () => {
  page({ 'GET /api/users?search=Cy': envelope(200, 'OK', [cy]) })
  const user = userEvent.setup()
  const input = await screen.findByLabelText('Search by display name')
  await user.type(input, 'Bob{Enter}')
  await user.click(await screen.findByRole('button', { name: 'Add Bob' }))
  expect(await screen.findByText('Added Bob')).toBeInTheDocument()
  await user.clear(input)
  await user.type(input, 'Cy{Enter}')
  await screen.findByRole('button', { name: 'Add Cy' })
  expect(screen.queryByText('Added Bob')).not.toBeInTheDocument()
})
