---
title: Delete Your Own Recordings - Plan
type: feat
date: 2026-12-04
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Delete Your Own Recordings - Plan

## Goal Capsule

- **Objective:** A signed-in musician can remove a recording they uploaded from "All recordings" and from storage, without anyone touching Atlas or S3 by hand, and no project's version tree ever loses its audio.
- **Means:** An owner-only `DELETE /api/recordings/:id` that first marks the recording `deleting` in a conditional update, so it cannot also be attached to a project (KTD1). A Delete button on the owner's rows in the Recordings list calls it.
- **Authority:** This plan, then GitHub issue #25, then `CLAUDE.md` (branch and PR, respect teammates' code).
- **Execution profile:** One PR. Branch from `origin/main` in a worktree.
- **Stop conditions:** Stop and ask if blocking attached recordings turns out not to be enough to keep version trees intact, for example if a contribution can reference a recording that has no `project` set.
- **Finishing:** The implementer opens the PR. Merging is the user's decision.

## Product Contract

### Summary

The owner of a ready recording gets a Delete button on its row. It asks for confirmation, then removes the recording from the list and its audio from storage. Recordings that are the audio of a project version show "Used in a project" instead, and the server refuses to delete them.

### Problem Frame

Mistakes and test clips stay in everyone's "All recordings" list and in S3 forever. Today the only fix is the manual Atlas-and-S3 cleanup in `docs/setup.md` §8 (added in PR #24). Since PR #17, a recording can also be the audio of a version in a project's version tree. Deleting that audio would break other people's work.

### Requirements

**Deleting**

- R1. Only the recording's owner can delete it, and only once it is ready (a finished upload).
- R2. A delete removes both the database record and the audio object in S3, and nothing about it survives in the list or in playback.
- R3. A delete that fails partway can be repeated and finishes the job without errors.
- R4. A recording attached to a project cannot be deleted. The server answers 409 "Used in a project".
- R5. If a delete and an attach to a project race, exactly one of them succeeds. The result is never an attached recording without audio.

**Recordings page**

- R6. Each of the signed-in user's own rows shows a Delete button, or the text "Used in a project" when the recording is attached. Other people's rows are unchanged.
- R7. Delete asks for confirmation that says it can't be undone. Cancelling does nothing.
- R8. After a delete, the row disappears, a status message names what was deleted, and keyboard focus lands on a sensible nearby control.
- R9. A failed delete keeps the row and says what went wrong in a way that lets the user try again.

### Key Decisions

- **Block deleting attached recordings.** No version tree loses its audio, and it's the smallest change. Governs R4, R6. (session-settled: user-approved — chosen over "allow it and show the version as audio removed by its author" and "allow it only when no version is built on it": simplest, and no version tree ever loses its audio.)
- **Delete appears only in the recordings list.** Project pages never offer it, because attached recordings can't be deleted anyway. Governs R6.
- **Deleting is permanent.** There's no trash or undo, only the confirmation. Governs R7.

### Scope Boundaries

- Deleting accounts, projects or contributions, and detaching a recording from a project, are out of scope.
- Pending and rejected uploads get no Delete button. They never appear in the list, and the `pending/` lifecycle rule already expires their objects.
- Considered and not built: a sweeper for recordings left in `deleting` when the S3 delete fails and the user reloads instead of retrying. The row disappears from the list and the audio object stays in S3 at negligible cost. The server logs the failure. Revisit if the logs show it happening.
- Considered and not built: telling other signed-in users that a recording they see was deleted. Their Play button already reports "Couldn't play … Try again." when the playback URL returns 404.

#### Deferred to Follow-Up Work

