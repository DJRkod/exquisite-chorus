---
title: A playTrack player flips back to idle when Safari's silent unlock clip ends
date: 2026-11-25
category: ui-bugs
module: client playback (client/src/recordings/playback.ts and every page that uses playTrack)
problem_type: ui_bug
component: frontend
symptoms:
  - "On the first Play click, the button returns to Play while the recording is still loading"
  - "A second click starts another playTrack that races the first on the same audio element"
root_cause: async_timing
resolution_type: code_fix
severity: medium
tags: [audio, playback, safari, playtrack, unlock-clip, onended]
---

# A playTrack player flips back to idle when Safari's silent unlock clip ends

## Problem

`playTrack` (`client/src/recordings/playback.ts`) plays a one-sample silent WAV on the `<audio>` element synchronously inside the click, so that Safari will allow the real `play()` after the playback URL is fetched. That clip ends almost at once and fires the element's `ended` event. A page whose `onEnded` handler resets its "playing" state takes that event as the end of the recording. The Play button flips back to idle mid-load, and a second click starts a second, racing `playTrack` on the same element.

## Symptoms

- First Play after the page loads: the button shows Loading, then snaps back to Play before the recording starts.
- Clicking again starts a second attempt, so two loads race on one `<audio>`.
- It does not show up in jsdom tests unless the test dispatches `ended` while the URL request is still pending.

## What Didn't Work

- Copying only `playTrack` into a new page (the project page in PR #15) without the `onEnded` guard that `RecordingsPage` already had. The guard lives in the consumer, not in `playTrack`, so nothing forces a new player to include it. Two independent reviewers caught it in code review.

## Solution

Every `<audio>` that `playTrack` drives must ignore `ended` while the element is still on its unlock clip, using the exported `isUnlockClip`:

```tsx
<audio
  ref={audioRef}
  onEnded={(event) => {
    // The Safari unlock's silent clip ends too; that is not the recording.
    if (!isUnlockClip(event.currentTarget)) setPlayState('idle')
  }}
/>
```

Also abort the previous attempt's `AbortController` before starting a new `playTrack`, so a stray second click can never leave two attempts alive.

References: `RecordingsPage.tsx` (the `onEnded` with `isUnlockClip`) and, pending merge of PR #15, `client/src/projects/ProjectPage.tsx`.

## Why This Works

`playback.ts` records the unlock clip's `src` per element. `isUnlockClip(audio)` is true exactly while the element still points at that silent clip, so its `ended` event is filtered out and the real recording's `ended` still resets the player.

## Prevention

- Test any new player the way `ProjectPage.test.tsx` does in PR #15. Make the playback-URL route a promise that never settles yet, click Play, dispatch `ended` on the `<audio>` (its `src` is a `blob:` URL at that moment), and assert the button still shows its loading state. That test fails without the guard.
- Longer term, the lasting fix is to have one owner for this. A shared player hook or component around `playTrack` would carry the guard and the abort-before-replay rule, so pages could not omit them. That is product-code consolidation for whoever owns playback, not something this note does.
