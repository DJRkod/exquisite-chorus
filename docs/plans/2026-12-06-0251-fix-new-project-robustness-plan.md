---
title: New Project keeps its work and publishes once - Plan
type: fix
date: 2026-12-06
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# New Project keeps its work and publishes once - Plan

## Goal Capsule

- **Objective:** Someone starting a project never loses what they typed to a Back, Forward or refresh, never publishes the same project twice, and sees the BPM that will actually be saved.
- **Product authority:** raburt3, 2026-12-06 session staging the review issues (#52, and the double-submit and BPM items of #56). The other wave-1 lanes and the rest of #56 are not active scope.
- **Open blockers:** none.
- **Means:** the three steps become URL entries in a data router, typed details live in tab-scoped storage, a router blocker plus `beforeunload` guard leaving, a synchronous in-flight guard wraps Publish, and BPM is read as text (KTD1 to KTD7).
- **Execution profile:** one pull request from a feature branch, per CLAUDE.md. Client only: no server, shared-type or stored-data change.
- **Stop conditions:** stop and ask if moving to a data router breaks a page outside New Project in a way the units below do not cover, or if any requirement turns out to need a server change.
- **Who finishes:** the implementing agent builds, tests and opens the PR. raburt3 merges.

---

## Product Contract

### Summary

New Project's three steps become real browser history, so Back and Forward move between them. Typed details are kept in the tab and restored after a refresh; only the audio file has to be picked again. Leaving with unsaved work asks first. Publishing happens once per click, and BPM input the browser can't read is reported instead of dropped.

### Key Decisions

- **Keep details and warn on leaving.** Governs R2, R3. (session-settled: user-approved — chosen over warning only and over keeping details without a warning)

### Requirements

**Navigation and refresh**

- R1. Back and Forward move between the three steps without losing anything entered. Back from step 1 leaves the page, with R3's warning if there is unsaved work.
- R2. Typed details (title, description, BPM, key, genres, moods and their descriptions, needs, sliders, note to contributors) are kept for the browser tab and restored after a refresh. The picked audio file can't survive a refresh; the page says it must be picked again.
- R3. Leaving the page or closing the tab with unsaved work asks for confirmation. Publishing successfully, or starting over, clears the saved details and the warning.

**Publishing once**

- R4. One project is created per publish, however fast the button is clicked.
- R5. If publishing fails after the upload, retrying never uploads the audio again or creates a second project (as today).

**BPM**

- R6. BPM text the browser can't read as a number (for example `1e` or `-`) shows the BPM error instead of being silently dropped.
- R7. The review step shows the number that will be saved (for example 100 for `1e2`).

### Acceptance Examples

- AE1. Covers R1. On step 2 with details typed, Back returns to step 1 with the file still picked; Forward returns to step 2 with the details.
- AE2. Covers R2. Refresh on step 2: the details come back and the page asks for the audio file again.
- AE3. Covers R3. Navigating to the feed with unsaved details asks first; after publishing, it doesn't.
- AE4. Covers R4. Two very fast clicks on Publish create one project.
- AE5. Covers R6, R7. Typing `1e` shows the BPM error; typing `1e2` reviews as BPM 100.

### Scope Boundaries

- The other #56 items (invisible titles, emoji length, the bad-id page, the 409 race message) are wave 2.
- Contribute's own history and refresh behaviour is not included.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers #52 and part of #56 only. The rest is the current understanding, not a committed roadmap.

- Branch-needs lane: changes how New Project's needs become version 1's needs; whichever merges second resolves the overlap.
- Rest of #56 and #57: wave 2.

---

## Planning Contract

Product Contract preservation: Product Contract unchanged.

### Key Technical Decisions

- KTD1. **Switch the app to a data router, keeping `App`'s route tree as it is.** R3 has to catch in-app navigation (AE3), and React Router's `useBlocker` only works under a data router. Today `client/src/main.tsx` uses `BrowserRouter` and `client/src/test/renderApp.tsx` uses `MemoryRouter`. Both move to a router built from one catch-all route whose element is `App`; `App`'s nested `<Routes>` keep working as descendant routes, so no page's routing changes. The test harness also returns the router, so tests can go Back and Forward. The rejected alternative was intercepting clicks on header links by hand: it misses every other link and every `navigate` call, so it could not keep R3's promise.
- KTD2. **The step lives in the URL as `?step=details` or `?step=review`; step 1 is bare `/projects/new`.** Moving forward (Continue, Review) pushes an entry, so browser Back and Forward walk the steps (R1). The page stays mounted across these entries because only the search string changes, so the picked file and the details stay in memory (AE1). The on-page Back and Edit buttons go back one history entry when the page itself pushed the current step, and otherwise replace with the earlier step, so history does not grow loops. A step the page cannot show is corrected with a replace: details or review with no file falls to step 1, and review with details that no longer validate falls to details with the errors shown. `location.state` was the rejected alternative; the search string matches how `ProjectPage` already keeps its view in the URL (`useSearchParams`), and is easy to assert in tests.
- KTD3. **Typed details are saved to `sessionStorage` under one key that names the signed-in user and a shape version.** `sessionStorage` is per tab and survives a refresh, which is exactly R2's lifetime. The draft holds the `Details` object only; the file, recording id and upload resume point are not saved, because a `File` cannot be stored and a re-picked file needs a fresh upload. Keying by user id stops a draft leaking to a different account that signs in on the same tab. Reading is defensive: unparsable JSON, a different shape version or a missing field gives the empty form, never a crash. `localStorage` was rejected because R2 says the details are kept for the tab, not across tabs or days.
- KTD4. **After a refresh the page opens on step 1 with the restored details and a notice to pick the audio file again.** The URL is replaced to bare `/projects/new`. The same notice shows whenever the page opens with a restored draft and no file, including a later visit after a confirmed leave. Continue then goes to step 2 with the restored details (AE2). Opening step 2 without a file was rejected because Review and Publish both need the file, so the user would hit a dead end one step later.
- KTD5. **Leaving is guarded twice: `useBlocker` for in-app navigation and `beforeunload` for refresh, close and typed URLs.** Both are active only while there is unsaved work: a picked file, or details that differ from the empty form. The blocker asks only when the pathname changes, so moving between the steps never asks, and asks with `window.confirm`, the app's existing confirmation pattern (`client/src/my/MyProjectsPage.tsx`, `TagPicker`, `LevelSliders`). It never blocks the redirect to `/signin` that `RequireAuth` makes after sign-out, so signing out is not trapped; the user-keyed draft (KTD3) is still there when they sign back in. A successful publish and Start over clear the draft and the file before navigating, so neither asks (R3). OK on the leave prompt keeps the draft, since R3 names only those two as clearing it, so the details come back on the next visit in this tab; the prompt's wording says the details stay and the file will need picking again.
- KTD6. **Publish takes a synchronous in-flight lock (a ref), checked and set before the first `await`.** Today's `busy` flag comes from React state, so two clicks in the same frame both see it false and each starts its own upload and create (R4). The lock is released when the attempt settles, so Retry and the in-page re-sign-in (`ReauthForm` calls the same handler) still work. No server change: `claimRecording` in `server/src/projects/routes.ts` already lets a confirmed recording belong to only one project and rolls back a second create, so once the client sends one upload, a duplicate project cannot be stored. The confusing 409 message a lost-response retry would show is the wave-2 "409 race message" item in Scope Boundaries.
- KTD7. **BPM becomes a text input with `inputMode="numeric"`, parsed with `Number`.** A `type="number"` input reports an empty value for text it cannot parse (`1e`, `-`), which is why the error is skipped today, and jsdom cannot reproduce the browser's `validity.badInput`, so a fix built on it could not be tested here. With a text input the raw text reaches validation: `Number` gives `NaN` for `1e` and `-`, which fails the existing whole-number check (R6), and 100 for `1e2`. The review row and the request both use the parsed number, so they show and send the same value (R7). Phone users still get a numeric keypad. The cost is losing the native spinner arrows.

### High-Level Technical Design

Which step shows, from the URL and what the page holds:

```mermaid
stateDiagram-v2
  [*] --> Track: /projects/new
  Track --> Details: Continue (push ?step=details)
  Details --> Review: Review, details valid (push ?step=review)
  Review --> Details: Edit or browser Back
  Details --> Track: Back button or browser Back
  Review --> Published: publish succeeds (replace ?step=published, draft and file cleared)
  Published --> Track: Start another project, or browser Back (no file, falls to step 1)
  Details --> Track: no file in memory (refresh or direct link), replace, and show the re-pick notice if a draft was restored
  Review --> Details: details no longer valid, replace and show errors
```

When the page lets a navigation through:

```mermaid
flowchart TB
  N[navigation requested] --> U{unsaved work: file picked or details not empty?}
  U -->|no| Go[navigate]
  U -->|yes| P{leaves /projects/new?}
  P -->|no, step change| Go
  P -->|yes| S{redirect to /signin after sign-out?}
  S -->|yes| Go
  S -->|no| C{window.confirm}
  C -->|OK| Go
  C -->|Cancel| Stay[stay, nothing lost]
  R[refresh, close or typed URL] --> U2{unsaved work?}
  U2 -->|yes| B[browser's own leave prompt via beforeunload]
  U2 -->|no| Leave[leave]
```

### Assumptions

These are unconfirmed bets made in pipeline mode. raburt3 has not reviewed them.

- A picked file with nothing typed counts as unsaved work for R3, since picking the file is the first thing the user did.
- The re-pick notice after a refresh reads roughly "Your details are kept. Pick the audio file again to continue." Exact wording is the implementer's call.
- After publishing, browser Back lands on an empty step 1, not on the published screen or the old details.
- Losing the BPM spinner arrows (KTD7) is acceptable.
- A refresh after the upload succeeded but before the project was created uploads the re-picked file again. R5 covers retrying on the page, not across a refresh, and the earlier recording stays in the user's recordings.

### Sequencing

U1 (data router) comes first: U2's history tests need the router handle and U4's blocker needs the data router. U3 builds on U2's step handling for the refresh landing. U4 needs U3's notion of unsaved work. U5 and U6 are independent of the rest and of each other. Everything ships in one PR.

### Risks & Dependencies

- **Data router side effects:** every page test goes through `renderApp`, so U1 changes the harness for about ten test files. A data router runs navigation through its own state and can flush updates in a different order than `MemoryRouter`. Mitigation: U1 lands alone first with the whole client suite green before any New Project change.
- **Branch-needs lane overlap:** that lane changes how New Project's needs become version 1's needs, so it edits `Details.needs`, `needNotes` and `toRequest` in `client/src/projects/NewProjectPage.tsx` and its test. This plan touches the same file for steps, the draft and BPM, and the saved draft (KTD3) stores `needs` and `needNotes`. Whichever PR merges second resolves the conflict and keeps both changes, per CLAUDE.md, and bumps the draft's shape version if the needs shape changed.
- **Browser prompt text:** browsers show their own fixed wording for `beforeunload` and ignore custom text. Tests can only assert that the event was cancelled, so the real-browser check covers the prompt itself.

---

## Implementation Units

### U1. Data router for the app and the test harness

- **Goal:** the app and its tests run under a data router with unchanged routes, and tests can move through history.
- **Requirements:** enables R1 and R3 (KTD1).
- **Dependencies:** none.
- **Files:** `client/src/main.tsx`, `client/src/test/renderApp.tsx`, `client/src/App.test.tsx`.
- **Approach:**
  1. In `main.tsx`, build a browser data router with one catch-all route rendering `App`, and render it with `RouterProvider` inside `StrictMode`.
  2. In `renderApp.tsx`, build a memory data router the same way with the given starting route, keep rendering the `Address` probe, and return the router with the rest of the result.
  3. Leave `App.tsx` and every page untouched.
- **Patterns to follow:** the current `renderApp` return shape (`{ ...view, ...api }`), extended rather than replaced.
- **Test scenarios:**
  - The existing client suite passes unchanged apart from the harness.
  - In `App.test.tsx`: start at `/`, follow the "Start a project" link, go back through the returned router, and the address probe shows `/` again.
- **Verification:** the whole client suite and typecheck pass, and the dev app loads every route as before.

### U2. The three steps as history entries

- **Goal:** Back and Forward move between the steps, and the on-page buttons do not leave loops in history.
- **Requirements:** R1, AE1 (KTD2).
- **Dependencies:** U1.
- **Files:** `client/src/projects/NewProjectPage.tsx`, `client/src/projects/NewProjectPage.test.tsx`.
- **Approach:**
  1. Derive the shown step from the `step` search param, with the corrections KTD2 lists.
  2. Continue and Review push the next step. The on-page Back and Edit buttons go back, or replace when the page did not push the current entry.
  3. On success, replace with `?step=published`. The published screen shows only while the page holds the published project.
  4. Keep the focus-to-heading effect keyed on the shown step.
- **Patterns to follow:** `useSearchParams` in `client/src/projects/ProjectPage.tsx`.
- **Test scenarios:**
  - Covers AE1. Pick a file, Continue, type a title, browser Back: step 1 shows the file still picked. Browser Forward: step 2 shows the typed title.
  - From review, browser Back shows step 2 with every field kept, and the address is `/projects/new?step=details`.
  - Starting at `/projects/new?step=review` with nothing in memory shows step 1, and the address is bare `/projects/new`.
  - Go Back from review to details, clear the title, browser Forward: step 2 stays with the title error shown.
  - The on-page Back from step 2 and Edit from review leave the address one entry back, so a following browser Back leaves the page rather than repeating a step.
  - After publishing, browser Back shows an empty step 1, and Publish is not reachable again.
  - The existing "keeps the details when going back and forth between steps" test still passes.
- **Verification:** AE1 holds in the test, and no step change adds more than one history entry.

### U3. Keep the details for the tab and restore them after a refresh

- **Goal:** typed details survive a refresh, and the page asks for the file again.
- **Requirements:** R2, AE2 (KTD3, KTD4).
- **Dependencies:** U2.
- **Files:** `client/src/projects/newProjectDraft.ts` (new), `client/src/projects/newProjectDraft.test.ts` (new), `client/src/projects/NewProjectPage.tsx`, `client/src/projects/NewProjectPage.test.tsx`.
- **Approach:**
  1. A small module reads, writes and clears the draft for a user id. It owns the key, the shape version and the defensive parse.
  2. The page seeds its details from the draft on mount and writes the draft whenever the details change.
  3. When the page mounts with a restored draft and no file, it shows step 1 with the re-pick notice, replacing the URL if it was on a later step (KTD4). Picking a file clears the notice.
  4. A successful publish and Start over clear the draft.
- **Patterns to follow:** `client/src/test/setup.ts` already clears `sessionStorage` after each test, so tests start clean.
- **Test scenarios:**
  - Covers AE2. Fill step 2, unmount, render the app again at `/projects/new?step=details`: step 1 shows the re-pick notice, and after picking a file and Continue every field from title to the note to contributors is back, including genres, moods, their descriptions, needs and their notes, and the sliders.
  - A draft saved for user u1 is not shown when user u2 is signed in.
  - Unparsable JSON, an older shape version, or a draft missing a field each give the empty form without an error.
  - After publishing, rendering the page again shows an empty form.
  - After Start over, rendering the page again shows an empty form.
- **Verification:** AE2 holds in the test, and a draft is never visible to another user.

### U4. Ask before leaving with unsaved work

- **Goal:** leaving the page with unsaved work asks first, and nothing asks after publishing or starting over.
- **Requirements:** R3, R1 (Back from step 1), AE3 (KTD5).
- **Dependencies:** U1, U3.
- **Files:** `client/src/projects/NewProjectPage.tsx`, `client/src/projects/NewProjectPage.test.tsx`.
- **Approach:**
  1. Compute unsaved work from the file and the details (see Assumptions).
  2. Register a blocker with the rule KTD5 states, and answer a blocked navigation with `window.confirm`: proceed on OK, reset on Cancel.
  3. While there is unsaved work, add a `beforeunload` listener that cancels the event, and remove it otherwise and on unmount.
- **Patterns to follow:** the `vi.spyOn(window, 'confirm')` stubs in `client/src/my/MyProjectsPage.test.tsx`.
- **Test scenarios:**
  - Covers AE3. With a title typed, clicking the header's Feed link asks. Cancel keeps step 2 with the title. OK shows the feed.
  - Covers AE3. After publishing, clicking the Feed link does not ask.
  - With nothing picked or typed, the Feed link does not ask.
  - Moving between the steps with unsaved work never asks.
  - With a file picked on step 1, browser Back to the previous page asks (R1).
  - With unsaved work, a dispatched cancelable `beforeunload` event comes back cancelled. With none, it does not.
  - After Start over, the Feed link does not ask.
  - After OK on the leave prompt, following "Start a project" again shows step 1 with the re-pick notice, and Continue shows the typed details.
  - Signing out from the header with unsaved work reaches the sign-in page without asking.
- **Verification:** AE3 holds in the test, and no prompt appears on any step change or after publish.

### U5. One project per publish

- **Goal:** however fast Publish is clicked, one upload and one create happen.
- **Requirements:** R4, R5, AE4 (KTD6).
- **Dependencies:** none.
- **Files:** `client/src/projects/NewProjectPage.tsx`, `client/src/projects/NewProjectPage.test.tsx`.
- **Approach:**
  1. Check and set the in-flight ref at the top of the publish handler, before any `await`, and release it in a `finally`.
  2. Leave the recording-id and resume-point refs as they are, so R5's retry behavior is unchanged.
- **Patterns to follow:** the existing `recordingId` and `resumeFrom` refs in the same component.
- **Test scenarios:**
  - Covers AE4. Two clicks on Publish dispatched before React re-renders (for example, both native clicks inside one `act` call) send one `POST /api/recordings`, one confirm and one `POST /api/projects`, and the published screen shows. Two separate `fireEvent.click` calls do not prove this, because each flushes a re-render that disables the button; confirm the test fails without the lock.
  - Two clicks on Retry after a failed create, dispatched the same way, send one more `POST /api/projects` and no new upload.
  - The existing retry, S3-refusal and re-sign-in tests still pass.
- **Verification:** AE4 holds in the test, and R5's existing tests are unchanged and green.

### U6. Read BPM as text

- **Goal:** unreadable BPM shows the error, and the review shows the number that will be saved.
- **Requirements:** R6, R7, AE5 (KTD7).
- **Dependencies:** none.
- **Files:** `client/src/projects/NewProjectPage.tsx`, `client/src/projects/NewProjectPage.test.tsx`.
- **Approach:**
  1. Change the BPM input to a text input with a numeric input mode, keeping its label, error wiring and `BPM_INVALID` message.
  2. Validate the trimmed text with the existing whole-number range check.
  3. Show the parsed number on the review row and send the same number.
- **Patterns to follow:** the existing `validate` and `toRequest` in the same file.
- **Test scenarios:**
  - Covers AE5. Typing `1e` and pressing Review shows `BPM_INVALID` and stays on step 2.
  - Typing `-` shows `BPM_INVALID`.
  - Covers AE5. Typing `1e2` reviews as BPM 100, and the create request carries `bpm: 100`.
  - Typing ` 92 ` reviews as 92.
  - An empty BPM is still optional and is left out of the request.
  - The existing range test (below 20, above 400, decimals) still passes.
- **Verification:** AE5 holds in the test.

---

## Verification Contract

| Gate | Command or check | Proves |
|---|---|---|
| Types | `npm run typecheck` (root, all workspaces) | The router change and new draft module type-check |
| Lint | `npm run lint` | oxlint is clean |
| Client tests | `npm run test -w client` | U1 to U6 in jsdom, and that every other page still works under the data router |
| Server tests | `npm run test -w server` | Unchanged and still green; no server file is touched |
| Real-browser check | Run locally per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`, never against production | Browser Back and Forward walk the steps; refresh on step 2 restores details and asks for the file; the browser's own prompt appears on refresh and tab close with unsaved work and not after publishing; typing `1e` in BPM shows the error on desktop and the phone keypad is numeric |

---

## Definition of Done

- Every R1 to R7 and AE1 to AE5 is covered by a passing test named in U1 to U6, apart from the browser's own `beforeunload` prompt and the phone keypad, which the real-browser check covers.
- All gates in the Verification Contract pass, and the real-browser check ran locally.
- No server, shared-type or stored-data change is in the diff.
- `TagPicker`, `LevelSliders` and `SkillPicker` are unchanged; the draft restores their values through their existing props.
- Plan IDs (R, U, AE, KTD numbers) appear nowhere in code, comments or test names.
- `llm_logs_raburt3.csv` and other teammates' files are untouched, and the diff holds no reformatting outside the files listed in the units.
- Code from abandoned attempts is removed from the diff before the PR opens.
- The work ships as one PR from a feature branch, and raburt3 merges it.

---

## Deferred / Open Questions

These are review items left for the author. They do not block implementation.

### From 2026-12-06 review

- **Browser Back during an in-flight publish can hide its progress and failure** — U2. The three steps as history entries (P2, design-lens, confidence 75)

  The on-page Edit and Publish buttons are disabled while publishing, but browser Back now moves to the details step mid-upload. The progress and any failure message render only on the review step, so a failure would happen off-screen, and pressing Review again resets the publish state to idle while the attempt may still be running. Proposed change: keep the publish state across step changes (Review does not reset it while an attempt is in flight, and the review step shows its progress or error when the user returns), with a test that goes Back during a pending publish, returns, and sees the status or the error with Retry. Holding the page on the review step until the attempt settles is the alternative, but it narrows browser Back during publishing.
