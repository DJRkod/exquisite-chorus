import { screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { envelope } from './test/fakeApi.ts'
import { renderApp } from './test/renderApp.tsx'

it('renders the app name in the signed-in header', async () => {
  renderApp('/', {
    'GET /api/auth/me': envelope(200, 'OK', { id: 'u1', email: 'a@example.com', displayName: 'Ada' }),
  })
  expect(await screen.findByText('Exquisite Chorus')).toBeInTheDocument()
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
