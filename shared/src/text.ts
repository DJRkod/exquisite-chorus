// How typed text is measured, shared by the client forms and the server
// checks so both agree on what a "character" is and when text is empty.
//
// - A character is what a person sees as one: an emoji, a flag or a letter
//   with accents counts once, however many UTF-16 units it takes.
// - Text with nothing visible (only spaces, zero-width or other format
//   characters) counts as empty.
//
// Like vocabulary.ts this file is a LEAF with only erasable syntax, so the
// compiled server can load it straight from source (see that file's header).

// Anything that is not whitespace, a control or format character (U+200B,
// U+200D, U+2060, U+FEFF...), a separator, or a code point fonts draw as
// nothing (Hangul fillers, variation selectors).
const VISIBLE = /[^\s\p{Cc}\p{Cf}\p{Z}\p{Default_Ignorable_Code_Point}]/u

const segmenter =
  typeof Intl === 'object' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null

/** The characters a person sees; code points where the runtime has no segmenter. */
function characters(text: string): string[] {
  return segmenter ? Array.from(segmenter.segment(text), (part) => part.segment) : Array.from(text)
}

/** Whether the text shows anything at all. */
export function hasVisibleText(text: string): boolean {
  return VISIBLE.test(text)
}

/** The text trimmed, or '' when nothing in it is visible. */
export function visibleText(text: string): string {
  const trimmed = text.trim()
  return hasVisibleText(trimmed) ? trimmed : ''
}

/** How many characters a person counts: an emoji is one. */
export function charCount(text: string): number {
  return characters(text).length
}

/** The first `max` characters, never splitting one. */
export function clipText(text: string, max: number): string {
  // A string never has more characters than UTF-16 units, so short text needs no segmenting.
  if (text.length <= max) return text
  const parts = characters(text)
  return parts.length <= max ? text : parts.slice(0, max).join('')
}
