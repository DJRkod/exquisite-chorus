// Plays a one-shot CSS animation again on an element that may already carry
// it, e.g. a stem's lane flaring each time its part comes in. The class is
// removed once the animation ends, so it never lingers.

/** Restarts the animation `className` gives `el`. */
export function replayAnimation(el: HTMLElement, className: string): void {
  el.classList.remove(className)
  // Reading layout makes the browser drop the old animation before the class returns.
  void el.offsetWidth
  el.classList.add(className)
  el.addEventListener('animationend', () => el.classList.remove(className), { once: true })
}
