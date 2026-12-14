---
title: Waveform Integration - Plan
type: feat
date: 2026-12-13
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
origin: docs/plans/2026-12-13-0813-feat-showcase-staging-plan.md
---

# Waveform Integration - Plan

## Goal Capsule

- **Objective:** Listeners see the shape of what they are hearing, and can jump to any point of it by clicking or with the keyboard, in the mixer, in the player bar and on the open version's card; a stem that stays silent until halfway shows where it comes in.
- **Means:** reuse the merged `Waveform` component everywhere, feed it outlines the API already returns, and route every seek through the player engine (KTD1, KTD2).
- **Authority:** this plan, then the staging plan's Stage 3 (R6 there), then issue #97. The settled visual style is not reopened.
- **Execution profile:** one PR on `feat/waveform-integration`, body "Closes #97". Raburt3 merges; nobody else does.
- **Stop conditions:** stop and report if wiring the waveform needs a restyle of the component, a production data change, or a change to how the engine plays audio beyond a start offset.

---

## Product Contract

### Summary

Put the `Waveform` component from PR #103 into the three places the staging plan names. Mixer rows each get a lane for their track. The player bar shows the waveform of what it plays in its seek slot, falling back to the seek line. The open version's card shows a compact waveform of what its Play button plays. The same PR fixes the PR #104 follow-up where Save balance goes dead after the bar closes on a revisit.

### Problem Frame

PR #103 built the waveform but put it on no page, and PR #104 left a seek slot in the player bar for it. Until they are joined, the showcase's best example (Dm87, whose guitar solo enters halfway) looks like four identical sliders. Separately, on a revisit while the bar plays your stems, closing the bar makes the page forget the levels the sliders still show, so Save balance is disabled until the next Play.

### Requirements

**Mixer**

- R1. Each mixer row whose track has an outline shows a waveform lane for that track; a track with no outline shows no lane and its row is otherwise unchanged.
- R2. Lanes share one time axis: each lane's width is its track's length as a share of the longest track, so the same moment lines up across lanes.
- R3. A lane's "quiet until m:ss" label shows when its track's first sound comes late, as the component already decides.
- R4. Clicking a lane or using its keys moves this mixer's mix to that time when the bar holds it playing or paused; when the bar does not hold it, the mix starts playing from that time.

**Player bar**

- R5. The bar's seek slot shows the waveform of what plays when an outline is available: the file's outline, or for a mix one outline combined from its tracks at their current levels.
- R6. When no outline is available (a recording without one, a mix with an audible track that has none) the bar keeps the existing seek line.
- R7. The bar's waveform seeks only while playing or paused, like the seek line.

**Version card**

- R8. The open version's card shows a compact waveform of what its Play button plays: the finished mix, the stems at their current levels, or a pre-stems version's one mix.
- R9. Seeking on the card moves playback when the player holds what the card plays, and otherwise starts it from that time; the card shows no waveform when there is no outline or no audio.

**Shared**

- R10. Every waveform's playhead follows the player's position while it plays, and lands on the new position at once after a seek while paused.
- R11. At 390px wide no page with a waveform scrolls sideways, and the bar's two-row phone layout still leaves the page room to scroll clear of it.

**PR #104 follow-up**

- R12. For the version's author, Save balance stays enabled whenever the mixer's sliders differ from the saved balance, including after closing the bar on a revisit while it played those stems.

### Scope Boundaries

- No waveform on the My projects page, the feed, or the version tree's nodes; issue #97 and the staging plan name only the mixer, the bar and version cards. The bar still draws the waveform when My projects plays a recording that has an outline (R5, U4).
- The component's look (style D dark, L2 light) stays as merged; only a compact height variant is added (KTD4).
- Considered and not built: drag-to-scrub on a lane. Click and keys meet R4; drag would need pointer capture and rate limiting of mix restarts. Evidence that would change this: raburt3 asking for scrubbing.
- Considered and not built: a live outline for recordings measured in the browser before upload (contribute page picked files already carry one from `pickAudio`, so nothing is needed).

### Deferred to Follow-Up Work

- PR #104 residuals other than Save balance: the iOS resume await and gain node disconnects. The shared play/pause helper is taken only if it falls out of U6 (see Open Questions).

### Sources