- Point the manual cleanup steps in `docs/setup.md` §8 at the new Delete button once PR #24 merges. The §8 text exists only on that branch.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Mark the recording `deleting` first, then delete S3, then delete the document.** The first step is one conditional update: `ready` → `deleting`, matching owner, with no `project` set. `claimRecording` in `server/src/projects/routes.ts` only claims `status: 'ready'` recordings, so a recording marked `deleting` can no longer be attached. A claim that wins first leaves `project` set, so the marking update matches nothing and the route answers 409. This gives R5 without a transaction. Deleting S3 first and the document last means a failure in either step leaves a document the owner can retry against (R3). Deleting the document first would turn an S3 failure into an object no request can ever reach again.
- KTD2. **A retry resumes a `deleting` recording.** The route accepts the owner's recording in `ready` or `deleting`. For `deleting` it skips the marking step and repeats the S3 and document deletes. S3 `DeleteObject` succeeds for a key that is already gone, so the repeat is safe. When the document is already gone, the route answers 404 and the client treats that as done (R3, R9).
- KTD3. **404, not 403, for someone else's recording.** This follows the confirm route, which hides whether another user's recording exists. Issue #25 suggested 403. Responses: 204 deleted, 400 invalid id, 401 signed out, 404 unknown, not yours, pending or rejected, 409 "Used in a project", 503 when storage isn't configured (the existing router guard).
- KTD4. **`RecordingDto` gains `inProject: boolean`.** It's derived from `Recording.project`, so the list can show "Used in a project" without another request. The S3 key stays out of the DTO, as its existing comment requires.
- KTD5. **`RecordingStatus` gains `'deleting'`.** The list and playback routes already filter on `status: 'ready'`, so a recording disappears from both as soon as it is marked. No migration is needed: existing documents keep their status.
- KTD6. **Confirmation uses the browser's `window.confirm`.** It's keyboard and screen-reader accessible and returns focus to the button, and it adds no UI to maintain. The message names the recording, for example "Delete your recording from Dec 4, 2026, 2:24 AM? This can't be undone."
- KTD7. **Focus after a delete goes to the next row's Play button, else the previous row's, else the "All recordings" heading.** This mirrors the Friends page's remove behavior (`focusAfterChange` in `client/src/friends/FriendsPage.tsx`). The heading gets `tabIndex={-1}` so it can take focus.

### High-Level Technical Design

A recording's lifecycle with this change. The `project` field and `deleting` are mutually exclusive by construction.

```mermaid
stateDiagram-v2
  direction TB
  pending --> ready: confirm
  pending --> rejected: confirm (bad file)
  ready --> attached: claimRecording sets project
  attached --> ready: releaseRecording (failed project write)
  ready --> deleting: DELETE (owner, no project)
  deleting --> gone: S3 delete, then document delete
  deleting --> deleting: retry after a failed step
```

`attached` is `ready` with `project` set. DELETE on it answers 409.

### Assumptions

- The projects API is the only code that links a recording to a contribution, and `claimRecording` always sets `Recording.project` when it does. The seed creates no contributions with recordings. If a contribution could reference a recording without `project`, R4 would not protect it (see the stop condition).
- The reverse must also hold: `project` is set only while a contribution or project still uses the recording. The projects API's own cleanup paths already call `releaseRecording`. `seedDatabase` deletes demo contributions and projects without releasing their recordings, so U1 step 6 fixes that.

---

## Implementation Units

### U1. Server: owner-only delete endpoint

- **Goal:** `DELETE /api/recordings/:id` per KTD1–KTD3, plus the `inProject` and `deleting` additions to the shared types.
- **Requirements:** R1–R5.
- **Dependencies:** None.
- **Files:**
  - `shared/src/recordings.ts`: `inProject` on `RecordingDto`, `'deleting'` on `RecordingStatus`
  - `server/src/recordings/recording.model.ts`: status enum, `toRecordingDto` reads `project`
  - `server/src/recordings/routes.ts`: the new route
  - `server/src/models/seed.ts`: release recordings before deleting demo versions (step 6)
  - `server/test/recordings.test.ts`
  - `server/test/models.test.ts`, or wherever the seed is tested
  - `docs/api.md`: a row in the endpoint table, the 204/404/409 meanings, and `inProject`
- **Approach:**
  1. Parse the id with the existing `parseId`.
  2. Load the owner's recording with status `ready` or `deleting`, else 404. If it is `ready` with `project` set, answer 409 "Used in a project".
  3. If it is `ready`, run the conditional update to `deleting` (KTD1). When the update matches nothing, re-read and answer 409 if `project` is now set, else 404.
  4. Delete `key` through `storage.deleteObject`, then delete the document. On an S3 error, log it with `console.error`, leave the document `deleting`, and rethrow so the route answers 500. Don't call `deleteQuietly`, which swallows the error.
  5. Answer 204.
  6. In `seedDatabase` (`server/src/models/seed.ts`), before it deletes the demo users' contributions and projects, `$unset` `project` on every recording those contributions reference and every recording attached to a project being deleted. Without this, a reseed leaves recordings marked as attached to projects that no longer exist, and they can never be deleted.
