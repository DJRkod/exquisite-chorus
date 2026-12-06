// How typed text is measured. The helper lives in the shared package, which has
// no test runner of its own, so it is tested here.
import { charCount, clipText, fitsChars, hasVisibleText, limitText, visibleText } from '@exquisite-chorus/shared/text'
import { describe, expect, it } from 'vitest'

const FAMILY = '👨‍👩‍👧‍👦' // four people joined by zero-width joiners: 11 UTF-16 units
const FLAG = '🇺🇸'

describe('charCount', () => {
  it.each([
    ['', 0],
    ['abc', 3],
    ['🎸', 1],
    [FAMILY, 1],
    [FLAG, 1],
    ['é', 1], // e + combining acute accent
    [`${FLAG}${FAMILY}x`, 3],
  ])('counts %j as %i', (text, count) => {
    expect(charCount(text)).toBe(count)
  })
})

describe('hasVisibleText and visibleText', () => {
  it.each([
    ['', false],
    ['   ', false],
    ['​', false],
    ['‌‍⁠﻿', false],
    ['  　', false], // no-break, em and ideographic spaces
    ['ㅤ', false], // Hangul filler
    ['\t\n', false],
    ['a', true],
    ['​x​', true],
    ['🎸', true],
  ])('%j visible: %s', (text, visible) => {
    expect(hasVisibleText(text)).toBe(visible)
    expect(visibleText(text)).toBe(visible ? text.trim() : '')
  })

  it('trims the whitespace around visible text', () => {
    expect(visibleText('  Night drive  ')).toBe('Night drive')
  })
})

describe('clipText', () => {
  it('keeps text within the limit unchanged', () => {
    expect(clipText('abc', 3)).toBe('abc')
  })

  it('cuts to whole characters, never inside an emoji', () => {
    expect(clipText(`ab${FAMILY}${FLAG}`, 3)).toBe(`ab${FAMILY}`)
  })
})

describe('fitsChars', () => {
  it('fits emoji by character count', () => {
    expect(fitsChars(FAMILY.repeat(40), 40)).toBe(true)
    expect(fitsChars(FAMILY.repeat(41), 40)).toBe(false)
  })

  it('refuses one character padded out with thousands of combining marks', () => {
    const zalgo = `a${'\u0301'.repeat(3000)}`
    expect(charCount(zalgo)).toBe(1)
    expect(fitsChars(zalgo, 140)).toBe(false)
  })
})

describe('limitText', () => {
  it('keeps an edit that fits', () => {
    expect(limitText('abcd', 'abc', 4)).toBe('abcd')
  })

  it('refuses typing into a full field instead of dropping its end', () => {
    expect(limitText('abXc', 'abc', 3)).toBe('abc')
  })

  it('clips a paste into a field with room left', () => {
    expect(limitText(`a${FAMILY}${FAMILY}`, 'a', 2)).toBe(`a${FAMILY}`)
  })
})
