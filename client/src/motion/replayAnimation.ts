// Plays a one-shot CSS animation again on an element that may already carry
// it, e.g. a stem's lane flaring each time its part comes in. The class is
// removed once the animation ends, so it never lingers. With reduced motion
// nothing animates, so nothing is added.
import { prefersReducedMotion } from './reducedMotion.ts'

/** Restarts the animation `className` gives `el`. */
export function replayAnimation(el: HTMLElement, className: string): void {
  if (prefersReducedMotion()) return
  el.classList.remove(className)
  // Reading layout makes the browser drop the old animation before the class returns.
  void el.offsetWidth
  el.classList.add(className)
  // Only this element's own animation ends it, not one bubbling up from a child.
  const onEnd = (event: AnimationEvent) => {
    if (event.target !== el) return
    el.classList.remove(className)
    el.removeEventListener('animationend', onEnd)
  }
  el.addEventListener('animationend', onEnd)
}
