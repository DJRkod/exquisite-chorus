export const MAIN_ID = 'main-content'

/**
 * Moves focus to the page's <main>. Each page renders its own <main>, so this
 * gives it the id and tabIndex it needs.
 */
export function focusMain() {
  const main = document.querySelector('main')
  if (!main) return
  main.id = MAIN_ID
  main.tabIndex = -1
  main.focus()
}
