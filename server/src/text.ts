// Schema checks for typed text, counted the way the routes count it
// (@exquisite-chorus/shared/text): an emoji is one character, and required
// text needs something visible. Mongoose's own minlength/maxlength count
// UTF-16 units, which would refuse text the routes accept.
import { charCount, hasVisibleText } from '@exquisite-chorus/shared/text'

/** A validator for text of at most `max` characters; `required` text must show something. */
export function textLimit(max: number, { required = false } = {}) {
  return {
    validator: (value: unknown) =>
      typeof value !== 'string' || ((!required || hasVisibleText(value)) && charCount(value) <= max),
    message: required ? `Must be 1 to ${max} characters` : `Must be at most ${max} characters`,
  }
}
