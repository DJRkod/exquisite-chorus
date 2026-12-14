// A CSS media query's answer, followed as it changes while the page is open
// (the system theme, reduced motion, the window's width).
import { useEffect, useState } from 'react'

/** Whether `query` matches; `fallback` where the browser cannot tell. */
export function useMediaQuery(query: string, fallback: boolean): boolean {
  const [matches, setMatches] = useState(() => globalThis.matchMedia?.(query).matches ?? fallback)
  useEffect(() => {
    const mq = globalThis.matchMedia?.(query)
    if (!mq) return
    const onChange = () => setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}
