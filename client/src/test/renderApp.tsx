import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom'
import App from '../App.tsx'
import { fakeApi, type Routes } from './fakeApi.ts'

function Address() {
  const location = useLocation()
  return <p data-testid="address">{location.pathname + location.search}</p>
}

/**
 * The whole app at a route, backed by a fake API (see fakeApi). It runs under
 * a data router, like main.tsx, and returns it so a test can go Back and
 * Forward (`router.navigate(-1)`).
 */
export function renderApp(route: string, routes: Routes = {}) {
  const api = fakeApi(routes)
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <>
            <App />
            <Address />
          </>
        ),
      },
    ],
    { initialEntries: [route] },
  )
  const view = render(<RouterProvider router={router} />)
  return { ...view, ...api, router }
}
