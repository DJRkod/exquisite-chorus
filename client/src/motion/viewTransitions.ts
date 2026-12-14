// Page transitions: moving to another page fades the old one out and the new
// one in (motion.css). React Router does this for a navigation that asks for
// `viewTransition`; rather than ask on every link and navigate call, the
// router asks for it on any move to another page. Opening another version of
// the same project (only `?v=` changes) stays instant, as does every move
// when the system asks for reduced motion or the browser has no page
// transitions. Back and Forward replay a transition the router already made
// between the same two pages.
import type { createBrowserRouter, To } from 'react-router-dom'
import { prefersReducedMotion } from './reducedMotion.ts'

type DataRouter = ReturnType<typeof createBrowserRouter>

/** The path `to` moves to, or null when it changes only the search or hash. */
function targetPath(to: To): string | null {
  const path = typeof to === 'string' ? to.split(/[?#]/, 1)[0] : (to.pathname ?? '')
  return path === '' ? null : path
}

function changesPage(from: string, to: To): boolean {
  const path = targetPath(to)
  if (path === null) return false
  // A relative path is resolved by the router; take it as another page.
  return !path.startsWith('/') || path !== from
}

const canTransition = () => typeof document !== 'undefined' && typeof document.startViewTransition === 'function'

/** Makes the router transition between pages; returns the same router. */
export function withViewTransitions<R extends DataRouter>(router: R): R {
  const navigate = router.navigate
  router.navigate = ((to: To | number | null, opts?: Parameters<DataRouter['navigate']>[1]) => {
    if (typeof to === 'number') return Reflect.apply(navigate, router, [to]) as Promise<void>
    const viewTransition =
      opts?.viewTransition ??
      (to !== null && canTransition() && !prefersReducedMotion() && changesPage(router.state.location.pathname, to))
    return navigate.call(router, to, { ...opts, viewTransition })
  }) as R['navigate']
  return router
}
