import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
// Self-hosted fonts, so visitors' browsers never contact a font CDN.
import '@fontsource-variable/bricolage-grotesque/opsz.css'
import '@fontsource-variable/instrument-sans/wght.css'
import '@fontsource/dm-mono/400.css'
import '@fontsource/dm-mono/500.css'
// The shared look loads before any page stylesheet, so pages can build on it.
import './index.css'
import './motion/motion.css'
import App from './App.tsx'
import { preloadIcons } from './components/preloadIcons.ts'
import { withViewTransitions } from './motion/viewTransitions.ts'

// A data router, so a page can ask before the user leaves it (useBlocker),
// and pages transition into each other.
const router = withViewTransitions(createBrowserRouter([{ path: '*', element: <App /> }]))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)

// Fetch the instrument icons once the page is idle, so the skill picker and
// need chips draw them with their text instead of a moment later.
const whenIdle = globalThis.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 200))
whenIdle(() => preloadIcons())
