---
title: Saved Recordings - Plan
type: feat
date: 2026-12-14
topic: saved-recordings
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Saved Recordings - Plan

## Goal Capsule

- **Objective:** A musician can keep their own audio takes outside any project, play them over any version, and use them when building a version without uploading the file again (#95).
- **Product authority:** raburt3. This is Track C of `docs/plans/2026-12-13-2335-feat-remaining-work-staging-plan.md`.
- **Means:** A persistent `saved` mark on the recording, honoured by the sweep and by every path that lets a file go (KTD1, KTD4). One shared picker seam offers saved recordings wherever audio is picked (KTD6).
- **Open blockers:** the cleanup pull request (Track B, branch `fix/review-leftovers`) must merge to `main` first. Per that plan's R10, both change the mixer. When this plan was written, that branch existed only locally, with no pull request open.
- **Execution profile:** one pull request from a `feat/saved-recordings` branch cut from `main` after Track B merges. Units U1 to U6 in order. No production step is needed.
- **Stop conditions:** stop and ask raburt3 if the build finds that a requirement can't hold as written, or if Track B's merged code moves a seam named here (Risks lists the likely ones).
- **Who finishes:** the implementing agent builds, tests and opens the PR. raburt3 reviews and merges it, and decides the Open Questions item below.

---

## Product Contract

### Summary

"Your recordings" on My projects becomes a place to save audio that isn't in any project yet. Saved recordings stay until their owner deletes them, up to 1 GB per person. They can be played over any version, and used anywhere a file is picked when building a version.

### Problem Frame

Today recordings only arrive by starting a project or sending a version. A recording no version uses is deleted 48 hours after upload, or 48 hours after a failed send lets it go. The project page mixer's "Add your recordings" can already play your recordings over a version, but the only ones it ever lists are those leftovers. The contribute page's "Try a part over vN" and every stem, edit and finished-mix picker take files from the computer only. So nobody can keep takes to try against projects later, and reusing a take means uploading it again. raburt3, in #95: "It is not possible to add recordings that aren't part of a project, and these are the only recordings that you can preview next to an existing project??"

### Key Decisions

- **Saved recordings last until their owner deletes them, under a per-person cap.** Governs R2, R3. (session-settled: user-directed — chosen over no cap, which lets one account run up storage, and over expiring after a fixed time, which loses takes people meant to keep.)
- **The cap is 1 GB of saved recordings not in any version.** Governs R3. (session-settled: user-directed — chosen over 500 MB and over a count of 25, which treats a 100 MB file like a small one.)
- **A saved recording can be used anywhere a file is picked when building a version.** Governs R6. (session-settled: user-directed — chosen over new stems only and over preview only.)
- **A saved recording used in a version goes back to saved when that version or its project is deleted.** Governs R7. (session-settled: user-directed — chosen over deleting it with the version, as happens today, and over returning every recording, including ones uploaded while sending.)
- **Leftovers from failed sends keep the 48-hour rule, with a Keep button to save one.** Governs R8. (session-settled: user-approved — proposed in the scoping summary and confirmed.)

### Requirements

**Saving**

- R1. From "Your recordings" on My projects, a signed-in musician can upload one or more audio files as saved recordings, without a project.
- R2. A saved recording stays until its owner deletes it. The unused-recording sweep never removes it.
- R3. A musician's saved recordings that are not in any version may total at most 1 GB. A save that would pass the limit is refused with a message giving the space used and the limit. Being over the limit (see R7) never deletes anything; it only blocks new saves until the total is back under.
- R4. Saving uses the existing upload limits: audio only, the existing size and kind checks, and the 50-uploads-a-day limit.

**Using**

- R5. Any saved recording can be played over a version: in the project page mixer's "Add your recordings", as today, and in the contribute page's "Try a part over vN".
- R6. Wherever a file is picked when building a version, a saved recording can be chosen instead: a new stem, an edit of a kept stem, a finished mix, and a new project's first stems. The same lossless and labelling rules apply as for an uploaded file.
- R7. A saved recording used in a version belongs to that version and can't be deleted while it does, as today. When that version, or its whole project, is deleted, or when it was a finished mix that its version's author replaces or removes, it returns to its owner's saved recordings, even if that puts them over the R3 limit.

**Leftovers and listing**

- R8. A recording left by a failed send keeps the 48-hour removal and doesn't count toward R3. Its row in "Your recordings" offers Keep, which makes it a saved recording subject to R3.
- R9. "Your recordings" shows each recording's name (its file name), which recordings are saved and which are leftovers that will be removed (with when), which version uses a recording if any, and the space used out of 1 GB.

### Acceptance Examples

- AE1. **Covers R3.** Given 980 MB of saved recordings not in any version, when the musician saves a 40 MB file, the save is refused with "980 MB of 1 GB used" (or similar) and nothing is uploaded.
- AE2. **Covers R3, R6.** Given 1 GB used, when a saved recording is sent as a new stem, it stops counting, and a further save of up to its size is accepted.
- AE3. **Covers R7.** Given a saved recording used as a stem in v3, when v3's author deletes v3, the recording reappears in its owner's saved recordings. If that puts them at 1.02 GB, it is kept, and the next save is refused until they delete something.
- AE4. **Covers R7.** Given a recording uploaded directly while sending v3 (never saved), when v3 is deleted, the recording is removed, as today.
- AE5. **Covers R8.** Given a leftover from a failed send 10 hours ago, when the owner clicks Keep, it becomes saved and counts toward the limit. Without Keep, it is removed 48 hours after it was let go.

### Scope Boundaries

- MIDI and text files stay version-only; saved recordings are audio.
- Renaming, folders, and labelling which part a saved recording plays.
- Recording straight from the microphone in the browser.
- Sharing saved recordings with other people; saved recordings are private to their owner.

### Dependencies / Assumptions

- The cleanup pull request (Track B of the staging plan) merges first, per that plan's R10.
- Storage stays in the existing S3 bucket. At the cap, a full account costs about 2 cents a month.

### Outstanding Questions

**Resolved during planning**

- How a returned recording (R7) is told apart from one uploaded directly while sending (AE4): by the persistent `saved` mark, which a claim never clears (KTD1, KTD4).
- Whether "Try a part over vN" keeps its file-from-computer option: that separate picker no longer exists. The stems redesign (commit `b475dbf`) folded it into the contribute page's "Add stems" picker, whose picked files play over vN in the mixer before anything is sent. Picking from the computer stays, and a saved recording becomes a second way to pick (KTD7).
- What a version's MIDI and text attachments do on delete: unchanged. They can never be saved (R1 is audio only), so the return path never sees them (KTD4).

**Product Contract changes:** R7 now also returns a saved recording when its version's author replaces or removes it as the finished mix (KTD4); raburt3 confirmed this on 2026-12-14. R5's "Try a part over vN" names a picker that `main` no longer has; R5 is met by the "Add stems" preview (KTD7).

### Sources / Research

- Issue #95 on DJRkod/exquisite-chorus.
- `CONCEPTS.md` (Recording, Mixer, Stem, Edit, Finished mix) for today's attachment and 48-hour rules.
- `server/src/recordings/sweep.ts` and `shared/src/recordings.ts` (`UNUSED_RECORDING_HOURS`, `UPLOAD_LIMITS`).
- `client/src/my/MyProjectsPage.tsx` ("Your recordings"), `client/src/projects/ProjectPage.tsx` ("Add your recordings"), `client/src/projects/ContributePage.tsx` (stem, edit and finished-mix pickers).
- `server/src/limits/dailyLimit.ts` (50 uploads a day).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **A recording carries a persistent `saved` flag.** It is set when the recording is saved (R1) or kept (R8), and nothing clears it except deleting the recording. A claim sets only `project`, so the flag survives a version and tells a returned recording (R7) from one uploaded while sending (AE4). Rejected: inferring "saved" from a missing `sweepAt`. The sweep clears `sweepAt` on every claimed recording, so a deleted version's direct uploads would look saved.
- KTD2. **The sweep never removes a saved recording.** `sweepOne` treats a ready saved recording like a claimed one: it deletes the stray pending object and clears `sweepAt`. A saved recording stuck in `deleting` after an owner's failed delete still takes the existing finish-the-delete path. To make that possible, `removeRecording`'s mark sets `sweepAt` to now, so the sweep retries a failed S3 delete. Saved uploads still get the usual `sweepAt` at confirm, so a form posted again after confirm is still cleaned up. The sweep's mark to `deleting` also requires the recording still be unsaved, so a Keep that lands between the sweep's read and its mark wins (governs R2, R8).
- KTD3. **The cap counts the bytes of ready recordings that are saved and not in a version, and it is checked on the server at three points.** Presign refuses a save whose declared size would pass the cap, before any daily upload is reserved, so a refused save neither uploads (AE1) nor uses one of the day's 50 uploads. Confirm re-checks with the size `headObject` reports, leaving the file being confirmed out of the total. The check sits right after the size and type check and before `readHead` and `promote`, so a refusal never creates an `audio/` copy. Over the cap, it takes the existing `reject()` path (marked `rejected`, pending object deleted) but answers 422 with the space message instead of the kind text. The client shows that message on the first attempt (`upload.ts` passes a 422's message through) and restarts at presign on retry. Keep checks the same total plus the leftover's size. Returning a file (R7) never checks. Saves confirming in parallel (several tabs, or a script) can each pass, so one account can overshoot once by up to a day's uploads (50 files, about 5 GB). After that, presign refuses every save until the total is back under. This is accepted: the overshoot is bounded and costs cents.
- KTD4. **Letting go of a deleted version's files returns saved ones.** `releaseForRemoval` takes the project being deleted from. It first unsets `project` on the saved, ready files still held by that project and leaves them ready. It then marks only the unsaved ones `deleting`, as today. Both updates require `project` to equal that id. Otherwise a delete retried after a partial failure could pull a returned file back out of another project that has claimed it since. `removeReleased` already acts only on `deleting` recordings, so returned files are never removed. Version delete, project delete and finished-mix replace or remove all go through this one function, so all three return saved files (see Open Questions for the finished-mix case). A failed send's `releaseRecording` needs no change: it already leaves the recording ready, and KTD2 keeps the sweep away from it. MIDI and text attachments are never saved, so they take the existing path.
- KTD5. **The limit is 1000 MiB, displayed as "1 GB".** The app already says "MB" for MiB (`MAX_UPLOAD_MB`). A limit of 1024 MiB would accept AE1's 980 + 40 MB save, so the limit is 1000 MB in the app's own units. Usage reads as whole MB under 1000 MB and as GB to two decimals from there ("980 MB of 1 GB used", "1.02 GB of 1 GB used", AE3). One shared formatter serves the server's refusal message and the page.
- KTD6. **The list returns every saved recording not in a version, plus the newest 100 others.** Today `GET /api/recordings` stops at 100. A musician who reaches the cap must still see every counted file in order to delete one (R3, R9). The list therefore merges two queries: every saved recording not in a version, and the newest `LIST_LIMIT` others. The owner's DTO gains `saved`, and an in-project recording gains `usedIn` (project id, title and version number) for R9. `usedIn` names the version that uploaded the file, found the way `canPlay` finds it: the earliest version that plays it. A new `GET /api/recordings/space` returns `{ usedBytes, limitBytes }`, so the list's response shape stays the same.
- KTD7. **A saved recording is a variant of `PickedAudio`, offered by the one shared `AudioPicker`.** Every place audio is picked goes through `AudioPicker`: `StemsPicker`, and `StudioFilePicker` (edits in `StemChoiceRow`, finished mixes on the contribute, new-project and project pages). A "Choose from your recordings" control there reaches every R6 site at once (per the reuse-don't-duplicate rule). The control opens an inline, keyboard-operable list under the drop area. It has one checkbox per saved recording, showing name, length and size, and an "Add selected" button. It allows several choices only where the host picker takes `multiple`, and one otherwise. It says "Loading your recordings…" while loading and offers Retry if the load fails. It lists saved recordings only: leftovers must be kept first. A page opts in by wrapping its form in a saved-recordings context, which loads the list once and leaves out recordings the page has already picked. A picker outside that context looks as it does today, so other tests and pages don't change. The picked variant carries its recording id, name, type, length and outline. `uploadAttachments` returns its id without uploading, and the contribute mixer loads it from its playback URL with the existing `bytesFromUrl`. That is how R5's contribute side works: a saved recording picked in "Add stems" plays over vN before anything is sent, and Remove takes it back out.
- KTD8. **Saving reuses the upload pipeline with one new request flag.** `POST /api/recordings` takes `save: true` for audio only; MIDI or text with `save` gets a 400 (R4, Scope Boundaries). The My projects page saves through `AudioPicker` (with `multiple`) and `uploadAttachments` with the flag passed through, so audio checks, outlines, resumable confirm and the daily limit work as they do for sends. Keep is `POST /api/recordings/:id/keep`. It works only on the caller's own ready audio leftover that no version uses, and only with KTD3's check.
- KTD9. **Pages own their saved-recordings context, and the build stays out of files Track B rewrites.** `ContributePage` and `NewProjectPage` wrap their forms. `FinishedMixEditor` loads its own list when its form opens, rather than through `ProjectPage.tsx` or `VersionCard.tsx`, which Track B changes heavily. The project page's "Add your recordings" needs no change: it already lists every ready audio recording not in a version, and saved ones are among them (R5).

### High-Level Technical Design

How an audio recording moves between states once this lands. The sweep acts only on unsaved recordings that no version uses.

```mermaid
stateDiagram-v2
  direction TB
  [*] --> Pending: presign
  Pending --> Leftover: confirm, sent with a version
  Pending --> Saved: confirm, saved from My projects (cap checked)
  Pending --> [*]: rejected, or unconfirmed after an hour
  Leftover --> Saved: Keep (cap checked)
  Leftover --> AttachedDirect: claimed by a send
  Saved --> AttachedSaved: claimed by a send (stops counting)
  AttachedDirect --> Leftover: the send fails (48 hours again)
  AttachedSaved --> Saved: the send fails
  AttachedDirect --> [*]: version or project deleted, finished mix replaced
  AttachedSaved --> Saved: version or project deleted, finished mix replaced (no cap check)
  Leftover --> [*]: 48 hours pass, or owner deletes
  Saved --> [*]: owner deletes
```

### Assumptions

- Every saved recording is audio. The list already shows only audio, so Keep is offered only on audio leftovers.
- Recordings uploaded before the sweep existed (no `sweepAt`, not in a version) are rare. They are listed with neither a removal time nor the saved label, are never removed, and don't count toward the cap.
- The new-project draft (`newProjectDraft.ts`) keeps no picked files today, and saved picks aren't added to it.

### Scope Boundaries (planning)

Considered and not built:

- An atomic per-person byte counter to close KTD3's overshoot window. The overshoot happens once, is bounded by the daily upload limit, and costs cents. A real abuse report would change this call.
- A one-off script marking recordings older than the sweep as saved. Leaving them as they are harms nothing: they are kept, cost cents, and the script is cheap to add later. raburt3 asking to count or label them would change this call.
- Counting pending saved uploads toward the cap. The confirm re-check covers the same case more simply.
- Paging "Your recordings". KTD6's merged list covers every counted file, so the cap can always be freed. Paging would matter once people keep hundreds of saved files.

### Deferred to Follow-Up Work

- Keeping saved picks in the new-project draft across a refresh.

### System-Wide Impact

- **Data lifecycle:** recording deletion is no longer one rule. Every path that lets a recording go is one of four: `removeRecording` (owner delete and sweep), `releaseForRemoval` (version, project and finished-mix changes), `releaseRecording` (failed sends) and the sweep. Each must respect `saved` (KTD2, KTD4). A new path added later must too, which U6's glossary entry records.
- **Privacy:** saved recordings stay owner-only. `canPlay` already limits a recording outside any project to its owner, so a returned recording stops being playable by the project's listeners. `usedIn` and `saved` go only to the owner.
- **Storage cost:** bounded by R3 per person. Only two things take an account past it: recordings returned over the cap (AE3), and KTD3's one-time overshoot from parallel confirms.
- **Existing data:** no migration is required. Absent `saved` means unsaved, which is today's behaviour.

### Risks and Track B overlap

The build starts from `main` after `fix/review-leftovers` merges. Compared with that branch as it stands (seven commits on top of `e5a718c`):

| Unit | Files both touch | Likely conflict | Handling |
|---|---|---|---|
| U3 | `server/test/stemsSend.test.ts` (Track B adds cases) | Avoided | New server tests go in a new `server/test/savedRecordings.test.ts`. |
| U4 | `client/src/my/MyProjectsPage.test.tsx` (Track B adds a waveform test to "My projects recordings") | Likely, textual only | Rebase onto merged `main` and keep both tests. `MyProjectsPage.tsx` itself is untouched by Track B. |
| U5 | `client/src/projects/ContributePage.test.tsx`, `client/src/test/fakeMedia.ts` (Track B edits both) | Likely in the test file, and possible in `fakeMedia.ts` if the playback-bytes fake goes there | Add new fakes beside existing ones rather than changing them. Keep both sides' cases. |
| U5 | `client/src/recordings/mixer.ts` (Track B adds `gainOf` and node release) | Unlikely | U5 only imports `bytesFromUrl`. |
| U5 | `ProjectPage.tsx`, `VersionCard.tsx`, `Mixer.tsx`, `HeldWaveform.tsx` | Avoided | Not touched (KTD9). |

Other risks:

- Track B rewrites `zip.ts` and `download.ts`. If Download all ever needs to name saved recordings, it builds on Track B's version. No unit here touches them.
- The sweep runs only after an upload request (`sweep.ts`). KTD2 doesn't change when it runs.

---

## Implementation Units

### U1. Shared contract and the recording's saved flag

- **Goal:** Give both sides the `saved` field, the cap and its wording, and the new request and response shapes.
- **Requirements:** R1, R3, R9; KTD1, KTD5, KTD6, KTD8.
- **Dependencies:** none.
- **Files:**
  - `shared/src/recordings.ts`: `SAVED_RECORDINGS_LIMIT_BYTES` (1000 MiB) and its "1 GB" label, a space formatter, `save?` on `CreateUploadRequest`, `saved?` and `usedIn?` on `RecordingDto`, and a `RecordingSpaceDto`.
  - `server/src/recordings/recording.model.ts`: `saved` on the schema, a `{ owner, saved, project }` index for the cap sum, and `toRecordingDto` sending `saved` to the owner only and no `deleteAfter` for a saved recording.
  - Tests: `server/test/models.test.ts`, and a new `server/test/recordingSpace.test.ts` for the shared formatter (shared code is tested from `server/test`, as `outline.test.ts` does).
- **Approach:** `usedIn` is filled in by the list route (U2), not by `toRecordingDto`, so other callers don't change. Update the comments that state the 48-hour rule as universal (`UNUSED_RECORDING_HOURS`, `recording.model.ts`).
- **Patterns to follow:** the owner-only `name` and `deleteAfter` handling in `toRecordingDto`, and `UPLOAD_LIMITS` labels.
- **Test scenarios:**
  - The formatter gives "980 MB of 1 GB used" for 980 MiB, "1 GB of 1 GB used" at exactly the limit, and "1.02 GB of 1 GB used" for 1020 MiB.
  - The owner's DTO of a saved recording has `saved: true` and no `deleteAfter`. Another viewer's DTO has neither `saved` nor `name`.
  - A leftover's DTO still has `deleteAfter` and `saved` false.
- **Verification:** shared and server typecheck. The tests above pass.

### U2. Saving, Keep, the space endpoint and the list

- **Goal:** Let a musician save audio without a project and keep a leftover, within the cap, and list what they have with its state.
- **Requirements:** R1, R3, R4, R8, R9; AE1, AE2, AE5; KTD3, KTD6, KTD8.
- **Dependencies:** U1.
- **Files:**
  - `server/src/recordings/routes.ts`: parse `save`, presign check, confirm re-check, `POST /recordings/:id/keep`, `GET /recordings/space`, and the merged list with `usedIn`.
  - A small helper for the cap sum, beside `removal.ts`, so routes and Keep share it.
  - Tests: `server/test/savedRecordings.test.ts` (new).
- **Approach:**
  1. Presign with `save: true`: refuse non-audio with 400. Then the cap check, answering 409 with the space message. Then `reserveDaily`. Create the recording with `saved: true`.
  2. Confirm: for a saved recording, re-check the cap where KTD3 places it, using `info.size`. Over the cap, reject as KTD3 describes.
  3. Keep: the caller's own audio, ready, not in a project and not yet saved. Run the cap check, then one conditional update that requires `status: 'ready'` and no `project`. Answer 404 when the recording is gone or being deleted, 409 `USED_IN_PROJECT` when a send claimed it first, and 409 with the space message when over the cap. Keeping a recording that is already saved returns it unchanged.
  4. List: the two queries in KTD6, merged newest first. One `Contribution` lookup finds the version that uploaded each in-project recording, and one `Project` lookup gets the titles.
- **Patterns to follow:** `removeRecording`'s conditional mark and its outcome mapping, `canPlay`'s version lookup, the limits router's DTO response, and `force-the-interleaving-in-mongo-race-tests.md` for the Keep race.
- **Test scenarios:**
  - Covers AE1. With 980 MiB saved and unused, presigning a 40 MiB save returns 409 "980 MB of 1 GB used". No recording or usage record is created, and S3 is never called.
  - A save presigned under the cap but confirmed after other saves filled it is rejected at confirm with 422 and the space message. Its pending object is deleted, and no `audio/` object is written (promote never runs).
  - Covers AE2. With exactly 1000 MiB saved, sending one saved recording as a stem lowers `GET /space` by its size, and a save of up to that size then succeeds.
  - Covers AE5. Keeping a 10-hour-old leftover makes it `saved` with no `deleteAfter`, and `/space` grows by its size. A leftover that is never kept is still swept after its time.
  - Keep refuses another user's recording (404), a MIDI file (404, as the list never shows it), one in a version (409) and one over the cap (409 with the message).
  - Keep loses to a concurrent claim (interleaved before its update): 409, and the recording stays in the project, unsaved.
  - `save: true` with `kind: 'midi'` returns 400.
  - Saving counts toward the 50-a-day limit: the 51st save in a day gets 429.
  - The list includes a saved recording older than the newest 100 others, marks saved and leftover rows, and gives `usedIn` with the uploading version's number and project title.
- **Verification:** the new server tests pass, and `server/test/recordings.test.ts` still passes unchanged.

### U3. Saved recordings survive the sweep and return when let go

- **Goal:** A saved recording is never swept, and comes back to its owner when the version, project or finished-mix slot that holds it goes.
- **Requirements:** R2, R7, R8; AE3, AE4; KTD2, KTD4.
- **Dependencies:** U1.
- **Files:**
  - `server/src/recordings/sweep.ts`: skip removal for saved recordings.
  - `server/src/recordings/removal.ts`: an option to make the mark require an unsaved recording, used by the sweep only. An owner's delete of a saved recording still works.
  - `server/src/projects/routes.ts`: `releaseForRemoval` takes the project id and returns saved files first, and its three callers there pass the id.
  - `server/src/scripts/convertDm87Stems.ts`: its `releaseForRemoval` call passes the project id.
  - `server/src/recordings/removal.ts` also sets `sweepAt` to now in the owner-delete mark (KTD2).
  - Tests: `server/test/savedRecordings.test.ts`.
- **Approach:** see KTD2 and KTD4. Nothing changes in `claimRecording`, `releaseRecording` or `removeReleased`. Update the comments above `releaseForRemoval`, the delete routes and the sweep header that say a version's files are always deleted.
- **Patterns to follow:** the existing conditional updates in `releaseForRemoval` and `removeRecording`.
- **Test scenarios:**
  - A saved recording whose `sweepAt` has passed is not removed by `sweepRecordings`. Its pending object is deleted and its `sweepAt` cleared.
  - A Keep that lands between the sweep's read and its mark wins: the recording stays ready and saved, and S3 delete is never called for its key.
  - Covers AE3. A saved recording used as a new stem in v3 is back in its owner's list after v3's author deletes v3: ready, saved, no `project`, still playable by its owner, and no longer playable by others. With the owner already at 1000 MiB, the return still succeeds, `/space` reads over the limit, and the next save is refused.
  - Covers AE4. A recording uploaded directly while sending v3 is removed from S3 and the database when v3 is deleted, as today.
  - Deleting a whole project returns every contributor's saved files to them, and removes the files that were uploaded directly.
  - Replacing a finished mix that came from a saved recording returns the old one to saved.
  - A send that fails after claiming a saved recording leaves it saved, ready and out of the project. The sweep never removes it afterwards.
  - A version's MIDI attachment is still removed when the version is deleted.
  - A version delete that fails after releasing its files, then is retried after the owner has sent the returned saved recording in another project, leaves that new claim intact.
  - An owner's delete of a saved recording whose S3 delete fails leaves it `deleting`, and the next sweep finishes the delete.
- **Verification:** all server tests pass, including `projects.test.ts`, `stemsVersion.test.ts` and `attachments.test.ts`, unchanged.

### U4. "Your recordings" on My projects

- **Goal:** Save files, keep leftovers, and see each recording's state and the space used, from My projects.
- **Requirements:** R1, R3, R8, R9; AE1, AE5; KTD5, KTD8.
- **Dependencies:** U2.
- **Files:**
  - `client/src/my/MyProjectsPage.tsx` and `client/src/my/myProjectsPage.css`.
  - `client/src/api/client.ts`: `getRecordingSpace` and `keepRecording`, plus `save` passed through `createUpload`.
  - `client/src/recordings/upload.ts`: a save option through `uploadAttachments` and `uploadRecording`.
  - Tests: `client/src/my/MyProjectsPage.test.tsx`, `client/src/recordings/upload.test.ts`, `client/src/api/client.test.ts`.
- **Approach:**
  1. Replace the "deleted 48 hours after you upload it" line with the space used ("980 MB of 1 GB used") and a line on what is kept and what is removed.
  2. Add a "Save recordings" `AudioPicker` (with `multiple`) with upload progress. A refused file shows the server's message. Files saved before a refusal stay saved, and the list and space reload.
  3. Each row shows its name, "Saved", or the existing "Deleted after …" line with a Keep button, and for an in-project row "Used in <project> v<N>", linking to the project page at that version.
  4. Keep's accessible name follows Delete's ("Keep your recording “riff.wav” from …", from `aboutRecording`). A successful Keep updates the row in place, moves focus to the row's Play button, and announces "Kept …" in the existing status region. A refused Keep leaves focus on Keep. Delete keeps its current focus behaviour.
- **Patterns to follow:** the page's existing `RecordingsSection` delete flow (confirm, announce, focus) and `SectionBody` loading states.
- **Test scenarios:**
  - Covers AE1. With `/space` at 980 MB and a 40 MB file picked, the server's 409 message shows and the list doesn't change.
  - Saving two files uploads both with `save: true`, then the list shows both as Saved and the space line grows.
  - Covers AE5. Keep on a leftover row turns it to Saved, removes its "Deleted after" line, and announces "Kept …".
  - Keep refused for space shows the message, leaves the row a leftover, and leaves focus on Keep. A successful Keep moves focus to that row's Play button.
  - An in-project row shows "Used in Dm87 v3" as a link and offers no Delete or Keep.
  - A MIDI file picked to save is refused on the page before any upload.
- **Verification:** client tests pass. In the running app (see `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`), save, keep and delete work end to end.

### U5. Pick a saved recording wherever audio is picked

- **Goal:** A saved recording can be a new stem, an edit, a finished mix, or a new project's first stem, and plays in the contribute mixer before sending.
- **Requirements:** R5, R6; AE2; KTD7, KTD9.
- **Dependencies:** U2.
- **Files:**
  - `client/src/components/AudioPicker.tsx`: the "Choose from your recordings" control, shown only inside the context and only when something is offered.
  - A new context and hook, for example `client/src/recordings/savedRecordings.tsx`.
  - `client/src/recordings/upload.ts`: the saved variant of `PickedAudio`, with `uploadAttachments` passing its id through.
  - `client/src/projects/stems.ts` (`fileLine`), and the `Remove …` labels in `StemsPicker.tsx` and `StudioFilePicker.tsx`, read the picked item's name from either variant.
  - `client/src/projects/ContributePage.tsx`: wrap the form, mark taken ids, and load saved picks into the mixer by playback URL.
  - `client/src/projects/NewProjectPage.tsx`: wrap the form and mark taken ids.
  - `client/src/projects/FinishedMixEditor.tsx`: its own provider.
  - Tests: `client/src/projects/ContributePage.test.tsx`, `client/src/projects/NewProjectPage.test.tsx`, `client/src/components/StemsPicker.test.tsx`, `client/src/recordings/upload.test.ts`.
- **Approach:** picking from the list adds the saved variant to the same `onPick` callback, so each page's lists, labels, tags and length warnings work unchanged. Lossless status still comes from the server by content type, so a saved FLAC counts as lossless like an uploaded one. A list that contains only saved picks has nothing to upload. `uploadLists` may still ask for the publish allowance first, which is harmless.
- **Execution note:** start with `upload.test.ts` coverage of the id pass-through, then the pages.
- **Patterns to follow:** `ProjectPage`'s `bytesFromUrl` playback loading for version tracks, and `useAttachmentUploads`'s resume rules.
- **Test scenarios:**
  - On the contribute page for v2, choosing a saved recording in "Add stems" adds a mixer track with its name, and Play starts it with v2's stems. No upload request is made. Removing it drops the track.
  - Sending with a saved new stem posts its existing recording id in `newStems` and its balance, with no presign for it.
  - Covers AE2 (client side). After a saved stem is sent, the saved list offered on another contribute page no longer includes it.
  - A saved recording picked as a stem is not offered again in the same page's edit or finished-mix pickers.
  - Replacing a base stem with a saved recording sends it as the edit with its tags.
  - On Start a project, a saved recording picked as the first stem is sent as version 1's stem.
  - In `FinishedMixEditor`, choosing a saved recording saves the finished mix without an upload.
  - A picker outside any saved-recordings context shows no "Choose from your recordings" control.
  - The single-choice finished-mix picker allows one saved recording, while "Add stems" allows several. A failed list load shows Retry, and Retry loads the list again.
  - A list mixing a saved pick and a computer file uploads only the computer file, and returns both ids in order.
- **Verification:** client tests pass. In the running app, a saved recording used as a stem plays over the base version and appears in the sent version.

### U6. CONCEPTS.md: Saved recording

- **Goal:** Add the new term to the domain glossary and correct the Recording entry.
- **Requirements:** R2, R7, R8.
- **Dependencies:** U3 (the wording follows the built behaviour).
- **Files:** `CONCEPTS.md`.
- **Approach:**
  - Add a "Saved recording" entry under Recordings and projects: audio its owner chose to keep outside any project, private to them, never removed automatically, counted toward a 1 GB allowance while no version uses it, and returned to them when the version or project using it is deleted.
  - In the Recording entry, replace the claim that a version's files always go with the version: a saved recording returns to its owner instead. Limit the 48-hour removal to unsaved leftovers, and say Keep saves one.
- **Test expectation:** none (glossary text).
- **Verification:** the entries agree with R2, R7 and R8 and with the KTDs.

---

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| Types | `npm run typecheck` | Shared DTO changes compile on both sides. |
| Lint | `npm run lint` | Repo lint rules. |
| Server tests | `npm run test -w server` | U1 to U3, plus unchanged project, stem and attachment behaviour. |
| Client tests | `npm run test -w client` | U4 and U5, plus unchanged picker and mixer behaviour. |
| Build | `npm run build` | Client and server build for Render. |
| Running app | Local review per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` | Save, Keep, pick as a stem, delete the version, and watch the recording return. |

No step runs against production.

---

## Definition of Done

- R1 to R9 and AE1 to AE5 each have a passing test named in a unit above.
- Each unit's Verification holds, and every gate in the Verification Contract passes on a branch rebased onto `main` with Track B merged.
- Comments that state the 48-hour rule or "a version's files are deleted with it" as universal are updated where U1 and U3 touch them.
- `CONCEPTS.md` carries the U6 changes.
- No code from abandoned approaches is left in the diff, and no file outside the units' lists is changed except where a Track B merge requires it.
- The PR body notes that raburt3 confirmed the finished-mix return (R7, KTD4) on 2026-12-14.