- **Patterns to follow:** The conditional `findOneAndUpdate` in the confirm route and `sendIfReadyElse409` for the race re-read. The `aws-sdk-client-mock` setup in `server/test/recordings.test.ts`.
- **Test scenarios:**
  - The owner deletes a ready, unattached recording: 204, one `DeleteObjectCommand` for its `audio/` key, the document is gone, and `GET /api/recordings` no longer lists it.
  - Another user deletes it: 404, no S3 call, the document is unchanged.
  - An attached recording (`project` set): 409 "Used in a project", no S3 call, still `ready`.
  - A pending recording: 404, no S3 call.
  - An invalid id gives 400. A signed-out request gives 401.
  - `DeleteObject` fails: 500, the document stays `deleting`, and it is absent from the list and from playback (404). A second DELETE then gives 204 and removes it.
  - Repeating a successful DELETE gives 404.
  - Race (R5): a project claim and a DELETE run concurrently on the same recording. Exactly one succeeds. If the claim wins, the recording is `ready` with `project` set and no S3 delete happened. If the delete wins, the claim gets 409 or 404 and no project references the recording.
  - The list DTO carries `inProject: true` for an attached recording and `false` otherwise.
  - Reseed: a recording attached to a demo project, or used by a demo user's version, comes back with `inProject: false` after `seedDatabase` runs again, and its owner can delete it.
  - Where these tests live: `server/test/recordings.test.ts` runs the real routes against `mongodb-memory-server` and mocked S3. It catches route logic and conditional-update races. It can't catch real S3 permission problems, which the production IAM policy already covers (`s3:DeleteObject`).
- **Verification:** The new tests pass, and existing recordings, projects and collaboration tests still pass.

### U2. Client: Delete button on your own rows

- **Goal:** Owners can delete their own ready recordings from the Recordings page, per R6–R9.
- **Requirements:** R6–R9.
- **Dependencies:** U1.
- **Files:**
  - `client/src/api/client.ts`: `deleteRecording(id)`, following `removeFriend`
  - `client/src/recordings/RecordingsPage.tsx`
  - `client/src/recordings/RecordingsPage.test.tsx`
- **Approach:**
  1. A row whose `ownerId` matches the signed-in user shows Delete when `inProject` is false, or the text "Used in a project" when it is true. The button's accessible name includes the row label from `describe()`.
  2. On click, use `window.confirm` (KTD6). If confirmed, mark the button busy ("Deleting…", `aria-disabled`) and call `deleteRecording`.
  3. On success or 404, stop playback that involves the row, drop it from `selected` and the list, announce "Deleted your recording from <date>." in a status region, and move focus (KTD7).
  4. On 409, mark the row `inProject` so it shows "Used in a project", show an alert that it can't be deleted, and move focus to that row's Play button, since the Delete button that had focus is gone.
  5. On any other error, keep the row, clear the busy state, and show the error in an alert.
- **Patterns to follow:** The `aria-disabled` plus ref-guard approach and `focusAfterChange` in `client/src/friends/FriendsPage.tsx`, the existing `playError` alert and status regions in `RecordingsPage.tsx`, and the fake routes in `client/src/test/fakeApi.ts`.
- **Test scenarios:**
  - Your own unattached row shows Delete. Your own attached row shows "Used in a project" and no button. Other people's rows show neither.
  - Confirm, then 204: the row is removed, the status names it, focus is on the next row's Play button.
  - Deleting the last row moves focus to the previous row's Play button. Deleting the only row moves focus to the "All recordings" heading.
  - Cancelling the confirmation sends no request.
  - 404 is treated as already deleted, so the row is removed.
  - 409: the row switches to "Used in a project", an alert explains why, and focus is on that row's Play button.
  - 500: the row stays, the alert shows, and Delete works again.
  - Deleting a selected recording removes it from the Play together selection.
  - Deleting the recording that is currently playing stops playback.
  - Where these tests live: `RecordingsPage.test.tsx` renders the real page against the fake API. It catches UI states, focus and request bodies. It can't catch server behavior, which U1 covers.
- **Verification:** The new tests pass, existing RecordingsPage tests still pass, and a browser check shows the flow at 375px and 1280px.

---

## Verification Contract

| Gate | Command (repo root) | Applies to |
|---|---|---|
| Typecheck | `npm run typecheck` | U1, U2 |
| Lint | `npm run lint` | U1, U2 |
| Tests | `npm test` | U1, U2 |
| Build | `npm run build` | U2 |
| Browser check | Local stack with `mongodb-memory-server` and either the dev bucket or S3 stubs, per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` | U2 |

## Definition of Done

- R1–R9 are met, and every test scenario in U1 and U2 exists and passes.
- Typecheck, lint, tests and build pass.
- `docs/api.md` documents the endpoint, its responses and `inProject`.
- The browser check passed: delete, cancel, the attached row, and focus after delete, at phone and desktop widths.
- No abandoned-attempt code, debug logging or stray files are left in the diff. `client/src/index.css` is untouched.
