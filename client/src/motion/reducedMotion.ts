// The system's reduced-motion setting. Every animation the app starts from
// script checks it; the stylesheets put their motion behind the same query.
import { useEffect, useState } from 'react'

const REDUCE = '(prefers-reduced-motion: reduce)'

/** Whether the system asks for reduced motion right now. */
export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.(REDUCE).matches ?? false
}

/** The reduced-motion setting, following changes while the page is open. */
export function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(prefersReducedMotion)
  useEffect(() => {
    const mq = globalThis.matchMedia?.(REDUCE)
    if (!mq) return
    const onChange = () => setReduce(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduce
}
