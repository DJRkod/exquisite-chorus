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
import App from './App.tsx'

// A data router, so a page can ask before the user leaves it (useBlocker).
// App keeps its own route tree under one catch-all route.
const router = createBrowserRouter([{ path: '*', element: <App /> }])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
