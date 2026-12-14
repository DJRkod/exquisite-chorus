---
title: Motion and Polish Pass - Plan
type: feat
date: 2026-12-14
topic: motion-polish
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Motion and Polish Pass - Plan

## Goal Capsule

- **Objective:** Exquisite Chorus feels sleeker and more alive, with motion that responds to the music, while keeping its visual identity: its colours, fonts, layout and the glow waveform. The version tree's card no longer connects to its dot through another version.
- **Product authority:** raburt3. Every behaviour follows the default settings of the directional mockups raburt3 approved on 2026-12-14 (see Sources).
- **Open blockers:** none.
- **Means:** one music-motion driver reads the player's position every animation frame and feeds CSS variables (KTD1), page transitions go through React Router's built-in view-transition support (KTD5), and all motion CSS sits behind the reduced-motion query (KTD7).
- **Execution profile:** one PR from `feat/motion-polish`, client only. No server, schema or API change.
- **Stop conditions:** stop and ask raburt3 if an effect cannot be made to look right on a real page in light or dark at 390px without changing colours, fonts or layout (R18, Scope Boundaries), or if a requirement turns out to need live audio analysis.
- **Who finishes:** the implementing agent builds, verifies in a local browser and opens the PR. raburt3 judges the feel in motion and merges.
- **Product Contract preservation:** Product Contract unchanged. The three questions deferred to planning are answered in the Planning Contract (KTD1, KTD6, KTD11).

---

## Product Contract

### Summary

One polish pass adds the following:

- page transitions;
- music-driven effects: a beat pulse at the project's BPM, waveform sweep-ins, stem entrance flares and loudness-reactive glow;
- micro-interactions;
- loading shimmer and small moments;
- a version tree that grows, with a Replay history;
- a pointer spotlight on cards;
- a logo that pulses on the beat and links to the feed;
- a reworked tree card connector that curves through the gap between rows.

All motion turns off when the system asks for reduced motion.

### Problem Frame

The app has almost no motion. There are three CSS transitions, all in the version tree, and only that file honours the system's reduced-motion setting. Playback, the app's centre, changes nothing around it except the playhead.

The version tree's open card connects to its dot with a straight dashed line at the dot's height. When the open version sits beside another in the same row, the line runs through that other dot: on Dm87, v5's line crosses v2.

raburt3 wants the app to read as sleeker and cooler at the industry showcase without a new look.

### Key Decisions

