---
title: Delete Your Own Version - Plan
type: feat
date: 2026-12-08
topic: delete-own-version
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Delete Your Own Version - Plan

## Goal Capsule

- **Objective:** A musician who added a version to a project can take it back, along with its files, as long as nobody has built on it yet.
- **Means:** an author-only delete route guarded by a short-lived "being removed" mark that the delete and a new send each check after their own write (KTD1, KTD2), plus a Delete action on the version card (KTD6).
- **Product authority:** the Product Contract wins on behavior, the Key Technical Decisions on mechanism. CONCEPTS.md's rule that an attached recording can't be deleted on its own still holds; a version's files go only when the whole version is deleted (R5).
- **Execution profile:** one PR, from a feature branch in a scratch worktree, per CLAUDE.md. Units run in order U1 → U2 → U3 → U4.
- **Stop conditions:** stop and ask if a settled decision turns out unworkable, if the race guard can't be proven by a forced-interleaving test, or if the change would touch a teammate's open work.
- **Who finishes:** `ce-work` builds and verifies the change, and raburt3 decides on merging. Merging to `main` auto-deploys to the live site.
- **Open blockers:** none. This is new development during the 2026-12-07 freeze, on the day of the Dec 8 submission, so raburt3 decides whether it is built.

---

## Product Contract

### Summary

The author of a version gets a Delete action on that version's card on the project page. It works only while no other version is built on it. After a confirmation, the version and all its files are deleted for good, and the tree, needs and feed update to match.

### Problem Frame

A musician who adds a part to someone else's project can't take it back today. Nobody can delete a version, and its recordings are locked while the version uses them. A wrong take, a part built on the wrong version, or a change of mind stays on the project forever. The owner's only lever is withdrawing approval, which leaves the version in place.

### Key Decisions

