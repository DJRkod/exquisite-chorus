import { createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withViewTransitions } from './viewTransitions.ts'

function setup(path = '/projects/p1') {
  const router = createMemoryRouter([{ path: '*', element: null }], { initialEntries: [path] })
  const navigate = vi.spyOn(router, 'navigate')
  withViewTransitions(router)
  /** Whether the last navigation asked for a page transition. */
  const transitioned = () => (navigate.mock.lastCall?.[1] as { viewTransition?: boolean } | undefined)?.viewTransition
  return { router, transitioned }
}

function reduceMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce') }))
}

// jsdom has no page transitions; these tests stand in a browser that does.
beforeEach(() => {
  Object.assign(document, { startViewTransition: () => {} })
})

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, 'startViewTransition')
})

describe('withViewTransitions', () => {
  it('turns on the page transition for a move to another page', async () => {
    const { router, transitioned } = setup('/')
    await router.navigate('/projects/p1')
    expect(transitioned()).toBe(true)
    await router.navigate({ pathname: '/my' })
    expect(transitioned()).toBe(true)
    expect(router.state.location.pathname).toBe('/my')
  })

  it('leaves it off when only the search changes, such as opening another version', async () => {
    const { router, transitioned } = setup('/projects/p1?v=2')
    await router.navigate('?v=4')
    expect(transitioned()).toBe(false)
    await router.navigate('/projects/p1?v=5')
    expect(transitioned()).toBe(false)
    expect(router.state.location.search).toBe('?v=5')
  })

  it('keeps a caller’s own choice', async () => {
    const { router, transitioned } = setup('/')
    await router.navigate('/my', { viewTransition: false })
    expect(transitioned()).toBe(false)
  })

  it('leaves it off when the system asks for reduced motion', async () => {
    reduceMotion(true)
    const { router, transitioned } = setup('/')
    await router.navigate('/projects/p1')
    expect(transitioned()).toBe(false)
  })

  it('leaves it off in a browser without page transitions, which then switches pages at once', async () => {
    Reflect.deleteProperty(document, 'startViewTransition')
    const { router, transitioned } = setup('/')
    await router.navigate('/projects/p1')
    expect(transitioned()).toBe(false)
    expect(router.state.location.pathname).toBe('/projects/p1')
  })
})