- Staging plan Stage 3: `docs/plans/2026-12-13-0813-feat-showcase-staging-plan.md`.
- Component: `client/src/components/Waveform.tsx`, `client/src/components/waveform.ts`, `shared/src/outline.ts`, plan `docs/plans/2026-12-13-0929-feat-waveform-plan.md`.
- Player: `client/src/player/engine.ts`, `client/src/player/PlayerBar.tsx`, `client/src/player/SeekLine.tsx`, plan `docs/plans/2026-12-13-0936-feat-persistent-player-plan.md` (its Save balance requirement at the "When the bar plays the open version's stems" line).
- Outline fields in the version list: `stemsByVersion` in `server/src/projects/routes.ts` fills `durationMs` and `outline` for stems and finished mixes only.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Seek goes through the engine; a seek with nothing held starts playback at that time.** `FileRequest` and `MixRequest` gain an optional start time in seconds. A file already supports a start (`startFile(next, at)`); a mix sets its offset to it once decoded and starts there. This keeps the waveform a pure drawing-and-input component and keeps the click synchronous so Safari allows the audio.
- KTD2. **The engine carries each played item's outline parts, not a mixed outline.** `PlayerState` gains `parts`: one `{ outline, durationMs }` per track (one for a file), taken from the request. The bar combines them with the live `levels`, so muting a stem in the mixer reshapes the bar's waveform. `MixTrack` gains optional `outline` and `durationMs`; callers fill them from `StemDto`, `RecordingDto`, `FinishedMixDto` and picked files.
- KTD3. **Mixing outlines is a pure function next to the waveform geometry.** `mixOutline` in `client/src/components/waveform.ts` converts each part's levels to amplitude, scales by volume (muted is 0), sums per point on a shared time axis, and re-encodes. It returns null when there are no parts or an audible part lacks an outline or a length (multi-part only), which is the trigger for the seek-line fallback (R6). A single audible part returns its outline unchanged.
- KTD4. **One compact size for the bar and the card; the mixer keeps the regular lane.** `Waveform` gets a `compact` prop: 36px lane, 28px tallest bar, via a modifier class and the SVG viewBox height. Dm87 has four stems, so 56px mixer lanes stay readable without making the panel long.
- KTD5. **One position hook.** `usePlayerPosition(active)` in `client/src/player/` returns `engine.position()` and re-renders every 250 ms while the held item plays. The bar, the mixer and the project page use it. The engine publishes a new snapshot on `seek`, so a paused seek redraws every view at once (R10).
- KTD6. **Pre-stems versions get their mix's outline from the same query.** `stemsByVersion` adds the version's `recording` to its one file lookup and returns `recordingDurationMs` and `recordingOutline` on versions made before stems. Without it, legacy projects would show no card waveform and their bar would fall back to the seek line even though backfill gave every recording an outline.
- KTD7. **Save balance reads the levels the sliders show.** While the bar holds the open version's stems, the project page copies the engine's levels into its own `levels` state (render-time sync guarded by identity, like the existing `levelsOpen` reset), so closing the bar keeps those levels and `balanceChanged` stays true.

### High-Level Technical Design

```mermaid
flowchart TB
  API[Version list: stems, finished mix, recordingOutline] --> PP[ProjectPage]
  PP -->|MixTrack with outline, durationMs| MX[Mixer lanes]
  PP -->|card waveform props| VC[VersionCard]
  MX -->|playMix with at / seek| EN[Player engine]
  VC -->|play with at / seek| EN
  EN -->|state.parts, levels, length| PB[PlayerBar]
  PB -->|mixOutline or SeekLine| PB
  PB -->|seek| EN
  EN -->|usePlayerPosition| MX
  EN -->|usePlayerPosition| VC
```

Seek decision used by the lane and the card (directional):

```text
onSeek(ms):
  if player holds this item and phase is playing or paused -> engine.seek(ms / 1000)
  else if player holds it loading                          -> ignore
  else                                                      -> start it with at = ms / 1000
```

### Assumptions

- A track's lane length is its stored `durationMs`; the decoded length differs by milliseconds at most.
- Summing per-point peaks overstates loudness where stems overlap; `barHeights` normalises to the loudest bar, so only the relative shape matters.
- At 390px, compact lane height plus the bar's existing two-row grid fits within a raised `--player-room` of about 6.75rem; the exact value is settled in the browser check.

---

## Implementation Units

### U1. Engine: start time, outline parts, seek notification

