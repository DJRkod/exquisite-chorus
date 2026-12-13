---
title: Persistent Player - Plan
type: feat
date: 2026-12-13
topic: persistent-player
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Persistent Player - Plan

## Goal Capsule

- **Objective:** Listening keeps going while people browse: whatever is playing carries on across pages until they pause or close it.
- **Means:** One player bar, docked at the bottom of every page, owns all audio playback in the app. Pages hand it what to play, including a stems version through the mixer (KTD1, KTD3, KTD6).
- **Product authority:** raburt3 (issue #96). Track C of Stage 2 in `docs/plans/2026-12-13-0813-feat-showcase-staging-plan.md` (R5). The waveform track (#97, `docs/plans/2026-12-13-0929-feat-waveform-plan.md`) runs in parallel; email confirmation (#89) is unrelated.
- **Authority order:** the Product Contract's R-IDs win on behaviour; KTDs win on mechanism; units follow both. `CLAUDE.md` governs repo conduct.
- **Execution profile:** one pull request from a feature branch, built test-first in a scratch worktree by `ce-work`. Client-only: no server, shared-package or database change.
- **Stop conditions:** stop and ask raburt3 before editing `client/src/index.css`, `client/src/recordings/upload.ts`, anything under `server/`, or the auth pages (other tracks own them this stage), and before changing any Product Contract behaviour.
- **Who ships:** `ce-work` builds and opens the PR; it merges only when raburt3 asks.
- **Open blockers:** none.

---

## Product Contract

### Summary

A full-width bar docked at the bottom of every page plays whatever the listener last started, and keeps playing as they move around the app. Every page that plays audio — project versions (finished mix or stems), the recordings on My projects, and previews on the Contribute page — hands its playback to the bar. The bar shows what is playing, with a link back, play and pause, the position, a seek line, and close. On a project page the mixer still adjusts the bar's stems live. Stage 3 swaps the bar's plain seek line for the night-glow waveform.

### Problem Frame

Playback stops whenever someone leaves a page. Versions are long enough that browsing while listening is natural, and losing the music on every click is a real annoyance, especially while showing the site at the showcase.

### Key Decisions

- **Everything that plays goes through the bar,** including Contribute previews and the My projects recordings, not only posted versions. Governs R1, R2. (session-settled: user-directed — chosen over posted versions only, and over versions plus My projects.)
- **Docked full-width bar with a waveform slot.** One row on desktop, two rows on phones. Governs R5, R6. (session-settled: user-directed — chosen from mockups over a slim one-line bar and a floating corner card.)
- **The bar owns playback wiring in this stage, and the waveform joins in Stage 3.** Governs R12. (session-settled: user-approved — the staging plan's seam.)

### Requirements

**What plays**

- R1. Starting playback anywhere in the app plays it in the bar; only one thing plays at a time, and starting something new replaces what was playing.
- R2. The bar plays everything the app plays today: a version's finished mix, a stems version mixed from its stems, recordings on My projects, and the Contribute page's preview of a version being prepared.
- R3. Playback continues across navigation within the app. A full page reload or signing out stops it.
- R4. While the page that started a stems version is open, its mixer's volume and mute controls change what the bar plays immediately. After leaving the page, the bar keeps the last levels.

**The bar**

- R5. The bar shows the project title linking back to where playback started, which version or recording it is, play/pause, the current position and length, a seek line to jump anywhere, and a close button that stops playback and hides the bar.
- R6. On phones the bar uses two rows (controls, then the seek line). It never covers page content: while it is showing, pages leave room for it at the bottom.
- R7. The bar is hidden until something plays, and hidden again after close.
- R8. A page's own play controls stay in sync with the bar: a version playing in the bar shows as playing on its page, and pausing in either place pauses both.

**Accessibility and conflicts**

- R9. The bar is a labelled region, every control is reachable and named for keyboard and screen readers, and the seek line is a slider that announces "0:44 of 1:51".
- R10. Starting a recording with the microphone pauses the bar, so the playback isn't captured.
- R11. If something in the bar fails to load, the bar says so in plain words and offers to try again, as pages do today.

**Scope seam**

- R12. The bar's seek line is plain in this track; the waveform replaces it in the Stage 3 integration pull request.

### Key Flows

- F1. Browse while listening
  - **Trigger:** A listener presses play on Dm87 v4 on its project page.
  - **Steps:** The bar appears and plays the stems; the listener adjusts the bass in the mixer and hears it change; they open the feed and then another project.
  - **Outcome:** Dm87 keeps playing with the bass level they set, and the bar's title takes them back to Dm87.
  - **Covered by:** R1, R3, R4, R5

### Acceptance Examples

- AE1. **Covers R1, R3.** Given v4 is playing, when the listener goes to My projects and presses play on a recording, then v4 stops and the recording plays in the bar.
- AE2. **Covers R8.** Given v4 is playing in the bar, when the listener returns to Dm87's page, then v4's play button shows as playing, and pausing it there pauses the bar.
- AE3. **Covers R6.** Given a phone 390px wide with the bar showing, when the listener scrolls to the bottom of a page, then the last item is fully visible above the bar.
- AE4. **Covers R10.** Given something is playing, when the listener starts recording in the app, then the bar pauses.
- AE5. **Covers R3.** Given something is playing, when the listener signs out, then playback stops and the bar disappears.

### Scope Boundaries

- A queue, playlists, autoplay of the next version, or shuffle.
- Resuming playback after a reload or a new visit.
- Video: video recordings keep playing on their own page.
- Lock-screen or headset media controls.
- The waveform in the bar, on version cards and in the mixer (Stage 3).

### Dependencies / Assumptions

- The mixer already plays stems in sync through one shared audio context, and the bar reuses that behaviour rather than rebuilding it.
- Pages that play audio today: `client/src/projects/ProjectPage.tsx` (versions and the mixer), `client/src/my/MyProjectsPage.tsx` (recordings), and `client/src/projects/ContributePage.tsx` (preview mixer).

### Sources / Research

- Issue #96.
- Mixer playback in one audio context: `client/src/recordings/mixer.ts`; playback helpers: `client/src/recordings/playback.ts`; the mixer component: `client/src/components/Mixer.tsx`.
- Bar mockups: `.playwright-mcp/006-player-bar.html` (local only).

---

## Planning Contract

**Product Contract preservation:** Product Contract unchanged.

### Context from research

- Playback is page-local today. `ProjectPage.tsx` and `MyProjectsPage.tsx` each own a hidden `<audio>` driven by `playTrack`, and each `Mixer` owns its own `AudioContext`, halting on unmount and on any change to its track list.
- `startTracks` in `client/src/recordings/mixer.ts` always starts at 0 and has no pause or seek. Pause and seek are new.
- The app has no microphone capture and no video playback. Both were removed with the Recordings page in commit `5e3e474`, so R10 and AE4 have nothing in the app to act on today (see Assumptions).
- The demo project (`/demo/project`) renders `ProjectPage` outside the signed-in `Layout`, with `noAudio: true`.
- `Layout.tsx` is the element of the signed-in layout route, so it stays mounted while signed-in routes change and unmounts on sign-out (`RequireAuth` redirects, or `SignedInShell` shows Welcome).
- Learning `docs/solutions/ui-bugs/playtrack-unlock-clip-ended-resets-player.md`: every `<audio>` driven by `playTrack` must ignore `ended` while `isUnlockClip` is true, and a new play must abort the previous attempt. It recommends one shared owner for playback, which this plan creates.

### Key Technical Decisions

- KTD1. **A plain TypeScript player engine, read through a React context.** `client/src/player/engine.ts` holds the one current item and its state and exposes commands (play a file, play a mix, pause, resume, seek, close, set a level, retry). `PlayerProvider` reads it through `useSyncExternalStore`, and pages call commands straight from click handlers. The engine is testable without React, its commands run synchronously up to their first `await` so Safari's gesture rule holds, and no page has to mirror player state in effects (the oxlint set-state-in-effect rule).
- KTD2. **The provider lives in `Layout.tsx`.** Every signed-in route shares it, so playback survives navigation (R3), and it unmounts on sign-out, which stops playback. Sign out also closes the player explicitly before the request, so the bar disappears at once (AE5). `DemoProjectRoute` wraps its page in its own provider; with `noAudio` its bar never shows. Not in `App.tsx`: signed-out pages play nothing, and #89 may edit the routes there.
- KTD3. **Two backends behind one item.** A single file (a finished mix, a version made before stems, a recording) plays on one provider-owned hidden `<audio>` through the existing `playTrack`, which streams and keeps the Safari unlock and the refresh-once retry. A mix (stems, a preview, ticked recordings) is decoded into one engine-owned `AudioContext` through the existing `loadTracks` and `startTracks`. Rejected: decoding single files too, which would download a whole lossless file before the first sound.
- KTD4. **Pausing or seeking a mix stops every source and restarts them all from an offset at one shared start time.** `startTracks` gains a start offset. Position is the offset plus the context time elapsed since the shared start, clamped at 0 before the start. Rejected: `AudioContext.suspend()` for pause, because seeking needs a restart anyway and one mechanism covers both. A suspend the engine did not cause (iOS interrupting the context) shows as paused, and Play resumes it inside the click.
- KTD5. **Every play request carries a key and display details.** The key names what plays (`version:<projectId>:<n>:mix`, `version:<projectId>:<n>:stems`, `recording:<id>`, `preview:<projectId>:<base>:<mount id>`). A mix also carries its track list (the ids in order). The details are the title, the link back, and the detail line ("v4 · stems · RAB" in the mockup: version, what plays, contributor). A page shows its own Play button as playing, paused or loading only when the bar's key matches its own and, for a mix, so does the track list (R8). Pages keep no playing state of their own, and the version card and the Mixer use this same check.
- KTD6. **The Mixer becomes a remote control for the bar.** It keeps its UI and level state, hands its tracks and levels to the engine on Play, and sends each level change to the engine while the bar's key is its own (R4). The headroom work (`mixPeak`, `headroomGain`, the 300 ms settle) moves into the engine's mix session, which reports the turn-down for the Mixer to show. Unmounting no longer stops playback. A change to its track list while it owns the bar's item still stops it, as today. When it mounts and the bar plays its key with the same track list, it shows the bar's live levels (AE2); with a different list (recordings ticked on an earlier visit, or a Contribute page remounted) it shows idle and Play replaces the bar's item. The track-list check compares with the previous render, never in an effect that also runs on mount, so StrictMode's double mount and remounts leave the bar playing.
- KTD7. **The seek slot is one component with a waveform-shaped interface.** `PlayerBar` renders `SeekLine` from the position, the length, a label and a seek callback. #97's waveform takes the same position and seek request plus an outline, so Stage 3 swaps one element (R12). `SeekLine` is a native range input with `aria-valuetext` such as "0:44 of 1:51" (R9).
- KTD8. **Bar styles go in a new `client/src/player/playerBar.css` that uses existing tokens only.** `client/src/index.css` belongs to #97 this stage. The bar is fixed to the bottom. While it shows, `Layout` sets a class on `document.documentElement` (the scrolling element, where `index.css` already sets `scroll-padding-top`), and `playerBar.css` gives `html.<class>` bottom padding and `scroll-padding-bottom` equal to the bar's height plus `env(safe-area-inset-bottom)`, one row on desktop and two rows at the existing 560px breakpoint (R6).
- KTD9. **Errors show in the bar, with Retry.** The engine keeps the last request, so Retry re-issues it from the Retry click with a fresh URL and inside the gesture (R11). A stems failure names the track, using `TrackLoadError`'s message; other failures use `errorMessage` from `client/src/auth/errorMessage.ts`, so an expired session reads as it does elsewhere. A file whose URL expired during a long pause retries with a fresh URL and keeps its position. Pages drop their own play-error messages for anything the bar plays, so a failure is reported once.
- KTD10. **Only actions that remove or replace what is playing stop it.** Opening another version on the project page no longer stops playback (R3); the bar keeps playing and the newly opened card shows idle. Deleting the playing version, project or recording, or saving or removing the playing version's finished mix, closes the bar item, as those pages stop playback today.
- KTD11. **When playback ends, the item stays in the bar, paused at the start.** The bar hides only on close (R7). The page's Play button returns to Play.
- KTD12. **The engine owns the only `AudioContext` and frees decoded audio on close or replace.** No component creates or closes a context in an effect. Decoded stems now outlive the page while they play, so dropping the buffers on close and replace keeps memory to one item.
- KTD13. **Length comes from the media when it is finite, else from the recording's `durationMs`.** Old WebM recordings report an infinite duration. With neither known, the bar shows the position and disables the seek line.

### High-Level Technical Design

How the pieces connect:

```mermaid
flowchart TB
  L[Layout.tsx] --> P[PlayerProvider]
  P --> E[engine.ts]
  P --> B[PlayerBar]
  B --> S[SeekLine slot, waveform in Stage 3]
  E --> A[shared hidden audio element via playTrack]
  E --> C[one AudioContext via loadTracks and startTracks]
  PP[ProjectPage] -->|playFile, key| E
  M[Mixer] -->|playMix, setLevel, key| E
  MY[MyProjectsPage] -->|playFile, key| E
  CT[ContributePage] --> M
  PP --> M
```

The item's phases:

```mermaid
stateDiagram-v2
  [*] --> empty
  empty --> loading: play request
  loading --> playing: started
  loading --> error: load failed
  playing --> paused: pause or ended
  paused --> playing: resume
  playing --> playing: seek
  paused --> paused: seek
  error --> loading: retry
  loading --> loading: new play request replaces
  playing --> loading: new play request replaces
  paused --> loading: new play request replaces
  error --> loading: new play request replaces
  loading --> empty: close
  playing --> empty: close
  paused --> empty: close
  error --> empty: close
```

The bar shows in every state except `empty`. "Ended" lands in `paused` at 0:00 (KTD11).

### Output Structure

New files in `client/src/player/`:

- `engine.ts` and `engine.test.ts`: the player engine (KTD1, KTD3, KTD4).
- `PlayerProvider.tsx`: context provider, shared `<audio>`, `usePlayer` hook.
- `PlayerBar.tsx` and `PlayerBar.test.tsx`: the docked bar.
- `SeekLine.tsx`: the plain seek slider (KTD7).
- `clock.ts`: "0:44" position formatting.
- `playerBar.css`: bar styles (KTD8).
- `persistentPlayer.test.tsx`: cross-page flows through `renderApp`.

The per-unit Files lists are authoritative.

### Assumptions

- R10 has no surface in the app today (see Context from research). The engine's pause command is the hook any future microphone capture must call before it starts recording; this track wires nothing to it. If #95 brings recording back, that work adds the call and an AE4 test.
- "Video stays on its page" needs no work: the app plays no video.
- The detail line follows the mockup: version, what plays (stems, mix, preview, recording) and the contributor's display name. For a recording it reads "Your recording" plus its date.
- Returning to the Contribute page cannot restore picked local files, so its Mixer shows idle while the bar keeps playing the earlier preview until something replaces it.
- The bar's link back goes to the version's project page with `?v=<n>` or to `/my`. A Contribute preview links to its base version's project page, not back to Contribute, whose form would open empty.
- Page Play buttons for the bar's item become Play/Pause toggles (R8): the version card gains a paused state, My projects rows read Play/Pause instead of Play/Stop, and the Mixer reads Play mix/Pause mix.
- Switching a version between its finished mix and its stems restarts from 0:00, as today.
- After a sign-out in another tab, or with an expired session, the bar keeps playing what it already has; a new play shows the session error (KTD9).
- After close, focus moves to the page's `<main>`, as the skip link does, so keyboard users are not left on a removed button.

### Risks and shared-file overlap

| Area | Risk | Mitigation |
|---|---|---|
| #97 waveform | It edits `client/src/recordings/upload.ts`, the server recording model and routes, and adds tokens to `client/src/index.css`. | This track touches none of them (Stop conditions, KTD8). The only seam is `SeekLine` (KTD7), which Stage 3 replaces. |
| #89 email confirmation | It edits the auth pages and may touch `AuthProvider`, `App.tsx` routes or a banner in `Layout.tsx`. | This track does not edit `App.tsx` or auth files. Its `Layout.tsx` change is small (provider, bar, room at the bottom, close on sign-out); in a conflict, keep both sides. |
| Safari gesture | A play request that awaits before touching the `<audio>` or `AudioContext` is refused on Safari. | Engine commands call `playTrack` or `openAudioContext` synchronously (KTD1); a real-browser check covers it (Verification Contract). |
| Mix timing | Restarting sources on pause or seek could drift or double-play if a stale `onended` fires. | Each restart replaces the whole source set and ignores callbacks from the set it replaced, as `Mixer` already does with `mixRef`. |
| StrictMode | Dev mounts the provider twice; a disposed engine must still work. | Engine release closes the item and context; the next click creates a fresh context. |
| Phone memory | A stems item keeps its decoded audio while the listener browses; many long stems could strain a phone. | Free on close and replace (KTD12). No stem cap in this track, as the staging plan already accepts. |

### Scope additions considered and not built

- Pausing the bar when another tab or app plays audio: browsers already handle this, and nothing in the Product Contract asks for it. Revisit if the showcase shows a clash.
- Saving the bar's position across reloads: excluded by the Product Contract (resuming after a reload).
- A separate "stop" control on the Mixer beside Pause: close in the bar already stops playback.
- Refetching an expired URL automatically mid-playback: the listener hears it stop at once, and Retry already fetches a fresh URL and keeps the position (KTD9). Revisit if long pauses past the URL's one-hour life prove common.

### Open Questions

Deferred to implementation:

- Exact engine method names and whether `usePlayer` returns the whole state or a selector.
- Whether jsdom's `HTMLMediaElement.currentTime` setter works for seek tests or needs a stub in `client/src/test/fakeMedia.ts`.
- The exact bar heights for the room at the bottom, measured from the built bar.

---

## Implementation Units

### U1. Start a mix from an offset

**Goal:** let `startTracks` start every track at a given offset, so the engine can pause, resume and seek a mix (KTD4).

**Requirements:** R2, R5.

**Dependencies:** none.

**Files:**
- `client/src/recordings/mixer.ts`
- `client/src/recordings/mixer.test.ts`

**Approach:**
- Add an optional offset (seconds) to `startTracks`'s options; every source starts at the shared time with that offset.
- A track that ends before the offset is not started, and `onEnded` counts only the started sources. If none start, the mix ends at once.
- Add a helper for a mix's length (the longest buffer's duration).
- Leave the default at 0 so today's callers behave the same.

**Patterns to follow:** existing `startTracks` options object (`masterGain`) and its tests in `client/src/recordings/mixer.test.ts`.

**Test scenarios:**
- Starting with offset 30 passes 30 as the offset to every source's start, at the same shared time.
- With no offset, sources start at 0 (existing tests still pass unchanged).
- Offset past a short track's end: that source is not started, and `onEnded` fires once, after the longest started track ends.
- Offset past every track's end: `onEnded` fires without any source starting.
- The mix length helper returns the longest buffer's duration, and 0 for no buffers.

**Verification:** `mixer.test.ts` passes, with existing scenarios unchanged.

### U2. The player engine

**Goal:** one engine that plays one item at a time through either backend, with pause, resume, seek, close, live levels, retry and a position reading (KTD1, KTD3 to KTD5, KTD9, KTD11).

**Requirements:** R1, R2, R4, R5, R10 (pause hook), R11.

**Dependencies:** U1.

**Files:**
- `client/src/player/engine.ts`
- `client/src/player/engine.test.ts`
- `client/src/player/clock.ts`
- `client/src/test/fakeMedia.ts` (only if the tests need time control on `FakeAudioContext`)

**Approach:**
1. State: the current item (key, details, kind), its phase (`loading`, `playing`, `paused`, `error`), length, error message, and for a mix the levels by track id and the turn-down in dB. A subscribe/snapshot pair serves `useSyncExternalStore`; position is read on demand, not pushed.
2. Play a file: abort the previous request, stop any mix, attach to the provider's `<audio>`, call `playTrack` synchronously. Length comes from the element's metadata. Seek sets the element's time.
3. Play a mix: abort the previous request, pause the `<audio>`, open or reuse the context synchronously (`openAudioContext`), `loadTracks`, apply the starting levels, compute headroom, start at offset 0. Pause records the position and stops sources. Resume and seek restart from the offset (U1).
4. Set a level: apply it to the playing mix at once, keep it for later restarts, and work out the headroom again after the 300 ms settle, as `Mixer` does today.
5. Ended: phase becomes `paused` at 0 (KTD11). For the `<audio>`, ignore `ended` while `isUnlockClip` is true. A context state change the engine did not cause sets `paused` (KTD4).
6. Retry re-issues the last request (KTD9). Close aborts, stops, empties the item and drops its buffers (KTD12). Release (provider unmount) closes the item and the context; the next play makes a new context.
7. `clock.ts` formats seconds as "0:44" by flooring, since `formatDuration` in `client/src/projects/format.ts` rounds up and would show 0:01 at the start.

**Execution note:** build test-first against `FakeAudioContext` and a fake media element; the engine has no React dependency.

**Patterns to follow:** `Mixer.tsx` (`halt`, `mixRef` staleness check, settle timer, `applySetting`), `playback.ts` (`playTrack`, abort handling, `isUnlockClip`), the abort-before-replay rule from `docs/solutions/ui-bugs/playtrack-unlock-clip-ended-resets-player.md`.

**Test scenarios:**
- Covers AE1 (engine level). Playing a mix, then a file, stops every mix source and plays the file; the state names the file's key.
- Playing a file while another file loads aborts the first request; the first one's late success changes nothing.
- Mix happy path: loading, then playing; every source starts at the same time; the length is the longest track's.
- Pause a mix at 44 s of context time: sources stop and position reads 44. Resume: a new source set starts with offset 44.
- Seek a playing mix to 60: old sources stop, new ones start at offset 60. Seek while paused moves the position without starting sources.
- Set a level while playing: that track's gain changes at once; after 300 ms the master gain is recomputed. After pause and resume the level still holds.
- A track fails twice: phase `error` with "Couldn't load <label>."; retry loads again and plays.
- A file's URL fails once: `playTrack` refreshes it (existing behaviour); a refused `play()` gives `error`.
- The unlock clip's `ended` during loading leaves the phase `loading`; the real `ended` gives `paused` at 0.
- The last mix source ends: phase `paused`, position 0. An `onended` from a replaced source set changes nothing.
- Close empties the item and stops sources; release closes the context, and a later play creates a new one.
- Pause with nothing playing does nothing (the R10 hook is safe to call any time).
- The context reports `suspended` or `interrupted` without the engine asking: phase becomes `paused`; resume calls `resume()` on the context and restarts from the position.
- A file whose element reports an infinite duration takes the `durationMs` passed with the request; with neither, length is unknown.
- A media error after the file started gives `error`; Retry fetches a fresh URL and continues from the same position.
- `clock.ts`: 0 gives "0:00", 44.9 gives "0:44", 111 gives "1:51".

**Verification:** `engine.test.ts` passes with no React in the engine module.

### U3. Provider, bar and seek slot in the signed-in shell

**Goal:** the docked bar on every signed-in page, playing whatever the engine holds, with room left at the bottom and sign-out closing it (KTD2, KTD7, KTD8).

**Requirements:** R1, R3, R5, R6, R7, R9, R11, R12; AE3, AE5.

**Dependencies:** U2.

**Files:**
- `client/src/player/PlayerProvider.tsx`
- `client/src/player/PlayerBar.tsx`
- `client/src/player/SeekLine.tsx`
- `client/src/player/playerBar.css`
- `client/src/player/PlayerBar.test.tsx`
- `client/src/player/persistentPlayer.test.tsx`
- `client/src/components/Layout.tsx`
- `client/src/projects/projectRoutes.tsx` (provider around the demo page)
- `client/src/test/renderWithPlayer.tsx` (renders a component inside a provider and bar, for component tests)
- `docs/setup.md` (one smoke-test line, Definition of Done)

**Approach:**
- `PlayerProvider` creates the engine once, renders the hidden shared `<audio>` with the unlock-clip guard, and releases the engine on unmount. `usePlayer` exposes state and commands and throws outside a provider, so a missing provider fails loudly in tests.
- `PlayerBar` renders nothing while the item is empty. Otherwise it renders a region labelled "Player" with: play/pause (named for the item, e.g. "Pause Dm87 v4"), the title as a link back, the detail line, `SeekLine`, "0:44 / 1:51", and "Close player". It reads the position every 250 ms while playing and shows the engine's error with a Retry button. While loading, the play/pause button is disabled with `aria-busy`, as the Mixer and version card do today, and the time reads "Loading…"; Close still cancels. In the error state Retry takes the play/pause button's place.
- `SeekLine` takes the position, length, label and seek callback (KTD7), and is disabled while loading or when the length is unknown (KTD13).
- `Layout` wraps its content in the provider, renders the bar after the footer, adds bottom room while the bar shows, and closes the player before calling `signOut`.
- On close, focus moves to `<main>` (Assumptions).
- Styles follow the mockup (option B): surface background, top border and shadow, round orange play/pause button, one row on desktop, two rows at 560px and below.

**Patterns to follow:** `Layout.tsx` skip-link focus handling, `Mixer.tsx` region labelling and `role="alert"` errors, `client/src/components/mixer.css` for the 560px breakpoint.

**Test scenarios:**
- The bar is absent before anything plays (R7).
- With a file playing, the bar shows a "Player" region, the title link with the right `href`, the detail line, "Pause …", the slider, the time and "Close player".
- The slider reports `aria-valuetext` "0:44 of 1:51" at 44 s of 111 s; changing it calls seek with the new seconds.
- Pause in the bar pauses the engine; the button turns to "Play …".
- Close hides the bar, stops playback and moves focus to `<main>`.
- An engine error shows as an alert with Retry in place of play/pause; Retry plays again.
- While loading, the play/pause button is disabled and busy, the time reads "Loading…", and Close cancels the load and hides the bar.
- Covers AE5. With something playing, clicking Sign out stops playback and the bar disappears, even while the sign-out request is pending.
- Shell level (`persistentPlayer.test.tsx`): a test component starts a file through the engine, then the test navigates to the feed and to My projects through the header links; the bar is still there and the engine never stopped. The page-driven F1 flow is tested in U5.
- Covers AE3 (structure only). While the bar shows, `document.documentElement` has the bottom-room class; after close it does not. Real layout is checked in the browser (Verification Contract).
- The demo project renders with no bar and no provider error.
- Unknown length: the slider is disabled and the time shows the position alone.

**Verification:** the new tests pass; at 390px and at desktop width in a real browser the bar matches the mockup and the last card sits above it.

### U4. The Mixer drives the bar

**Goal:** the Mixer plays through the engine and adjusts the bar's mix live, keeping its current UI (KTD6).

**Requirements:** R1, R2, R4, R8; F1, AE2.

**Dependencies:** U2, U3.

**Files:**
- `client/src/components/Mixer.tsx`
- `client/src/components/Mixer.test.tsx`

**Approach:**
- New props: the key and display details for what it plays. Remove the Mixer's own `AudioContext`, buffers, settle timer and headroom work (they moved to U2).
- Play mix calls the engine's mix command with its tracks, key, details and current levels. While the bar plays its key, the button reads "Pause mix" and pauses; when paused it reads "Play mix" and resumes.
- Level changes always update its own state and `onLevelChange`. While the bar's key is its own, they also go to the engine.
- On mount, if the bar's key is its own, show the engine's levels for its track ids.
- A track-list change while it owns the bar's item closes it (as today), detected by comparing with the previous render (KTD6); unmounting does nothing to playback.
- `MixerHandle` keeps `play` and `stop`, now acting on the engine.
- The turn-down hint comes from engine state when the key is its own. Load errors show in the bar alone (KTD9); the Mixer only returns its button to "Play mix" when the engine reports an error for its key.

**Patterns to follow:** the adjust-state-during-render pattern already used for `trackKey` in `Mixer.tsx`.

**Test scenarios:**
- Existing scenarios move to `renderWithPlayer` and keep their intent; "Stop mix" expectations become "Pause mix".
- Play mix starts a mix in the engine with the Mixer's key and tracks; the bar appears.
- Moving a volume slider while playing changes that track's gain at once.
- Unmounting the Mixer while playing leaves the engine playing with the last levels (R4).
- Under `StrictMode`, mounting a Mixer while its mix plays leaves the bar playing.
- Remounting with the same key but a different track list shows Play mix and leaves the bar playing.
- Covers AE2 (component level). Remount a Mixer with the same key while its mix plays: the button reads "Pause mix" and the sliders show the levels set before unmounting.
- Adding a track while the Mixer owns the playing item closes it; adding one while the bar plays something else leaves the bar alone.
- A failing track shows its error in the bar only, with no alert in the Mixer, and the Mixer's button returns to "Play mix".
- The turn-down hint shows when the engine reports one for this key.

**Verification:** `Mixer.test.tsx` passes; no `AudioContext` is created by `Mixer.tsx`.

### U5. Project page plays through the bar

**Goal:** a version's finished mix, its one mix and its stems all play in the bar, and the version card follows the bar (KTD5, KTD10).

**Requirements:** R1, R2, R3, R4, R8; F1, AE1, AE2.

**Dependencies:** U3, U4.

**Files:**
- `client/src/projects/ProjectPage.tsx`
- `client/src/projects/VersionCard.tsx` (a paused play state)
- `client/src/projects/ProjectPage.test.tsx`

**Approach:**
- Remove the page's `<audio>`, `playCtl`, `playState`, `mixerState` and the unmount `stopPlayback` effect; the card's state is derived from the engine and the open version's key (stems key when it plays stems, mix key otherwise).
- `playOne` calls the engine's file command with the version's mix key and details. Card toggle pauses or resumes when the bar holds this key, and otherwise starts it.
- Pass the Mixer the stems key and details for the open version.
- `playsStems` is also true when the bar plays the open version's stems key, so a version switched to stems on an earlier visit shows its card and listening toggle as stems on return.
- When the bar plays the open version's stems (same key and track list), the page's changed levels for that version come from the engine's levels, so Save balance is enabled and saves what the author hears.
- `switchListening` keeps today's carry-on behaviour, now by starting the other key through the engine.
- `select` no longer stops playback (KTD10). `deleteVersion`, `deleteProject`, `saveFinishedMix` and `removeFinishedMix` close the bar item when it plays the affected version.
- Play errors for the open version show in the bar, not in the card message (KTD9).

**Test scenarios:**
- Play v2 (finished mix): the bar shows the project title, "v2 · finished mix · <contributor>", and the card reads "Pause v2".
- Covers F1. Play stems of v4, move the Bass slider, open the feed and then another project: the bar still plays v4 and Bass keeps the level set; the bar's link goes to `/projects/<id>?v=4`.
- Covers AE2. With v4 playing, leave and return to the project page: the v4 card reads "Pause v4"; clicking it pauses the bar.
- Pausing in the bar turns the card's button back to "Play v4".
- Opening v3 while v4 plays: the bar keeps playing v4 and the v3 card reads "Play v3".
- Switching from the finished mix to stems while playing starts the stems in the bar.
- Deleting the playing version closes the bar; deleting a different version leaves it playing.
- Deleting the project while one of its versions plays closes the bar before going to `/my`.
- Replacing the playing version's finished mix closes the bar.
- Play the stems of a version that also has a finished mix, leave and return: the card reads "Pause vN" with stems selected, and pausing it pauses the bar.
- Tick a recording, play v4's stems, leave and return: the card and the Mixer both read Play, and the bar keeps playing.
- As the author, change Bass while v4's stems play, open another page and return: Save balance is enabled and saves the Bass level heard.
- The unlock-clip scenario from the learning still holds through the shared `<audio>`: `ended` while the URL is pending leaves the card on "Loading…".

**Verification:** `ProjectPage.test.tsx` passes, with tests about stopping on version change updated to KTD10.

### U6. My projects recordings play through the bar

**Goal:** recordings on My projects play in the bar and their buttons follow it (KTD5).

**Requirements:** R1, R2, R8; AE1.

**Dependencies:** U3.

**Files:**
- `client/src/my/MyProjectsPage.tsx`
- `client/src/my/MyProjectsPage.test.tsx`

**Approach:**
- Remove the section's `<audio>`, `pendingPlay`, `single` state and the unmount abort. Each row's button state comes from the engine and the key `recording:<id>`.
- Play calls the engine's file command with `fetchPlaybackUrl`, the key, `durationMs` and details (title from `aboutRecording`, link `/my`). The row's Stop label becomes Pause.
- Deleting the playing recording closes the bar item (KTD10).

**Test scenarios:**
- Covers AE1. With a version playing, press play on a recording: the version stops and the bar shows the recording.
- A row's button reads "Pause"/"Play" in step with the bar.
- A recording that fails to load shows the bar's error with Retry.
- Deleting the playing recording closes the bar; deleting another leaves it playing.

**Verification:** `MyProjectsPage.test.tsx` passes.

### U7. Contribute preview plays through the bar

**Goal:** the Contribute page's preview mix plays in the bar, including local files (KTD6).

**Requirements:** R1, R2, R3.

**Dependencies:** U4.

**Files:**
- `client/src/projects/ContributePage.tsx`
- `client/src/projects/ContributePage.test.tsx`

**Approach:** pass the Mixer the key `preview:<projectId>:<base>:<mount id>` and details (project title, "Your preview over v<base>", link to the base version's project page). Everything else comes from U4.

**Test scenarios:**
- Play mix with a picked local file: the bar shows "Your preview over v<base>" and plays it; its link goes to `/projects/<id>?v=<base>`.
- Leaving the Contribute page keeps the preview playing in the bar.
- Picking another file while the preview plays stops it (track list changed, KTD6).
- Existing "Stop mix" expectation becomes "Pause mix".

**Verification:** `ContributePage.test.tsx` passes.

---

## Verification Contract

| Gate | Command or check | Proves |
|---|---|---|
| Lint | `npm run lint` (oxlint, including set-state-in-effect) | No effect-mirrored state crept in |
| Types | `npm run typecheck` | Engine, provider and page props agree |
| Client tests | `npm test -w client` | U1-U7 scenarios and every existing client test |
| Real browser, desktop and 390px | Run the app locally and play a stems version, a finished mix, a recording and a Contribute preview; browse between pages; seek; pause; close; sign out | R3, R5, R6, AE3 layout, which jsdom cannot measure |
| Safari | One play of a finished mix and of stems in Safari (or iOS Safari) when available | The gesture rule holds across the provider (KTD1); if no Safari is available, say so in the PR |

Server tests are untouched; run the full `npm test` once before the PR if time allows.

## Definition of Done

- Every unit's test scenarios exist and pass, and the gates above are green.
- Only the engine and `PlayerProvider`'s shared `<audio>` play audio: no page or other component creates an `AudioContext`, renders an `<audio>` for playback, or calls `playTrack`, `openAudioContext`, `loadTracks` or `startTracks`. `Mixer.tsx`, `ProjectPage.tsx` and `MyProjectsPage.tsx` no longer do.
- The bar matches the approved mockup (option B) on desktop and at 390px, and no page content sits under it.
- No edits to `client/src/index.css`, `client/src/recordings/upload.ts`, `server/`, `App.tsx` or the auth pages.
- `docs/setup.md`'s smoke-test checklist gains one line: play a version, open another page, and it keeps playing.
- No code is left from abandoned approaches.
- One PR, opened from a feature branch, describing the shared-file overlap with #97 and #89. It merges only when raburt3 asks.