- **Deletable only while nothing is built on it.** Later versions are full mixes that already contain the deleted part, so removing their base would leave the tree misdescribing them, and deleting them would destroy other people's work. Governs R2, R9. (session-settled: user-directed — chosen over a "removed by author" placeholder node, reattaching later versions to the deleted version's parent, and deleting everything built on it: no one else's work changes, and it is the smallest change before the deadline)
- **Approval does not lock a version.** It is the author's work; the owner's approval goes with it. Governs R3, R4. (session-settled: user-directed — chosen over requiring the owner to withdraw approval first: the version is the author's to take back)
- **The files are deleted with the version.** Governs R5. (session-settled: user-directed — chosen over returning them to My recordings as unused for 48 hours: simplest to explain, at the cost of re-uploading after building on the wrong version)
- **The rule follows authorship, not project ownership.** An owner can delete a later version they added to their own project under the same rule, and the owner cannot delete other people's versions. Governs R1.
- **Version 1 is excluded.** Deleting the original is deleting the project, which is a different feature. Governs R1.
- **Numbers are never reused.** Reuse would make an old link or note point at a different mix. Governs R7.

### Requirements

**Who can delete, and when**

- R1. The author of any version except version 1 can delete it; nobody else can, the project owner included.
- R2. Deleting is possible only while no other version of the project names it as the version it was built on. Otherwise the author sees no working Delete, and the card says the version can't be deleted because someone has built on it.
- R3. Approval and the project being open or closed do not affect whether a version can be deleted.

**Deleting**

- R4. Delete asks for confirmation first, saying the version and its audio and attachments will be deleted and this can't be undone; when the owner approved the version, it says so.
- R5. A confirmed delete removes the version, its audio mix and every MIDI and text attachment for good.
- R6. Once confirmed, the version is gone for every viewer at once, even if removing its files has to be retried later.
- R7. The deleted version's number is not reused, and a link to it opens the project's default version.
- R8. After deleting, the project page shows the version the deleted one was built on and announces that the version was deleted.

**What updates**

- R9. If someone builds on the version after the author opened the page, the delete is refused with the same reason as R2, and nothing is removed.
- R10. Everything derived from the project's versions reflects the deletion on its next load: the version tree, the project's needs, the feed's matched versions and Exquisite link, and My projects.
- R11. Sending a new version built on a deleted version is refused with a message that the version it was built on was deleted, so the sender can pick another base.

### Acceptance Examples

- AE1. **Covers R1, R5, R8.** Riley added v3 on Ana's project, built on v2, and nothing is built on v3. Riley deletes it and confirms. v3 and its files are gone, and the page shows v2 with a "deleted v3" announcement.
- AE2. **Covers R2.** Kai built v4 on Riley's v3. On v3's card Riley sees no working Delete, only the reason: someone has built on it.
- AE3. **Covers R3, R4.** Ana approved Riley's v3. Riley's confirmation mentions the approval; after confirming, v3 is deleted.
- AE4. **Covers R1.** Ana owns the project. On Riley's v3 she sees Approve but no Delete. On v1, her original, nobody sees Delete.
- AE5. **Covers R9.** Riley opens the page, Kai sends v4 built on v3, then Riley confirms Delete. The delete is refused for the R2 reason and v3 stays.
- AE6. **Covers R11.** Kai opened Contribute on v3, and Riley then deleted v3. Kai's send is refused with a message that v3 was deleted.
- AE7. **Covers R7.** After v3 is deleted, a link with `?v=3` opens the default version, and the next new version is v5 if v4 existed, never v3.

### Scope Boundaries

- The owner deleting other people's versions (moderation) is deferred.
- Deleting a whole project, or version 1, is out of scope.
- Undo, a "removed" placeholder in the tree, and reattaching later versions elsewhere are rejected (see Key Decisions).
- Deleting from anywhere but the version's card on the project page, such as My projects, is deferred.
- Considered and not built: a delete landing between a send's base check and its needs lookup gives that send a 500 with Retry, not the "was deleted" message. The retry then gets the right message, so it corrects itself. Worth revisiting if it shows up in practice.
- Considered and not built: after a "built on" refusal, Delete stays on the card until the page reloads. Clicking it again only repeats the message.

### Dependencies / Assumptions

- Building this means lifting the 2026-12-07 development freeze for one feature on the submission day. That is raburt3's call.
- CONCEPTS.md's Version and Recording entries describe versions as permanent and attached recordings as undeletable. They need a line on version deletion once this ships.

### Sources / Research

- CONCEPTS.md: Recording (attached recordings can't be deleted "so no version tree loses its sound"), Version, Version tree.
- `server/src/projects/routes.ts`: has no route that deletes a version, and the approval routes are the closest pattern. New versions number from `currentVersion + 1`, and a missing base gets 404 "Base version not found".
- `server/src/recordings/routes.ts`: `DELETE /recordings/:id` refuses an attached recording with 409, and a recording being deleted stays hidden until the delete finishes.
- `server/src/versionNeeds.ts`: the project's needs are rebuilt from its versions.
- `client/src/projects/ProjectPage.tsx`: a `?v=` that isn't in the tree falls back to the default version.
- `client/src/projects/VersionCard.tsx`: the card already shows the owner's Approve, so it is where Delete goes.

---

## Planning Contract

Product Contract preservation: Product Contract unchanged; one Sources path corrected to `server/src/versionNeeds.ts`.

### Key Technical Decisions

- KTD1. **Delete is a write-then-check guard: mark first, then look for children.** The delete sets an optional `removing` flag on the version, then checks for any version built on it. If it finds one, it clears the flag and refuses (R2, R9). Children include versions whose `parentVersion` is this number, legacy versions numbered one higher with no `parentVersion` (the seed data), and unpublished in-flight children above `currentVersion`. There are no transactions here (the test DB is standalone), so this follows the repo's conditional-write style. The alternative, a new project counter that both sides compare-and-set, would change the line that publishes a version and was rejected.
- KTD2. **Sending a new version re-checks its base after saving and before taking its number.** After the new version's document is saved, and before the `currentVersion` compare-and-set, POST confirms the base still exists and isn't marked `removing`. Otherwise it throws, and the existing rollback removes the new document and releases its files (R11). Each side writes before it reads, so at least one sees the other. Checking after the compare-and-set would burn a version number.
- KTD3. **Pages ignore `removing`.** Only the delete route and POST read the flag. A refused delete then never makes a version vanish and come back, and no read path changes.
- KTD4. **Fixed order for files: release, then delete the document, then remove from storage.** Each attached recording is marked `deleting` with `project` unset and a due `sweepAt`. Then the version document is deleted, then `removeRecording` runs for each file on a best-effort basis (R5, R6). If storage removal fails, the existing sweep finishes it. The reverse order would leave files claimed by a version that no longer exists, which nothing would ever clean up. A retried delete accepts a version that's already marked and files that are already `deleting`, so a delete that crashed partway finishes on retry.
- KTD5. **Built on existing helpers.** `materializeVersionNeeds` runs before anything changes and `refreshNeedsSummary` after (R10), as POST and the needs PUT already do. `projectsRouter` receives the `storage` that `recordingsRouter` already gets. With no bucket configured, files are marked and hidden but nothing is removed from storage, which only happens in local development.
- KTD6. **The client capability is optional, like the other source capabilities.** `deleteVersion?` on `ProjectSource` is present only for the API source, so the demo shows no Delete. The card shows Delete only to the version's author, on a non-root version that nothing is built on. Otherwise the author sees the built-on note (R1, R2).
- KTD7. **Error contract.** Two new exact-text messages live in `shared/src/messages.ts`:
  - **Built on:** a 409 from the delete.
  - **Base deleted:** a 409 from POST, sent when the base number is at or below `currentVersion` with no document behind it, or when the base is marked `removing`.

  A base above `currentVersion` still gets 404 "Base version not found". The client already doesn't offer Retry on these 409s, because `canRetry` retries only `SENT_AT_SAME_MOMENT`.

  For the delete itself:
  - a 404 on a version that is already gone counts as success on the client;
  - version 1 gets a 409;
  - a non-author gets a 403.
- KTD8. **Unchanged on purpose:**
  - `currentVersion` keeps counting up and is never decremented (R7).
  - An omitted `baseVersion` still defaults to `currentVersion`; the client always sends one.
  - Deleting refunds no daily send allowance and leaves `updatedAt` alone, so the project doesn't move up the feed.

### High-Level Technical Design

The delete route's gates and steps:

```mermaid
flowchart TD
  A[DELETE version v] --> B{project exists, v published?}
  B -- no --> N404[404]
  B -- yes --> C{v is 1?}
  C -- yes --> R409a[409 original]
  C -- no --> D{caller is author?}
  D -- no --> R403[403]
  D -- yes --> E[materialize needs; mark removing]
  E --> F{any child, incl. legacy and in-flight?}
  F -- yes --> G[clear mark] --> R409b[409 built on]
  F -- no --> H[mark files deleting, unset project, sweepAt now]
  H --> I[delete version document]
  I --> J[refresh needs summary]
  J --> K[removeRecording each file, best effort] --> OK[204]
```

How the two sides meet. Whichever side writes second sees the other's write:

```mermaid
sequenceDiagram
  participant Del as Delete v3
  participant DB as Mongo
  participant Send as Send v4 on v3
  Del->>DB: mark v3 removing
  Send->>DB: save v4 (parentVersion 3)
  Del->>DB: any child of v3?
  Note over Del: sees v4 -> clear mark, 409 built on
  Send->>DB: re-check v3 exists and not removing
  Note over Send: if Del's check missed v4, Send sees the mark -> rollback, 409 base deleted
```

### Sequencing

U1 adds the flag, the messages and the route. U2 extends POST with the re-check and needs the flag from U1. U3 builds the client on both U1's messages and its route. U4 updates the docs last, describing what shipped.

---

## Implementation Units

### U1. Server: delete your own version

**Goal:** an author can delete a published, non-root version that nothing is built on, along with its files.

**Requirements:** R1, R2, R3, R5, R6, R7, R9, R10; KTD1, KTD3, KTD4, KTD5, KTD7, KTD8.

**Dependencies:** none.

**Files:**
- `server/src/models/contribution.model.ts`: optional `removing` flag.
- `server/src/projects/routes.ts`: `DELETE /projects/:id/contributions/:version`; `projectsRouter(storage)`.
- `server/src/app.ts`: pass `storage` to `projectsRouter`.
- `shared/src/messages.ts`: the built-on and base-deleted texts.
- `server/test/projects.test.ts`: auth and gating matrix, built-on cases, needs summary, race.
- `server/test/attachments.test.ts`: file removal with the S3 mock, a storage failure finishing in the sweep, and a crash-retry.

**Approach:**
1. Parse with the existing `projectId()` and `versionNumber()`, and load the project. A version above `currentVersion`, or with no document, gets 404 "Version not found". Version 1 gets the original-version 409, and a non-author gets 403, following the needs PUT's author check.
2. Run `materializeVersionNeeds`, then set the mark (KTD1). Then run the child check, without the `currentVersion` filter.
3. If a child exists, clear the mark and return 409 built on. If anything throws after the mark is set and before the files are released, clear the mark before rethrowing, so a failed delete never leaves the version refusing new sends. Once the files are released, the mark stays, so a retry finishes the delete.
4. Otherwise, in KTD4's order:
   - release each file (`deleting`, `project` unset, due `sweepAt`);
   - delete the version document;
   - refresh the needs summary;
   - call `removeRecording` for each file on a best-effort basis;
   - return 204.
5. A retry on a version that's already marked, with files already `deleting`, must pass through the same path.

**Patterns to follow:** `setVersionApproval` and the needs PUT in `server/src/projects/routes.ts`; `removeRecording` in `server/src/recordings/removal.ts`; `releaseRecording` for the `sweepAt` shape; the forced-interleaving method in `docs/solutions/best-practices/force-the-interleaving-in-mongo-race-tests.md`.

**Test scenarios:**
- Covers AE1. The author deletes a leaf v3 built on v2. The route returns 204 and v3 is no longer listed. Covers AE7: the next send gets `currentVersion + 1`, never 3.
- Covers AE4. The owner, deleting someone else's version, gets 403. Anyone deleting v1, the author included, gets the original-version 409.
- Signed out gets 401, a bad id gets 400, a wrong origin is refused, and an unpublished or nonexistent version gets 404 (copy the approval matrix).
- Covers AE2. A child with `parentVersion` 3 gets 409 built on, and v3 and its flag are unchanged.
- A legacy child (v4 with no `parentVersion`) blocks deleting v3.
- An in-flight child (above `currentVersion`, saved by a send still in progress) blocks the delete.
- Covers AE3. An approved version on a closed project deletes successfully.
- The project's needs summary drops a need that only the deleted version held, and keeps one that another version still has.
- Version 1's derived needs are materialized first: a legacy project's summary doesn't lose version 1's needs.
- Covers R10. After the delete, the matched feed (`GET /projects?matched=true`) no longer lists v3 among the project's matched versions, and the author's `GET /contributions?mine=true` no longer includes it.
- Covers AE5. Race, forced. A child is inserted through `Contribution.collection` between the mark and the child check. The delete returns 409, the flag is cleared, and no `DeleteObjectCommand` is sent. The test must fail if the child check is removed.
- Attachments suite, with S3 mocked: the mix and each MIDI/text attachment get a `DeleteObjectCommand`, and their recording documents are gone.
- When S3 deletion rejects, the delete still returns 204 and the version is gone. The files stay `deleting` with `project` unset and a due `sweepAt`, and the next sweep removes them.
- Crash-retry: with the version marked and its files already `deleting` before the delete runs, a call completes the delete.
- When the child check throws after the mark is set, the delete returns an error, the mark is cleared, and a later send on that version succeeds.

**Verification:** server tests pass, including the forced race, which is shown to fail without the guard. `npm run typecheck` is clean.

### U2. Server: refuse sending on a deleted base

**Goal:** a send built on a deleted version, or on one being deleted, is refused with the base-deleted message and leaves nothing behind.

**Requirements:** R9, R11; KTD2, KTD7.

**Dependencies:** U1.

**Files:**
- `server/src/projects/routes.ts`: POST contribution pre-check and post-save re-check.
- `server/test/projects.test.ts`: refusal cases and the forced race.

**Approach:**
1. In the existing base check, a base at or below `currentVersion` with no document, or one marked `removing`, gets 409 base deleted. A base above `currentVersion` keeps its 404.
2. After `contribution.save()`, and before the `currentVersion` compare-and-set, re-check the base with the same rule. On failure, throw the same 409 so the existing catch rolls back the document, the claimed files and the daily reservation.

**Patterns to follow:** the existing catch block and the forced `Project.updateOne` spy test in `server/test/projects.test.ts`.

**Test scenarios:**
- Covers AE6. v3 is deleted, then a send with `baseVersion` 3 gets 409 with the base-deleted message. The sender's files remain theirs and unattached, and their daily count is unchanged.
- A base above `currentVersion` still gets 404 "Base version not found".
- A send on a base marked `removing` gets 409 base deleted.
- Race, forced: the base is marked through the raw collection between POST's save and its re-check. POST returns 409, the new version document is gone, its files are released, and `currentVersion` is unchanged. The test must fail without the re-check.
- Sends on existing bases behave as before. The existing contribution tests stay green.

**Verification:** both forced race directions (U1 and U2) pass, and each fails once its guard is removed.

### U3. Client: Delete on the version card

**Goal:** the author sees Delete on their own deletable version, confirms, and lands on the parent version with an announcement. Otherwise they see why the version can't be deleted.

**Requirements:** R1, R2, R4, R8, R9, R11; KTD6, KTD7.

**Dependencies:** U1 (route and messages), U2 (base-deleted message).

**Files:**
- `client/src/api/client.ts`: `deleteVersion(projectId, version)`.
- `client/src/projects/types.ts`: optional `deleteVersion?` on `ProjectSource`.
- `client/src/projects/projectRoutes.tsx`: wire it into the API source only.
- `client/src/projects/VersionCard.tsx`: author-only Delete, pending state, built-on note.
- `client/src/projects/ProjectPage.tsx`: confirm, call, update state, select the parent, announce, focus, stop playback.
- `client/src/projects/ProjectPage.test.tsx`
- `client/src/projects/ContributePage.test.tsx`: a base-deleted row in the "says so without offering Retry" table.

**Approach:**
1. The card shows Delete when the source has `deleteVersion`, the viewer is the version's contributor, the version isn't root, and `childCount` is 0. When the viewer is the author and `childCount` is greater than 0, the card shows the built-on note instead.
2. The confirm text says the version and its audio and attachments will be deleted for good, and adds a line when the version is approved (R4).
3. On confirm:
   - stop playback and the mixer if they involve this version;
   - mark the card pending, using `aria-disabled` and "Deleting…" as Approve does;
   - call `deleteVersion`.
4. On success, or on a 404:
   - drop the version from local state;
   - if it was the open one, select its parent with `replace`;
   - after that selection, announce "Deleted v<N>. Opened v<parent>." through the live region, or "Deleted v<N>." when another version was open, so `select()`'s own "Opened …" announcement doesn't replace it;
   - move focus to the open card's `<h3>`. Give it `tabIndex={-1}` and a ref, and focus it after the re-render, following the `focusAfterDelete` ref-and-effect pattern in `MyProjectsPage.tsx`.
5. On a 409 built on, show that message on the card. On any other failure, show "Couldn't delete v<N>. Try again."

**Patterns to follow:** the recording delete in `client/src/my/MyProjectsPage.tsx` (confirm wording, 404 counted as success, focus after delete); Approve's pending pattern in `VersionCard.tsx`; `patchVersion`, `select()` and `setAnnounce` in `ProjectPage.tsx`; the `window.confirm` spy in `ProjectPage.test.tsx`.

**Test scenarios:**
- Covers AE1. Signed in as the author of leaf v3, the user clicks Delete and confirms. A `DELETE` request goes out, v3 leaves the tree, `?v=` becomes the parent, the status says "Deleted v3. Opened v2." and focus is on v2's card heading.
- Cancelling the confirm sends no request.
- Covers AE3. The confirm text mentions approval when the version is approved, and doesn't when it isn't.
- Covers AE2. The author of a version with a child sees no Delete and sees the built-on note.
- Covers AE4. The owner viewing someone else's version sees no Delete. Nobody sees Delete on v1, and the demo page shows no Delete.
- Covers AE5. The server answers 409 built on, so the card shows the message and v3 stays.
- A 404 is treated as deleted.
- A 500 shows the "Couldn't delete" message, and the version stays.
- Covers AE6. On Contribute, a 409 base-deleted reply shows its message without Retry.

**Verification:** client tests pass. A local browser run confirms the flow end to end (see the Verification Contract).

### U4. Docs: API and concepts

**Goal:** the docs describe deletion.

**Requirements:** R1–R11.

**Dependencies:** U1, U2.

**Files:** `docs/api.md`, `CONCEPTS.md`.

**Approach:**
1. In `docs/api.md`:
   - add the endpoint table row and a section after "Approve or unapprove a version";
   - add the route to the 204-no-body list in Common conventions;
   - give the base-deleted 409 in "Submit a contribution";
   - drop "There is no delete endpoint." or narrow it to projects;
   - say in "Open a project" that `currentVersion` is the highest number ever published, and that versions may since have been deleted;
   - add the new 409 rows to the error table.
2. In `CONCEPTS.md`, add a line each to Version and Recording on author deletion and the built-on rule.

**Test expectation:** none, since this unit is documentation only.

**Verification:** the docs match the shipped behavior. CONCEPTS.md stays a glossary, not a spec.

---

## Verification Contract

- From the worktree root, `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` are all clean.
- Each forced race test (U1, U2) is shown to fail with its guard condition removed, then restored. Record this in the PR.
- Local browser check: an in-memory Mongo on 27018, `npm run seed`, and `npm run dev` with placeholder S3 values, per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`. In the browser:
  1. Sign in as a seeded author of a leaf version, delete it and see the parent open.
  2. Check that a version with a child shows the built-on note.
  3. Check that the owner sees no Delete on someone else's version.

---

## Definition of Done

- Every unit's test scenarios exist and pass, and both race tests are proven to fail without their guards.
- R1–R11 and AE1–AE7 are covered by the tests above. AE7's link fallback is existing behavior, already tested in `ProjectPage.test.tsx`.
- `docs/api.md` and `CONCEPTS.md` describe the shipped behavior.
- No leftover experimental code, debug logging or unused helpers remain in the diff.
- Nothing runs against production. Merging, which deploys, is raburt3's call.

---

## Risks & Dependencies

- **Demo data:** on a locally seeded copy, the shared demo password lets anyone delete Kai's Dm87 v2. `server/src/scripts/demoAudio.ts` can't restore it, because it checks `currentVersion >= 2`. On the live site v2 belongs to the `409` account, whose password is private, so no block is built. Making the script check that v2 exists is deferred.
- **The feed label after deleting the newest version:** `v{currentVersion}` on the feed card can name a deleted number. This is accepted (KTD8).
- **Files after a storage failure:** the sweep finishes their removal only when someone uploads, so they can linger in S3 until then. They're hidden immediately.
- **Freeze:** this lands on submission day, and merging auto-deploys. Keep the PR to these units.
