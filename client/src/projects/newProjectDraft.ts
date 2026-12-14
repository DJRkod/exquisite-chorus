// What someone has typed into "Start a project", kept for the browser tab so a
// refresh does not lose it. sessionStorage lives exactly as long as the tab.
// The audio file is not kept: a File cannot be stored, and a re-picked file
// needs a fresh upload anyway.

// Bump the version whenever the saved shape changes, so an old draft is
// dropped instead of half-restored.
const VERSION = 2

// The user's id is part of the key, so a draft never shows to someone else
// who signs in on the same tab.
const keyFor = (userId: string) => `exquisite-chorus:new-project-draft:v${VERSION}:${userId}`

type Shape = Record<string, unknown>

const isRecord = (value: unknown): value is Shape =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isStringList = (value: unknown) => Array.isArray(value) && value.every((item) => typeof item === 'string')

/**
 * The value, cut down to the template's fields, when every field has the
 * template's kind: string lists for lists, maps of strings or string lists
 * for maps, and the same type otherwise. Anything else gives null.
 */
function matching<T extends object>(template: T, value: unknown): T | null {
  if (!isRecord(value)) return null
  const fits = Object.entries(template).every(([key, expected]) => {
    const found = value[key]
    if (Array.isArray(expected)) return isStringList(found)
    if (isRecord(expected)) return isRecord(found) && Object.values(found).every((item) => typeof item === 'string' || isStringList(item))
    return typeof found === typeof expected
  })
  if (!fits) return null
  return Object.fromEntries(Object.keys(template).map((key) => [key, value[key]])) as T
}

/** The saved draft for this user, or null when there is none or it can't be read. */
export function readDraft<T extends object>(userId: string, template: T): T | null {
  try {
    const saved = window.sessionStorage.getItem(keyFor(userId))
    return saved === null ? null : matching(template, JSON.parse(saved))
  } catch {
    return null
  }
}

export function saveDraft(userId: string, draft: object): void {
  try {
    window.sessionStorage.setItem(keyFor(userId), JSON.stringify(draft))
  } catch {
    // Storage full or blocked: the page still works, it just won't survive a refresh.
  }
}

export function clearDraft(userId: string): void {
  try {
    window.sessionStorage.removeItem(keyFor(userId))
  } catch {
    // Storage blocked: nothing was saved.
  }
}