- **Goal:** the engine can start an item at a time, carries its outline parts, and notifies views on seek.
- **Requirements:** R4, R5, R9, R10.
- **Dependencies:** none.
- **Files:** `client/src/player/engine.ts`, `client/src/recordings/mixer.ts` (MixTrack fields), `client/src/player/usePlayerPosition.ts` (new), `client/src/player/engine.test.ts`.
- **Approach:**
  1. Add optional `at` to both requests and `outline` to `FileRequest` (KTD1, KTD2).
  2. `begin` records `parts`; a mix's parts follow its track order.
  3. A mix landing paused (pause while loading) keeps `at` as its offset.
  4. `seek` patches the state so subscribers re-read the position (KTD5).
  5. Add the position hook (KTD5).
- **Patterns to follow:** existing `holdPaused` and `startMixAt` flow; `engine.test.ts` fakes.
- **Test scenarios:**
  - Playing a file with `at: 30` sets the element's time to 30 once it starts.
  - Playing a mix with `at: 12` starts every source at offset 12 and `position()` reads about 12.
  - A mix paused while loading with `at: 12` lands paused at 12, and resume starts there.
  - `parts` holds one entry per track in order, with null outline where a track has none; a file's parts hold its outline and length.
  - `seek` while paused changes the snapshot identity and `position()` returns the new time.
- **Verification:** engine tests pass; existing engine tests unchanged.

### U2. Waveform compact size and mixOutline

- **Goal:** the component has a compact size and outlines can be combined.
- **Requirements:** R5, R6, R8.
- **Dependencies:** none.
- **Files:** `client/src/components/Waveform.tsx`, `client/src/components/waveform.css`, `client/src/components/waveform.ts`, `client/src/components/waveform.test.ts`, `client/src/components/Waveform.test.tsx`.
- **Approach:** add the `compact` prop (KTD4) without touching colours or glow; add `mixOutline(parts, lengthMs?)` (KTD3).
- **Test scenarios:**
  - Compact renders a 36px-high viewBox and the modifier class; default stays 56.
  - One audible part returns its outline unchanged.
  - Two equal-length parts at full volume give, at each point, a level at least the louder part's.
  - A muted part contributes nothing: muting the loud stem leaves the quiet stem's shape.
  - A part silent for its first half keeps the combined first half at the other parts' level only.
  - A shorter part contributes silence after its end on the shared axis.
  - Returns null when an audible part has no outline, or when there are no parts; an inaudible part without an outline is ignored.
- **Verification:** unit tests pass.

### U3. Player bar waveform

- **Goal:** the bar's seek slot draws the waveform of what plays, else the seek line.
- **Requirements:** R5, R6, R7, R10, R11.
- **Dependencies:** U1, U2.
- **Files:** `client/src/player/PlayerBar.tsx`, `client/src/player/playerBar.css`, `client/src/player/PlayerBar.test.tsx`.
- **Approach:** memoise `mixOutline` over `state.parts` and `state.levels`; compact `Waveform` named `Position in <name>` with `showQuietLabel` off; length passed only while playing or paused so it is disabled otherwise; use `usePlayerPosition`; drop the slot's own sunken padding when the waveform shows, and raise the phone `--player-room` to fit.
- **Test scenarios:**
  - A file with an outline shows a slider named "Position in …" with "0:44 of 1:51" value text and no range input.
  - Clicking at 50% of the lane seeks to half the length; ArrowRight moves 5 s.
  - A file without an outline shows the existing seek line (existing tests keep passing).
  - A mix whose tracks all have outlines shows the waveform; muting a track through `setLevel` changes the drawn bars.
  - While loading the waveform slider is aria-disabled and seeking does nothing.
- **Verification:** bar tests pass; the bar fits at 390px in the browser check.

### U4. Outline fields reach the client

- **Goal:** mixer tracks and play requests carry outlines and lengths, including pre-stems versions.
- **Requirements:** R1, R5, R8.
- **Dependencies:** U1.
- **Files:** `server/src/projects/routes.ts`, `shared/src/projects.ts`, the server project route tests under `server/test/`, `client/src/projects/stems.ts`, `client/src/projects/format.ts` (`versionTrack`), `client/src/projects/ContributePage.tsx`, `client/src/my/MyProjectsPage.tsx`, `client/src/projects/stems.test.ts`.
- **Approach:**
  1. Server and shared type per KTD6.
  2. `stemTracks`, `versionTrack`, the project page's ticked recordings and the contribute page's edits and picked stems fill `outline` and `durationMs`.
  3. My projects passes the recording's outline to `playFile` so the bar draws it there too.
