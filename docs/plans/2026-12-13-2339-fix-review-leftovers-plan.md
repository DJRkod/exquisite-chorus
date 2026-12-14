---
title: Review Leftovers Cleanup - Plan
type: fix
date: 2026-12-13
topic: review-leftovers
artifact_contract: ce-unified-plan/v1
product_contract_source: docs/plans/2026-12-13-2335-feat-remaining-work-staging-plan.md
execution: code
---

# Review Leftovers Cleanup - Plan

## Goal Capsule

- **Objective:** The player never claims to play while it is silent, long listening sessions don't pile up audio nodes, a big Download all can be stopped and doesn't need the whole zip in memory where the browser allows it, and the review gaps from #98, #104 and #107 are pinned by tests.
- **Means:** One cleanup pull request (Track B of the staging plan): two engine bug fixes, a streaming zip writer with a cancel, one shared waveform wrapper, one moved helper, and the missing tests.
- **Product authority:** raburt3. Requirements R7 and R8 come from `docs/plans/2026-12-13-2335-feat-remaining-work-staging-plan.md`; exact item wording comes from the residual checklists in the bodies of PRs #98, #104 and #107.
- **Open blockers:** none.
- **Execution profile:** one PR on `fix/review-leftovers`, units U1-U8. Not merged by the agent.
- **Stop conditions:** stop and ask if streaming the zip needs a new dependency or a service worker, if a fix would change behavior beyond the bug it closes (R8), or if work would touch server host handling, `.github/workflows` or `docs/setup.md` (Track A owns those).
- **Who finishes:** the implementing agent builds, verifies (including a local browser check with clips cut from raburt3's Dm87 stems) and opens the PR; raburt3 reviews and merges.

---

## Product Contract

Carried from Track B of the staging plan. Product Contract unchanged; R7 is split into its listed items below only for traceability.

### Requirements

- R7. One pull request closes the review leftovers:
  - R7a. iOS resume reports Pause while the audio context stays suspended (#104).
  - R7b. Per-track audio nodes are never released (#104).
  - R7c. Download all holds every file in memory and can't be cancelled (#98).
  - R7d. Test gaps from #98: claiming another user's recording through the new send paths; play permission when a kept stem's earliest version is published and a later one isn't; Safari's unlock clip ending while a finished-mix play is pending.
  - R7e. Test gaps from #107: contribute and My projects passing outlines through; seeking from a paused card; `mixOutline` with a single muted part.
  - R7f. The near-duplicate mixer-lane and card waveform wrappers become one component (#107).
  - R7g. `gainOf` moves next to `DEFAULT_LEVEL` in `client/src/recordings/mixer.ts` (#107).
- R8. Behavior is unchanged except where an item above is a bug fix.

### Scope Boundaries

- No cap on stems per version (ruled out in `docs/plans/2026-12-13-0434-feat-stems-plan.md`).
- No testing on a real Apple device; the iOS fix is proven with the fake context only.
- No new dependency and no service worker for downloads.
- Not touched: server config and host handling, `.github/workflows`, `docs/setup.md` (Track A, in parallel).
- The #104 item "toggle logic repeated in three pages" was closed by #107 (`client/src/player/heldControls.ts`); the "Save balance after closing the bar" item was fixed in #107. Neither is reopened.
- `--apply` not being transactional (#98) is a script-run risk for raburt3's one-off conversion, already run; not in R7.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Resume awaits the context before saying Play.** `resume()` on a mix whose context isn't running calls `ctx.resume()` synchronously inside the click (the gesture Safari needs), shows `loading`, and starts the sources and shows `playing` only once the context reports `running`. If it rejects, resolves without running, or hasn't settled after 2 seconds (iOS can leave it pending, and the bar's button is disabled while loading), the player lands `paused` at the same position. A pause during the wait lands paused at once; a new play or close aborts the wait through its own controller, which `halt()` aborts like a load. A context already running keeps today's synchronous path, so desktop behavior is unchanged.
- KTD2. **`startTracks` owns its nodes' lifetime.** `stop()` and the natural end of the last source disconnect every source and gain it created. The engine already calls `stop()` on every pause, seek, new play and close, so no engine change is needed. The test fake gains `disconnect` spies and a count of nodes still connected, and a test runs many pause/resume/seek cycles and checks only the current set stays connected.
- KTD3. **Download all streams to disk where the File System Access API exists, else builds in memory as today.** Evidence: the zip writer is store-only, so CRC and size are the only values not known up front. With `showSaveFilePicker` (desktop Chromium) the writer writes each local header with zeros, streams the response body through, then overwrites the header at its position once the CRC and size are known; the file format stays byte-for-byte what `zipBlob` writes today (no data-descriptor flag, which some unzip tools handle badly for stored entries). Elsewhere (Firefox, Safari, Android Chrome) the same writer targets an in-memory sink and saves one Blob, which is today's memory profile. A service worker stream (StreamSaver-style) would cover phones but adds a moving part the stop conditions exclude. The picker is opened before the first await, so it runs inside the click.
- KTD4. **Cancel aborts everything through one signal.** `saveAll` takes an `AbortSignal`; fetches use it, the reader loop checks it, and the file sink calls `writable.abort()` and best-effort removes the empty file the picker created. Dismissing the picker counts as a cancel. The result type gains `{ ok: false; cancelled: true }`; a cancel shows no error, and the page announces "Download cancelled." The card shows a Cancel button only while a Download all runs.
- KTD5. **One waveform wrapper: `client/src/components/HeldWaveform.tsx`.** It reads the player position when `held` and renders `Waveform` in a wrapper element whose class and inline style the caller sets. The mixer lane passes `mx-lane` and its width; the card passes `vc-wave`, `compact` and no quiet label. `onSeek` stays in ms; the mixer converts to seconds at its call site. `CardWaveform.tsx` and the `MixerLane` function go; `VersionCard` takes the wrapper's props type.
- KTD6. **Tests for gaps pin the rule, not just the happy path.** The unique `{ project, version }` index already returns versions in order, so the canPlay test drops that index for its duration (restoring it after), stores the unpublished later version before the published one, checks that an unsorted lookup finds the later one first, and then expects the listener to get 200. Dropping the `.sort({ version: 1 })` then makes it fail.

### Assumptions

- `showSaveFilePicker` is desktop Chromium only, so phones keep the in-memory path; that limit is stated in the PR as a decision for raburt3.
- A Save dialog replacing the automatic download on desktop Chrome and Edge is an accepted consequence of streaming (stated in the PR).

### Sequencing

U1 and U2 (engine), U3 (download), U4 and U5 (waveform cleanup) are independent. U6-U8 are tests only and can land in any order after the code they test.

---

## Implementation Units

### U1. Resume reflects whether the context runs

- **Goal:** R7a.
- **Files:** `client/src/player/engine.ts`, `client/src/player/engine.test.ts`.
- **Approach:** KTD1. Reuse `loading` (an AbortController) and `holdPaused` so close, a new play and pause behave as during a load.
- **Test scenarios:** resume of a suspended context shows `loading`, then `playing` with sources started at the paused position once `resume()` resolves; a context that stays suspended after `resume()` lands `paused` with no sources started; a rejecting `resume()` lands `paused`; a `resume()` that never settles lands `paused` after the timeout; pause during the wait lands `paused` at once; close during the wait leaves nothing playing; a running context resumes synchronously as before (existing test updated to settle).

### U2. Release per-track nodes

- **Goal:** R7b.
- **Files:** `client/src/recordings/mixer.ts`, `client/src/recordings/mixer.test.ts`, `client/src/test/fakeMedia.ts`, `client/src/player/engine.test.ts`.
- **Approach:** KTD2.
- **Test scenarios:** `stop()` disconnects every source and gain; the last source ending disconnects them too; after 20 pause/resume/seek cycles in the engine, only the current track count of gains remains connected.

### U3. Streaming Download all with cancel

- **Goal:** R7c.
- **Files:** `client/src/recordings/zip.ts`, `client/src/recordings/zip.test.ts`, `client/src/recordings/download.ts`, `client/src/recordings/download.test.ts`, `client/src/projects/ProjectPage.tsx`, `client/src/projects/VersionCard.tsx`, `client/src/projects/ProjectPage.test.tsx`.
- **Approach:** KTD3, KTD4. `zip.ts` keeps `zipBlob` (built on the same header helpers) and adds a writer over a sink with `write(position, bytes)`. `download.ts` picks the sink. `ProjectPage` keeps an AbortController ref for the running download.
- **Test scenarios:** the streamed zip reads back identically to `zipBlob` for the same entries (via `client/src/test/readZip.ts`); with a fake `showSaveFilePicker` the bytes land in the fake writable and close it, and nothing goes through an object URL; aborting mid-file aborts the writable and returns cancelled; dismissing the picker returns cancelled and fetches nothing; a failed file still names it and saves nothing; the fallback still saves through an anchor; on the page, Cancel appears while downloading, stops it, and leaves no error message.

### U4. One waveform wrapper

- **Goal:** R7f.
- **Files:** `client/src/components/HeldWaveform.tsx` (new), `client/src/components/Mixer.tsx`, `client/src/projects/VersionCard.tsx`, `client/src/projects/ProjectPage.tsx`; delete `client/src/projects/CardWaveform.tsx`.
- **Approach:** KTD5. Existing Mixer and ProjectPage waveform tests are the regression net (R8).

### U5. Move `gainOf`

- **Goal:** R7g.
- **Files:** `client/src/recordings/mixer.ts`, `client/src/components/waveform.ts`, `client/src/player/PlayerBar.tsx`, `client/src/projects/ProjectPage.tsx`.

### U6. Server tests for #98's gaps

- **Goal:** R7d (server parts).
- **Files:** `server/test/stemsSend.test.ts`, `server/test/stemsVersion.test.ts`.
- **Test scenarios:** another user's ready recording sent as a new project's stem, a version's new stem, a replace `with`, a version's finished mix, and the finished-mix route each gets 404 and stays unclaimed, and any of the send's own claims are released; a kept stem whose earliest version is published plays to a listener even when an unpublished later version is found first (KTD6).

### U7. Client tests for #98 and #107 gaps

- **Goal:** R7d (Safari), R7e.
- **Files:** `client/src/projects/ProjectPage.test.tsx`, `client/src/projects/ContributePage.test.tsx`, `client/src/my/MyProjectsPage.test.tsx`, `client/src/components/waveform.test.ts`.
- **Test scenarios:** a finished mix's Play ignores the unlock clip's `ended` while its URL is pending; Contribute passes picked and edited stems' outlines to the mixer's lanes; My projects passes a recording's outline to the bar; clicking the card waveform while paused seeks without starting playback; `mixOutline` with one muted part returns an all-silent outline (also when that part has no outline of its own), not the part's own outline.

### U8. Browser check

- **Goal:** evidence for R7a-c and R8 in a real browser.
- **Approach:** scratch worktree, mongodb-memory-server, stubbed S3 per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`; audio only from clips cut from `Dm87 stems/`. Play, pause, resume, seek a stems version; Download all with cancel (stubbed picker over the origin-private file system for the streaming path, and the fallback path).

---

## Verification Contract

| Gate | Command |
|---|---|
| Typecheck | `npm run typecheck` |
| Lint | `npm run lint` |
| Server and client tests | `npm test` |
| Build | `npm run build` |
| Browser | U8 |

## Definition of Done

- Every R7 item is fixed or tested as its unit says, and the gates above pass.
- The LLM logs are not in the PR.
- The PR lists, per item, what changed, the browser-check results, review findings applied and not, and the decisions left to raburt3 (the Save dialog on desktop, phones keeping the in-memory path).

---

## Appendix

### Document review

`ce-doc-review` (non-interactive, lite: one combined coherence, feasibility and scope reviewer, in-process) returned two P2 findings, both applied: KTD6's test recipe could not fail while the unique index exists (now drops the index for the test), and KTD1's wait could leave the bar stuck on a disabled Loading button if iOS never settles `resume()` (now bounded at 2 seconds). No open items.