- **Everything in all four groups plus every wildcard, at the mockup's default settings.** Governs R1–R16. (session-settled: user-directed — raburt3 chose all groups and all wildcards, then "I like it all on the default settings" over tuning pulse strength, speed or transition style.)
- **Tree option B: the card keeps its place and its dashed connector routes through the gap between rows, curved to look organic.** Governs R14. (session-settled: user-directed — chosen over today's straight line, a card beside its dot, and a docked card with a lit path.)
- **The logo (dot and name) links to the feed.** Governs R12. (session-settled: user-directed — raburt3's added request.)
- **The real build is judged on the real pages, not the mockups.** Governs R18. (session-settled: user-directed — "make sure things still make visual sense when building the real deal".)
- **Reduced motion turns every effect off.** Governs R17. Accessibility floor, not optional.

### Requirements

**Page transitions**

- R1. Moving between pages fades the old page out and the new one in with a slight upward rise, about 220ms.
- R2. When a project is opened from a card that shows its title, the title morphs from the card into the project page's header.
- R3. The top bar and the player bar stay still during transitions.
- R4. A browser without built-in page-transition support switches pages instantly, as today.

**Music-driven effects**

- R5. While a project with a stated BPM plays, the played part of its waveforms glows in a pulse on each beat, a little stronger on each bar's first beat (every 4th beat), in sync with the playback position, including after seeking. This applies to the mixer lanes, the player bar and the version card. Projects without a BPM don't pulse.
- R6. Waveforms sweep in from left to right when they first appear on a page, and the playhead carries a soft glow.
- R7. While playing, a stem's mixer lane flares briefly when the playhead reaches the moment its part comes in (the same moment its "quiet until" label names).
- R8. While playing, the player bar's top edge and a faint wash behind the page brighten and dim with the current loudness, read from the saved waveform outline. Nothing is analysed from live audio.

**Micro-interactions**

- R9. Buttons and cards lift slightly on hover and settle on press. Skill tiles pop when ticked. On touch screens, hover lifts don't apply.
- R10. The player bar slides up the first time something plays in a visit, and its Play/Pause icon morphs between states.
- R11. Cards get a soft accent glow that follows the pointer (spotlight). Not on touch screens.

**Living logo**

- R12. The logo's orange dot pulses on the beat of whatever is playing (per R5's rule), and the logo (dot and name) is a link to the feed.
- R13. The welcome page shows a looping waveform drawn from the real Dm87 recording's saved outline as its hero.

**Version tree**

- R14. The open version's card keeps its place beside the tree. Its dashed connector leaves the dot upward, curves through the gap between generations, crosses to the card's side and curves into the card. It never passes through another version's dot and stays readable on busy trees.
- R15. On a project's first view in a visit, the tree draws itself in version order: branches grow and dots pop in. A "Replay history" control plays about 5 seconds from the start of each version in order, through the player bar, lighting each version's dot as it plays. It stops cleanly if the listener presses Pause or plays something else.

**Loading and moments**

- R16. Lists show shimmering placeholder cards while loading instead of "Loading…" text, keeping an accessible loading announcement. The Exquisite badge carries an occasional light sheen. Sending a version shows a short success moment.

**Everywhere**

- R17. With the system's reduced-motion setting on, all transitions, pulses, sweeps, flares, shimmers, sheens, growth and the spotlight are off, and the app looks as it does today apart from the R12 logo link and the R14 connector shape.
- R18. Every effect looks right on the real pages in light and dark mode and at 390px wide, and the beat pulse never flashes: it is a gentle glow change even at fast tempos.

### Acceptance Examples

- AE1. **Covers R5, R7.** Given Dm87 v4 (124 BPM in the mockup; the real project's stated BPM in the app) playing from 0:20, when the playhead passes 0:23, the bass lane flares once, and the played waveform glow pulses about twice a second with every 4th pulse stronger.
- AE2. **Covers R5.** Given a project with no BPM playing, nothing pulses, but R6 and R8 still apply.
- AE3. **Covers R14.** Given Dm87 with v5 open, the dashed connector goes up from v5, across above v2 without touching it, and into the card.
- AE4. **Covers R17.** Given reduced motion is on, opening a project shows the tree fully drawn, pages switch instantly, and playback shows no pulse or glow changes.
- AE5. **Covers R15.** Given Replay history is playing v2's snippet, when the listener presses Pause in the player bar, the replay stops and no dot stays lit.

### Scope Boundaries

- Sound effects of any kind.
- Settings to adjust or turn off individual effects, beyond the system's reduced-motion setting.
- Changes to colours, fonts, layout or the waveform's glow style.
- Live audio analysis (R8 uses the saved outline).
- AI-generated images or sounds (project rule).

### Dependencies / Assumptions

- Page transitions use the browser's built-in support, which current Chrome, Edge, Safari and Firefox have. Planning confirms React Router's support for it in the installed version.
- Replay history's 5-second snippet length and its starting point (each version's start) are assumptions raburt3 can change.

### Outstanding Questions

**Resolved in planning**

- Which cards morph their title for R2: feed cards and My projects' project cards (KTD6).
- How the beat pulse stays in sync with the player engine, including after seeks and on slow devices (KTD1).
- Where the welcome hero's Dm87 outline comes from: a bundled copy (KTD11).

### Sources / Research

- Directional mockups raburt3 approved (machine-local, best effort; a missing mockup is not a blocker and this contract governs any disagreement): `.playwright-mcp/polish/motion.html` and `.playwright-mcp/polish/tree.html` in the main checkout (gitignored). Default settings: fade + title morph, 220ms, medium beat pulse, audio-reactive glow on, all effects on; tree option B.
- `client/src/index.css` (tokens, `--wave-*`), `client/src/projects/treeLayout.ts` and `VersionTree.tsx` (layout and leader), `client/src/projects/projectPage.css` (the one existing reduced-motion block).
- `client/src/components/Layout.tsx` (the logo, currently not a link), the player in `client/src/player/`, the waveform component and the stems mixer.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One music-motion driver, frame by frame, outside React state.** A `MusicMotion` component inside the signed-in `PlayerProvider` runs a `requestAnimationFrame` loop only while the player is playing. Each frame it reads `engine.position()` and computes the beat pulse, the logo scale and the loudness, then writes them as CSS variables (`--beat`, `--logo-beat`, `--loud`, `--wash`) onto a small set of registered elements. Reading the engine's position every frame keeps the pulse on the beat after seeks and on slow devices: nothing accumulates between frames. React re-renders would cost far more and `usePlayerPosition` only ticks every 250 ms. Writing to registered elements rather than `<html>` avoids a whole-document style recalculation each frame. Curves follow the approved mockup: pulse `0.7 * (1 - phase)^3 * (downbeat ? 1.25 : 0.8)`, logo scale `1 + 0.22 * (1 - phase)^4 * (downbeat ? 1.3 : 1)`, of which `--logo-beat` carries only the part added to 1, so every variable rests at 0, a downbeat on every 4th beat counted from 0:00 (R5, R12). Above 124 BPM both curves scale by `124 / bpm`, so every beat still pulses but faster tempos pulse more softly and the glow never strobes (R18).
- KTD2. **The tempo rides on `PlayerDetails` as an optional `bpm`.** The project page and the contribute page already build `PlayerDetails` from the project, so they add `project.bpm`. Recordings played from My projects carry none and do not pulse (AE2).
- KTD3. **The pulse is a second, softer copy of the played bars whose opacity follows `--beat`.** SVG filter attributes cannot read CSS variables (`Waveform.tsx` already notes this), but `opacity` can. The played group gets an id and a `<use>` of it sits underneath with a wider blur. Its opacity is `--beat` times a cap tuned on the real pages so the change reads as a glow, never a flash (R18). Waveforms the player does not hold draw no played bars, so only held waveforms pulse.
- KTD4. **Loudness comes from the saved outlines of what plays.** The player state already carries each part's outline, length and level. At the position, the driver takes the loudest audible part's amplitude (times its gain), as the approved mockup did, raises it to the mockup's power of 2.2 and eases it frame to frame so a 0.4 s outline step never jumps (R8). Summing the parts, as the bar's waveform does, saturates on Dm87's four loud stems and would leave the glow flat.
- KTD5. **Page transitions by wrapping `router.navigate` once.** `main.tsx` passes the data router through `withViewTransitions`, which turns on React Router's `viewTransition` option for navigations that change the pathname. It is skipped for search-only changes such as opening a version (`?v=`) and when reduced motion is on. Back and Forward get the transition too: React Router 7.18.5 replays it on a history step between two pages it transitioned between going forward. React Router 7.18.5 already falls back to an instant switch when `document.startViewTransition` is missing (R4). One wrapper replaces a `viewTransition` prop on every `Link`, `NavLink` and `navigate` call. The header and player bar get their own `view-transition-name` with no animation, so they stay still (R3).
- KTD6. **Title morph from feed cards and My projects' project cards.** Their title links set `view-transition-name: project-title` only while a transition to their own project runs (`useViewTransitionState`), so names stay unique. The project page's `h1` always carries the name. Because the project loads after the page mounts, the card links pass the title in navigation state and the project page's loading view shows the `h1` with it. Without that, the morph would have no target on the new page (R2).
- KTD7. **Reduced motion by construction.** All new keyframes, transitions, hover lifts and the spotlight live inside `@media (prefers-reduced-motion: no-preference)`. Every JavaScript loop (driver, growth, hero playhead, flares, transitions) checks the same query through one `prefersReducedMotion()` helper. The new playhead glow (today's playhead has none) is also off in the reduce branch, so the app looks as it does today (R17). The reduce branch also sets `animation: none` on the view-transition pseudo-elements, because React Router replays a transition on Back and Forward without going through the wrapper (KTD5).
- KTD8. **The tree's dashed connector becomes a computed curved route.** A pure `leaderPath(layout, version, card)` in `treeLayout.ts` returns the path. It rises from the top of the dot to the middle of the gap above its generation, curves onto a horizontal run, and ends in an S-curve into the card's left edge at a height inside the card. The gap sits half a `STEP` (57 px) from each row, beyond every 44 px dot tap area. The top row uses the top padding instead. Being pure, it can be tested against every dot of a real and a busy tree (R14, AE3).
- KTD9. **Tree growth with `pathLength="1"` dash animation.** Branches get `pathLength="1"` and draw from a dash offset of 1 to 0, and dots scale in on the inner `<i>`, each delayed by its place in version order. The step shrinks for big trees so the whole growth stays under about 2.5 s. A module-level set of project ids marks "first view in this visit" (R15).
- KTD10. **Replay history is a small controller over the existing engine.** It plays each version with the same request a version's Play would make, waits until the player reports `playing` for that key, then moves on after 5 s. Only the first snippet starts inside the Replay click, so that click also unlocks both playback paths (opens or resumes the shared AudioContext and blesses the shared `<audio>` element) through a new engine method; Safari then lets later snippets start from the timer. It stops when the player pauses, errors, closes or holds another key, and when the page unmounts. It clears the lit dot whenever it stops and pauses the player when it finishes (R15, AE5).
- KTD11. **The welcome hero draws a bundled outline.** The four Dm87 stems in raburt3's main checkout are measured once with ffmpeg through the shared outline accumulator (`server/src/scripts/backfillOutlines.ts`'s decoder) and combined point by point by taking the loudest stem, as the approved mockup did. Summing them the way `mixOutline` does saturates almost every point on these four loud stems and would draw a flat block. The resulting 344-character outline string and length are committed as a constant. The signed-out page then needs no network call and no public project (R13).
- KTD12. **Hover effects only where a real pointer hovers.** Lifts and the spotlight sit behind `(hover: hover) and (pointer: fine)` as well as the motion query. The spotlight is one delegated `pointermove` listener in the signed-in layout that sets `--mx`/`--my` on the card under the pointer (R9, R11).

### High-Level Technical Design

Music-driven effects, one frame:

```mermaid
flowchart TB
  E[Player engine: position and state.details.bpm] --> D[MusicMotion rAF loop, only while playing and motion allowed]
  O[Saved outlines and levels of the parts that play] --> D
  D -->|--beat| W[Held waveforms: pulse layer opacity]
  D -->|--logo-beat| L[Logo dot scale]
  D -->|--loud| B[Player bar top edge]
  D -->|--wash| H[Page wash behind main]
  D -->|stops| Z[All variables reset to 0]
```

Replay history:

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Loading: Replay history pressed, play version i
  Loading --> Snippet: player holds key i and is playing
  Snippet --> Loading: 5 s passed and a version is left, play version i+1
  Snippet --> Done: 5 s passed on the last version, pause player
  Loading --> Stopped: pause, error, close, another key, unmount
  Snippet --> Stopped: pause, error, close, another key, unmount
  Done --> Idle: lit dot cleared
  Stopped --> Idle: lit dot cleared
```

### Assumptions

- Feed cards and My projects' project cards are the cards that morph their title (R2). Other links switch with the plain fade.
- A seek that jumps over a stem's entry point does not flare. Only crossing it during playback does (R7, AE1).
- "First view in a visit" for R10 and R15 means since the page was loaded; a reload counts as a new visit.
- Replay history plays each version's default listening: its finished mix, else its stems at their saved balance, else its one mix. Versions without audio are skipped, and the demo project, which has no audio, shows no Replay button.
- Lifting cards applies to feed cards, My projects rows and existing clickable `.card` links. A feed card is already one big link: its title link's `::after` covers the card.

### Sequencing

U1 first, since the waveform, bar and logo work reads its variables. U2 and U3 follow. U4 comes after U3, which names the header and bar, and U8 after U2, which gives waveforms their motion. U5, U6 and U7 depend only on U1 and can go in any order. Browser verification closes the work.

---

## Implementation Units

### U1. Music-motion driver and shared motion helpers

- **Goal:** compute beat, logo scale and loudness each frame while playing and expose them as CSS variables.
- **Requirements:** R5, R8, R12, R17, R18.
- **Dependencies:** none.
- **Files:**
  - create `client/src/motion/beat.ts` with pure curves and loudness lookup, `client/src/motion/beat.test.ts`
  - create `client/src/motion/MusicMotion.tsx` (loop and wash element), `client/src/motion/beatTargets.ts` (element registry and ref hook), `client/src/motion/reducedMotion.ts`, `client/src/motion/replayAnimation.ts` (restarts a one-shot CSS animation class, for U2's flare and U5's pop), `client/src/motion/motion.css`
  - modify `client/src/player/engine.ts` (`PlayerDetails.bpm`), `client/src/projects/ProjectPage.tsx` and `client/src/projects/ContributePage.tsx` (pass `bpm`), `client/src/components/Layout.tsx` (render `MusicMotion`), `client/src/main.tsx` (import `motion.css`), `client/src/components/waveform.ts` (export `amplitude`)
- **Approach:** per KTD1–KTD4. The loop starts on the `playing` phase and stops, resetting every variable to 0, on any other phase or on unmount. It runs nowhere when reduced motion is on (KTD7).
- **Patterns to follow:** `usePrefersDark` in `Waveform.tsx` for the media-query hook; `PlayerBar.tsx`'s effect that adds a class to `<html>` for lifecycle cleanup.
- **Test scenarios:**
  - Covers AE1. At 124 BPM, the pulse at 0.000 s (a downbeat) is 0.875 and at 0.484 s (beat 2) is 0.56; it decays to near 0 just before the next beat.
  - Every 4th beat is the strong one, also when the position starts mid-song (20 s at 124 BPM).
  - At 248 BPM every beat still pulses, at half the 124 BPM peak.
  - Covers AE2. With no BPM, or a BPM of 0, the pulse and logo scale stay at rest while loudness still varies.
  - Loudness at a position interpolates between outline points, follows the loudest audible part, ignores muted parts, and is 0 for silence.
  - The driver writes variables on registered elements while the fake engine plays and resets them to 0 when it pauses.
  - With reduced motion emulated, the driver never schedules a frame.
- **Verification:** unit tests pass. In the browser, a playing project with a BPM moves `--beat` on the logo dot every beat.

### U2. Waveform motion: sweep-in, playhead glow, beat pulse, entrance flare

- **Goal:** waveforms sweep in, glow at the playhead, pulse on the beat when held, and mixer lanes flare when a stem comes in.
- **Requirements:** R5, R6, R7, R17, R18. Covers AE1.
- **Dependencies:** U1.
- **Files:** modify `client/src/components/Waveform.tsx`, `client/src/components/HeldWaveform.tsx`, `client/src/components/waveform.css`; test `client/src/components/Waveform.test.tsx`.
- **Approach:**
  1. Sweep: a clip-path keyframe on the lane's SVG on mount, left to right, about 700 ms.
  2. Glow: the playhead uses the existing glow filter; the reduce branch sets `filter: none`.
  3. Pulse: the played group gets an id; a `<use>` of it with a wider blur sits underneath, its opacity bound to `--beat` (KTD3). The lane registers as a beat target.
  4. Flare: `HeldWaveform` passes `playing`. When the position crosses the "quiet until" time forward by less than 1.5 s while playing, the lane replays a one-shot flare class through `replayAnimation`.
- **Patterns to follow:** the existing `filterId`/`gradientId` per-instance ids in `Waveform.tsx`.
- **Test scenarios:**
  - Covers AE1. A playing lane with "quiet until 0:23" gets the flare class when the position moves from 22.8 s to 23.1 s.
  - No flare when the position jumps from 10 s to 30 s (a seek), or when not playing.
  - No flare on lanes without a quiet label: compact lanes, the player bar.
  - The pulse layer references the played group's id, and the played group exists only when there are played bars.
- **Verification:** in the browser, the Dm87 seed's bass lane flares once when playback passes its entry, and played bars glow on the beat in light and dark.

### U3. Player bar arrival, play/pause morph, loudness edge, page wash and living logo

- **Goal:** the bar slides up on the visit's first play, its icon morphs, its top edge and the page wash follow loudness, and the logo pulses and links to the feed.
- **Requirements:** R3, R8, R10, R12, R17.
- **Dependencies:** U1.
- **Files:** modify `client/src/player/PlayerBar.tsx`, `client/src/player/playerBar.css`, `client/src/components/Layout.tsx`, `client/src/index.css` (logo link styles); tests `client/src/player/PlayerBar.test.tsx`, `client/src/App.test.tsx`.
- **Approach:**
  1. A module flag marks the first arrival per page load, so the bar gets the rise class only once.
  2. The play button stacks both existing Noun Project icons and cross-fades with a small rotate and scale. No new artwork.
  3. A `::before` gradient edge reads `--loud`. `MusicMotion` renders the fixed wash behind `main`. The bar registers as a beat target.
  4. The logo becomes `<Link to="/" className="app-name">`; its dot registers as a beat target and scales by `1 + --logo-beat`, so it keeps its size at rest.
  5. The header and bar get `view-transition-name`s for U4.
- **Test scenarios:**
  - The logo is a link named "Exquisite Chorus" pointing to `/`, and following it shows the feed.
  - The first bar that appears has the arrival class; after closing and playing again in the same visit it does not.
  - The play button keeps its accessible name ("Pause Dm87 v4" / "Play Dm87 v4") with both icons present.
- **Verification:** in the browser the bar rises once, the edge brightens on loud passages, and the logo pulses at the project's tempo and sits still when nothing plays.

### U4. Page transitions and title morph

- **Goal:** pages fade and rise into each other, and a project's title morphs from its card into the project page.
- **Requirements:** R1, R2, R3, R4, R17.
- **Dependencies:** U3 (names on the header and bar).
- **Files:**
  - create `client/src/motion/viewTransitions.ts`, `client/src/motion/viewTransitions.test.ts`
  - modify `client/src/main.tsx`, `client/src/motion/motion.css`, `client/src/feed/FeedPage.tsx`, `client/src/my/MyProjectsPage.tsx`, `client/src/projects/ProjectPage.tsx`, `client/src/projects/projectRoutes.tsx` if the title must pass through
  - tests `client/src/feed/FeedPage.test.tsx`, `client/src/projects/ProjectPage.test.tsx`
- **Approach:** per KTD5 and KTD6. Root keyframes copy the mockup: old page out over 220 ms to opacity 0 and up 6 px, new page in from 10 px below; the title group animates over 1.4 times that.
- **Test scenarios:**
  - A pathname change navigates with `viewTransition: true`.
  - `?v=4` on the same path, and any navigation under reduced motion, go without it.
  - An explicit `viewTransition: false` from a caller is kept.
  - Opening a project from a feed card passes its title, and the project page's loading view shows that title in its `h1` before the project loads.
  - Without passed state, the loading view shows no `h1` and announces loading.
- **Verification:** in Chrome the feed-to-project switch fades with the title gliding into the header, while the top bar and player bar stay still. With reduced motion emulated, the switch is instant.

### U5. Micro-interactions and card spotlight

- **Goal:** buttons and cards lift and settle, skill tiles pop when ticked, and cards glow under the pointer.
- **Requirements:** R9, R11, R17.
- **Dependencies:** U1 (`motion.css`, reduced-motion helper).
- **Files:**
  - modify `client/src/motion/motion.css`, `client/src/components/Layout.tsx` (spotlight listener), `client/src/components/SkillPicker.tsx`
  - test `client/src/components/SkillPicker.test.tsx`
- **Approach:** per KTD12. Ticking adds a one-shot `pop` class to the tile; unticking and initial render do not. The spotlight paints a `radial-gradient` with 9% accent under the pointer on top of `--surface`.
- **Test scenarios:**
  - Ticking a tile gives that tile the pop class; unticking does not; already-ticked tiles on first render have none.
  - The spotlight listener sets `--mx`/`--my` on the `.card` under a mouse pointer and ignores touch pointers.
- **Verification:** in the browser, hover lifts on desktop only and the press settles. At 390px with touch emulation nothing lifts.

### U6. Loading placeholders, Exquisite sheen and the send moment

- **Goal:** lists show shimmering placeholder cards with an accessible loading announcement, the badge carries a sheen, and a sent version lands with a small moment.
- **Requirements:** R16, R17.
- **Dependencies:** U1 (`motion.css`).
- **Files:**
  - create `client/src/components/Skeleton.tsx`, `client/src/components/Skeleton.test.tsx`
  - modify `client/src/feed/FeedPage.tsx`, `client/src/my/MyProjectsPage.tsx` (`SectionBody`), `client/src/friends/FriendsPage.tsx`, `client/src/projects/ProjectPage.tsx` (loading view), `client/src/motion/motion.css`, `client/src/projects/contributePage.css`
- **Approach:** `Skeleton` renders `role="status"` with the existing loading text, visually hidden, plus `aria-hidden` placeholder cards in `.card` styling. Existing tests that find "Loading projects…" by role and name keep passing. The sheen is an `::after` gradient on `.badge.exquisite`. The send moment is the existing `done-mark` landing with a ripple ring.
- **Test scenarios:**
  - `Skeleton` exposes one status with the given text and hides the placeholder cards from assistive technology.
  - The feed, each My projects section and Friends show it while loading and drop it once loaded.
- **Verification:** shimmer and sheen read correctly in light and dark, and are static under reduced motion.

### U7. Version tree: curved connector, growth and Replay history

- **Goal:** the open card's dashed connector routes through the gap between generations, the tree grows on first view, and Replay history plays the versions in order.
- **Requirements:** R14, R15, R17. Covers AE3, AE5.
- **Dependencies:** U1 (motion helpers).
- **Files:**
  - modify `client/src/projects/treeLayout.ts`, `client/src/projects/VersionTree.tsx`, `client/src/projects/projectPage.css`, `client/src/projects/ProjectPage.tsx`, `client/src/player/engine.ts` (the unlock method, tested in `client/src/player/engine.test.ts`)
  - create `client/src/projects/replayHistory.ts`
  - tests `client/src/projects/treeLayout.test.ts`, `client/src/projects/VersionTree.test.tsx`, `client/src/projects/replayHistory.test.ts`
- **Approach:**
  1. Connector per KTD8. `VersionTree` passes the measured card box.
  2. Growth per KTD9, keyed by the project id passed from `ProjectPage`, only in tree view and with motion allowed.
  3. Replay per KTD10. `ProjectPage` builds each version's play request (file, or stems mix at saved balance) and keys, sharing `playOne`'s logic. `VersionTree` shows "Replay history" / "Stop replay" in its head and gives the playing version's dot a `replay` class.
- **Execution note:** write `leaderPath`'s clearance test first against the Dm87 shape, since AE3 is the failure raburt3 saw.
- **Test scenarios:**
  - Covers AE3. Dm87's tree (v1 root; v2 and v5 on v1; v4 on v2), v5 open, card at the stage's right: every sampled point of the connector stays at least 22 px from v1, v2 and v4.
  - On an 8-version tree, for every open version, the connector clears every other dot by 22 px and ends on the card's left edge within the card's height.
  - The connector from a top-row dot stays inside the stage (y ≥ 0).
  - Growth: the first render for a project id marks the tree as growing with delays in version order; a second mount for the same id does not.
  - Replay plays versions in version order, each after the previous one has played 5 s, then pauses and clears the lit version.
  - Covers AE5. While v2's snippet plays, a pause on the engine stops the replay and clears the lit version; no later version starts.
  - Playing another key, closing the player, or an error during a snippet stops the replay; unmounting the page stops it too.
  - Pressing Replay history calls the engine's unlock before the first snippet starts.
- **Verification:** on the seeded Dm87, opening v5 shows the curve passing above v2. Replay lights each dot while the bar plays its snippet, and pausing from the bar ends it.

### U8. Welcome hero waveform

- **Goal:** the signed-out welcome page shows a looping waveform drawn from the real Dm87 outline.
- **Requirements:** R13, R17.
- **Dependencies:** U2 (waveform sweep and glow).
- **Files:**
  - create `client/src/welcome/dm87Outline.ts`
  - modify `client/src/welcome/WelcomePage.tsx`, `client/src/welcome/welcomePage.css`, `client/src/components/Waveform.tsx` (a decorative mode with no slider role and no tab stop)
  - test `client/src/welcome/WelcomePage.test.tsx`
- **Approach:** per KTD11. The outline is generated once with a scratch script (not committed) and the constant's comment says how. The playhead loops by frame and rests at a fixed point under reduced motion.
- **Test scenarios:**
  - The welcome page renders the hero hidden from assistive technology, with no slider and no extra tab stop.
  - The bundled outline is a valid outline (`isOutline`) and its length is positive.
- **Verification:** the hero loops smoothly on desktop and at 390px, in light and dark.

---

## Verification Contract

| Gate | Command or check | Proves |
|---|---|---|
| Types | `npm run typecheck` | all workspaces compile |
| Lint | `npm run lint` | oxlint clean |
| Tests | `npm test` | server and client suites, including every new or changed test named in U1–U8 |
| Build | `npm run build` | client bundle and server build |
| Browser | local app on mongodb-memory-server with stubbed S3 per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`, seeded projects with a BPM, audio cut from raburt3's `Dm87 stems/` | every R1–R18 on real pages in light and dark, at desktop width and 390px, and with reduced motion emulated; screenshots kept; effects that only read in motion are named in the PR |

No request goes to the production site. Safari's gesture rules (KTD10's unlock) cannot be checked in the local Chromium; the PR names that for raburt3 to try on a phone.

---

## Definition of Done

- Every unit's test scenarios exist and pass, and every gate in the Verification Contract passes.
- AE1–AE5 are each shown in the browser check or a test.
- Reduced motion leaves the app as it looks today apart from the logo link and the connector's shape (R17).
- No new image or sound asset; the play/pause morph reuses the existing icons.
- No dead or experimental code from abandoned approaches is left in the diff, and `llm_logs_raburt3*.csv` stay out of the PR.
