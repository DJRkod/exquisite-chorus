import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { envelope } from './test/fakeApi.ts'
import { renderApp } from './test/renderApp.tsx'

it('renders the app name in the signed-in header', async () => {
  renderApp('/', {
    'GET /api/auth/me': envelope(200, 'OK', { id: 'u1', email: 'a@example.com', displayName: 'Ada' }),
  })
  expect(await screen.findByText('Exquisite Chorus')).toBeInTheDocument()
})

it('links the logo to the feed', async () => {
  const { router } = renderApp('/friends', {
    'GET /api/auth/me': envelope(200, 'OK', { id: 'u1', email: 'a@example.com', displayName: 'Ada' }),
    'GET /api/friends': envelope(200, 'OK', []),
    'GET /api/projects': envelope(200, 'OK', []),
  })
  const header = await screen.findByRole('banner')
  const logo = within(header).getByRole('link', { name: 'Exquisite Chorus' })
  expect(logo).toHaveAttribute('href', '/')
  await userEvent.setup().click(logo)
  expect(router.state.location.pathname).toBe('/')
  expect(await screen.findByRole('heading', { level: 1, name: 'Projects that need you' })).toBeInTheDocument()
})

it('renders the shell: a header landmark holding the main navigation', async () => {
  renderApp('/friends', {
    'GET /api/auth/me': envelope(200, 'OK', { id: 'u1', email: 'a@example.com', displayName: 'Ada' }),
    'GET /api/friends': envelope(200, 'OK', []),
  })
  const header = await screen.findByRole('banner')
  const nav = within(header).getByRole('navigation', { name: 'Main' })
  // The current page is marked for assistive technology, not by color alone.
  expect(within(nav).getByRole('link', { name: 'Friends' })).toHaveAttribute('aria-current', 'page')
  expect(within(nav).getByRole('link', { name: 'Start a project' })).not.toHaveAttribute('aria-current')
})

it('lists exactly Feed, Start a project, My projects and Friends in the header', async () => {
  renderApp('/my', {
    'GET /api/auth/me': envelope(200, 'OK', { id: 'u1', email: 'a@example.com', displayName: 'Ada' }),
  })
  const nav = await screen.findByRole('navigation', { name: 'Main' })
  expect(within(nav).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
    ['Feed', '/'],
    ['Start a project', '/projects/new'],
    ['My projects', '/my'],
    ['Friends', '/friends'],
  ])
  expect(within(nav).getByRole('link', { name: 'My projects' })).toHaveAttribute('aria-current', 'page')
})

it('starts the tab order with a skip link that moves focus to the page content', async () => {
  const user = userEvent.setup()
  renderApp('/friends', {
    'GET /api/auth/me': envelope(200, 'OK', { id: 'u1', email: 'a@example.com', displayName: 'Ada' }),
    'GET /api/friends': envelope(200, 'OK', []),
  })
  await screen.findByRole('banner')
  await user.tab()
  const skip = screen.getByRole('link', { name: 'Skip to content' })
  expect(skip).toHaveFocus()
  await user.keyboard('{Enter}')
  const main = screen.getByRole('main')
  expect(main).toHaveFocus()
  expect(main).toHaveAttribute('id', 'main-content')
  expect(skip).toHaveAttribute('href', '#main-content')
  // The next Tab lands in the page, not back in the header.
  await user.tab()
  expect(main).toContainElement(document.activeElement as HTMLElement)
})

it('goes back through browser history to the previous page', async () => {
  const { router } = renderApp('/', {
    'GET /api/auth/me': envelope(200, 'OK', { id: 'u1', email: 'a@example.com', displayName: 'Ada' }),
    'GET /api/projects?matched=true': envelope(200, 'OK', []),
  })
  const user = userEvent.setup()
  const nav = await screen.findByRole('navigation', { name: 'Main' })
  await user.click(within(nav).getByRole('link', { name: 'Start a project' }))
  expect(screen.getByTestId('address')).toHaveTextContent('/projects/new')

  await act(() => router.navigate(-1))

  expect(screen.getByTestId('address')).toHaveTextContent(/^\/$/)
  expect(await screen.findByRole('heading', { level: 1, name: 'Projects that need you' })).toBeInTheDocument()
})

it('sends the old /recordings address to the Feed', async () => {
  renderApp('/recordings', {
    'GET /api/auth/me': envelope(200, 'OK', { id: 'u1', email: 'a@example.com', displayName: 'Ada' }),
    'GET /api/projects?matched=true': envelope(200, 'OK', []),
  })
  expect(await screen.findByRole('heading', { level: 1, name: 'Projects that need you' })).toBeInTheDocument()
  const nav = screen.getByRole('navigation', { name: 'Main' })
  expect(within(nav).getByRole('link', { name: 'Feed' })).toHaveAttribute('aria-current', 'page')
})

it.each([
  ['signed in', '/friends'],
  ['on sign-in', '/signin'],
  ['on sign-up', '/signup'],
  ['on the demo project', '/demo/project'],
])('credits the icons %s', async (_where, route) => {
  renderApp(route, {
    ...(route === '/friends' && {
      'GET /api/auth/me': envelope(200, 'OK', { id: 'u1', email: 'a@example.com', displayName: 'Ada' }),
      'GET /api/friends': envelope(200, 'OK', []),
    }),
  })
  const footer = await screen.findByRole('contentinfo')
  expect(within(footer).getByText('Icon credits')).toBeInTheDocument()
})