- **Test scenarios:**
  - The version list returns `recordingOutline` and `recordingDurationMs` for a pre-stems version, null when the recording has none, and omits them on stems versions.
  - `stemTracks` copies each stem's outline and length onto its track.
- **Verification:** server and client tests pass.

### U5. Mixer lanes

- **Goal:** each mixer row shows its track's lane and seeks through the engine.
- **Requirements:** R1, R2, R3, R4, R10, R11.
- **Dependencies:** U1, U2, U4.
- **Files:** `client/src/components/Mixer.tsx`, `client/src/components/mixer.css`, `client/src/components/Mixer.test.tsx`.
- **Approach:** lane spans the row's full width under label, slider and mute; its wrapper width follows R2 using the held length, else the longest track's `durationMs`; seek per the decision sketch, with `play(at)` on the mixer handle so the project page can reuse it.
- **Test scenarios:**
  - A track with an outline gets a lane named "Position in <label>"; a track without one has none.
  - A track half as long as the longest gets a lane half the width.
  - A track silent for its first half shows "quiet until" with the right time.
  - With nothing playing, clicking a lane at 50% starts the mix with every source at half the length.
  - While the mix plays, ArrowRight on a lane seeks the whole mix 5 s on without reloading tracks.
  - While loading, clicking a lane does nothing.
- **Verification:** mixer tests pass, including the existing ones.

### U6. Version card waveform and Save balance fix

- **Goal:** the open card shows a compact waveform of what it plays, and Save balance follows the sliders.
- **Requirements:** R8, R9, R10, R11, R12.
- **Dependencies:** U1, U2, U4, U5.
- **Files:** `client/src/projects/VersionCard.tsx`, `client/src/projects/projectPage.css`, `client/src/projects/ProjectPage.tsx`, `client/src/projects/ProjectPage.test.tsx`.
- **Approach:**
  1. `VersionCard` takes an optional waveform prop (outline, length, position, onSeek) and renders it above its actions when present.
  2. `ProjectPage` builds it: finished mix or legacy mix outline, or for stems `mixOutline` over the parts of `mixTracks` (the same tracks the card's Play starts, ticked recordings included), at the held levels while the card's item is held and otherwise at the page's `levels` state; position from `usePlayerPosition(cardHeld)`; seek per the decision sketch, using `playOne(node, at)` or `mixerRef.play(at)`.
  3. Pass `onLevelChange` to the mixer for every viewer so the page's `levels` stay current for the card; Save balance itself stays gated on `canSaveBalance`.
  4. The Save balance sync per KTD7.
- **Test scenarios:**
  - A stems version with outlines shows a card slider named "Position in <title> v<n>"; clicking it starts the stems from that time in the bar.
  - A finished-mix version shows the finished mix's outline and seeking starts the file at that time.
  - A version whose audio has no outline shows no card waveform; the demo (no audio) shows none.
  - While the card's item plays, the card's playhead moves and a seek moves the bar.
  - As a non-author, muting a stem in the mixer changes the card's drawn bars before anything plays.
  - Covers R12: as author, change a stem's level, play, unmount and remount the page while the bar plays, close the bar; Save balance is enabled and saves the changed level.
- **Verification:** project page tests pass; browser check below.

---

## Verification Contract

| Gate | Command / check |
|---|---|
| Types | `npm run typecheck` |
| Lint | `npm run lint` |
| Tests | `npm test` (server and client) |
| Build | `npm run build` |
| Browser | Local app on mongodb-memory-server with S3 stubbed per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`; Dm87 clips as stems; check mixer lanes, bar and card in light and dark, and at 390px with no horizontal scroll |

## Definition of Done

- R1-R12 hold, each covered by a test or the browser check.
- All gates above pass.
- No restyle of the waveform beyond the compact variant; no dead code from abandoned approaches.
- `llm_logs_raburt3.csv` is not in the PR.

## Open Questions

- Deferred: the PR #104 shared play/pause helper (`Mixer.toggle` and `ProjectPage.togglePlay` both branch on phase). Take it only if U6 ends up writing that branching a third time.
