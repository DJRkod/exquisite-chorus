---
title: Needs belong to each version (branch needs) - Plan
type: feat
date: 2026-12-06
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Needs belong to each version (branch needs) - Plan

## Goal Capsule

- **Objective:** Each branch of a song says for itself what it still needs and what it already has, and is controlled by the person who made it. Musicians find every branch that needs them, and nobody can change another person's branch.
- **Means:** needs stored on each version document, with the project's needs kept as a server-maintained summary for the feed (KTD1, KTD2).
- **Product authority:** raburt3, 2026-12-06 session staging the review issues (reworks issue #47). The other wave-1 lanes (privacy fixes, owner tools, New Project robustness, sign-up and accessibility) are not active scope.
- **Open blockers:** none.
- **Execution profile:** one PR from `feat/branch-needs`, opened after the privacy (`fix/recording-privacy`), owner-tools (`feat/owner-tools-approval-status`) and New Project robustness (`fix/new-project-robustness`) lanes merge; rebase-free merge of `main` into the branch, resolving the conflict points in KTD9.
- **Stop conditions:** stop and ask raburt3 before any command that writes to production (MongoDB Atlas), including the conversion script with `--apply`; stop if a merge conflict leaves it unclear which lane's intent should win.
- **Who finishes:** an implementing agent or raburt3 builds and opens the PR; raburt3 alone merges it and decides whether and when the conversion script runs against production.

---

## Product Contract

Product Contract preservation: Product Contract unchanged (the two Outstanding Questions now name the KTDs that answer them).

### Summary

Needs move from the project to each version. Every version has **needs** (open slots) and **elements** (parts already in the mix). When a collaborator adds a part that fills a need, that need becomes an element of their new version, while the parent version still needs it. A version's author controls its needs, and the feed surfaces any version that needs you.

### Problem Frame

Exquisite Chorus is built on branching: anyone can build on any version, and a contributor owns their branch. But needs are stored once per project, and any contribution overwrites that list, along with the owner's need descriptions. The live-site review found that any signed-in user can rewrite another owner's needs this way. The single list also can't express that v1 still needs bass after one bassist branched from it.

### Key Decisions

- **Needs and elements live on each version.** Governs R1, R2, R3. (session-settled: user-directed — chosen over a single owner-only project list: "the entire point of EC is that a contributor owns their branch of the song and can specify new needs")
- **A filled need moves to an element on the new version.** Governs R3, R4. (session-settled: user-directed — "if a project needs bass, and then a bassist lays down a bass track, the bass need should move to a bass element on the branched version")
- **A contributor can add and remove needs on their own branch.** Governs R5. (session-settled: user-approved — chosen over add-only and over no changes)
- **The author may edit their version's needs later; nobody else can.** Governs R6, R7. (session-settled: user-approved — chosen over needs frozen once sent)
- **Discovery counts every version.** Governs R8, R9. (session-settled: user-approved — chosen over branch tips only and over approved-plus-tips)
- **v1 starts with no listed elements.** The owner's original is not itemised today; listing it is a possible later addition.

### Requirements

**Needs and elements**

- R1. Every version has a list of needs and a list of elements, each a skill from the shared vocabulary. A need may carry the existing optional "Other" description.
- R2. Version 1's needs are what the owner chose when starting the project, and its elements start empty.
- R3. A new version starts from its parent's needs. Each part the contributor says they added ("What did you add?") becomes an element of the new version. Any parent need that part fills is removed from the new version's needs, using the existing family matching, so Saxophone fills a Woodwinds need. The parent version is unchanged.
- R4. A part that fills no need is still added as an element. When one part could fill several needs, it fills one, and the contributor can adjust the result before sending.

**Branch ownership**

- R5. Before sending, the contributor sees the needs their new version will have, and can add needs or remove inherited ones.
- R6. A version's author can later edit that version's needs from its card on the project page. The project owner edits version 1's needs the same way.
- R7. Nobody can change another person's version: not its needs, not its elements. The server refuses any attempt, including from the project owner on someone else's version, and contributing to a project never changes any other version.

**Finding work**

- R8. The feed shows a project when any of its versions needs a skill the viewer plays (with family matching), and the card points to the version or versions that need them.
- R9. A project's "Needs" line shows everything any of its versions still needs. The version cards show each version's own needs and elements.
- R10. The Contribute page offers the chosen base version's needs, not a project-wide list. The pre-ticking of the contributor's own fitting skills keeps working against that version.

**Existing data**

- R11. Existing projects keep working: their current needs become version 1's needs, and later versions' needs and elements follow R3 from their recorded added parts. No one's data is lost or reassigned.

### Acceptance Examples

- AE1. Covers R3, R8. v1 needs Bass and Drums. A bassist branches from v1 with "Bass" added: v2 has element Bass and needs Drums only; v1 still needs Bass and Drums. A second bassist still sees the project in their feed, pointing at v1.
- AE2. Covers R3, R4. v1 needs Woodwinds. A saxophonist adds Saxophone: v2 has element Saxophone, and Woodwinds is no longer needed on v2.
- AE3. Covers R5. When sending v2, the bassist adds "Vocals" and removes "Drums": v2 needs Vocals only.
- AE4. Covers R6, R7. The bassist later adds "Keys" to v2's needs from its card. The project owner can't edit v2's needs, and the bassist can't edit v1's.
- AE5. Covers R7. Any request trying to change a version through a contribution to a different version is refused, and the other version is unchanged. This is the review's #47 scenario.
- AE6. Covers R11. A project created before this change shows its old needs on v1, and its existing versions show the parts their contributors added as elements.

### Scope Boundaries

- Listing the original track's own parts (v1 elements) is not included.
- Who can approve versions is unchanged (the owner).
- Editing a version's audio or its added parts after sending is not included.
- Owner tools for title, tags and close/reopen are the owner-tools lane. This lane owns all needs editing.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers branch needs only. The breakdown below is the current understanding, not a committed roadmap.

- Interim fix: the privacy lane stops contributions from overwriting project needs. This plan replaces that stopgap.
- Owner tools lane (#49, #53): shares the project page; needs editing lives here, not there.
- New Project robustness lane (#52): shares New Project, where version 1's needs are chosen.
- #16 "Exquisite": still to decide; it may read elements.

### Outstanding Questions

- Deferred to Planning: how existing projects are converted, given that production changes need raburt3's go-ahead (for example reading both shapes, as #38 did). Answered by KTD5.
- Deferred to Planning: whether a project-level needs list is kept as a derived summary for the feed query, or the feed queries versions directly. Answered by KTD2.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Needs live on the Contribution document; elements are derived, not stored.** Each Contribution gains `needs` (skill list) and `needNotes` (Other descriptions, the same Map shape `Project.needNotes` uses via `server/src/notes.ts`). `needs` has no schema default, so "absent" marks a version saved before this change (the `genres` field uses the same `default: undefined` pattern). A version's elements are the `skillsAdded` of every version on its lineage except the root, oldest first; the root contributes none (R2), which also keeps the demo's v1 `skillsAdded` out. `skillsAdded` and `parentVersion` never change after sending, so derived elements cannot drift and R7's "not its elements" holds without a write path. Governs R1, R2, R3, R7.
- KTD2. **`Project.needs` and `Project.needNotes` stay, as a server-maintained summary: the union of every published version's needs.** The feed's matched filter, the `need` filter and the `{ status, updatedAt }` index keep working unchanged, and so do the many test fixtures that create a Project without versions. For a project not yet converted, the stored list already equals that union, because derived child needs are always a subset of v1's (KTD5). No client can write the summary: `PATCH` stops accepting `needs`/`needNotes` (KTD6). Union order follows vocabulary order (`SKILLS`); when two versions describe the same Other entry differently, the summary keeps the lowest-numbered version's description. Rejected: querying Contribution documents for the feed, which would need its own legacy fallback, a rewrite of the genre/mood/key/BPM filters and sort, and an unbounded project-id list. Governs R8, R9.
- KTD3. **The summary is recomputed after each needs-changing write, guarded by an optimistic revision counter.** `Project` gains `needsRevision` (number, default 0). Refresh reads the revision and all published versions' needs, computes the union, and sets it only if the revision is unchanged, incrementing it; on a mismatch it re-reads and retries a small bounded number of times. Every project saved before this change has no stored `needsRevision`, and the schema default does not apply to query filters, so a read value of 0 must also match a missing field (`0` or `$exists: false`); otherwise every legacy project's summary would never update. Any later writer's read then follows every earlier version write, so the last successful set is complete. Refresh never fails the user's request: on exhausted retries it logs a warning, and the next needs write or the conversion script's recompute repairs it. Contributions stay serialized by the existing `currentVersion` conditional update.
- KTD4. **One fill rule, shared by client preview, server default and legacy derivation.** A pure function next to `skillsMatch` in `shared/src/vocabulary.ts` takes a need list and the added parts and returns the remaining needs. Each part fills at most one need and each need is filled at most once. An exact match is taken first across all parts, then a family match (`skillsMatch`), each pass taking the first unfilled need in the list's order. So Saxophone added to needs [Woodwinds, Saxophone] fills Saxophone and leaves Woodwinds, and two woodwind parts on [Woodwinds] fill it once. Descriptions of removed needs drop with them (`keptNotes`). Governs R3, R4.
- KTD5. **Conversion is a tolerant read plus materialize-on-first-write; a whole-database script is opt-in and dry-run by default.** On read, a version without stored `needs` gets derived needs: v1 takes the project's stored `needs`/`needNotes`; a later version takes the fill rule applied to its parent's effective needs and its own `skillsAdded` (R11). Reads never write. Before any write that changes a project's version needs (a contribution or a needs edit), the server writes the derived values onto every unconverted version of that project, each with a `needs: { $exists: false }` condition so it is idempotent and never overwrites. This must precede the summary change, because derived v1 needs come from the stored project list. The opt-in script (U5) does the same for all projects and recomputes every summary; it touches production only when raburt3 runs it with `--apply`. Precedent: #38's `tagList` read both genre shapes without a migration. Governs R11.
- KTD6. **API shape: a version-needs endpoint, contribution needs scoped to the new version, and no needs on PATCH.**
  - `PUT /api/projects/:id/contributions/:version/needs` with `{ needs, needNotes? }` sets one published version's needs. Only that version's `contributor` may call it (v1's contributor is the owner), so the owner gets 403 on someone else's version. It answers 404 for a missing project or an unpublished version and 400 for invalid skills or notes. An empty list is allowed. Omitted `needNotes` keeps the descriptions of kept needs. It works on closed projects too, as approvals do. The response is the updated `ContributionDto`.
  - `POST /api/projects/:id/contributions`: `needs` (now may be empty) and a new optional `needNotes` set only the new version's needs. Omitted `needs` means the fill rule applied to the parent's effective needs. Omitted `needNotes` keeps the parent's descriptions of kept needs. The handler writes another version only through the KTD5 materialize step, which stores derived values unchanged and never overwrites stored needs, and `needsUpdate` is deleted.
  - `PATCH /api/projects/:id` rejects `needs` and `needNotes` with 400 like any other non-editable field.
  - `ContributionDto` gains optional `needs` and `needNotes`, present on a project's version list and on create and edit responses, omitted from `GET /api/contributions?mine=true`, which never shows them.
  - `POST /api/projects` keeps requiring at least one need and writes `needs`/`needNotes` onto v1 as well as the summary. `Project.needs` loses its non-empty validator, because a summary can become empty once every version is edited to need nothing.
  Governs R5, R6, R7, R10.
- KTD7. **The matched feed says which versions need you.** For `matched=true` only, after the existing project query, one query loads the published versions of the returned projects (at most 50). The server derives effective needs (KTD5) and adds `matchedVersions` to each `ProjectDto`: version numbers, ascending, whose needs match the viewer's skills with family matching. A project with no versions gets an empty list. Governs R8.
- KTD8. **UI placement.**
  - Feed card: a line under the Needs chips, "Needs you on v1 · v3", each version linking to `/projects/:id?v=N`.
  - Version card: a Needs chip list and an "In this mix" chip list, with the version's own additions marked "+" as the Added chips are today. The author also gets an "Edit needs" button that opens an inline `SkillPicker` with descriptions, plus Save and Cancel, in a new `VersionNeedsEditor` component so `VersionCard` changes stay small.
  - Project header: the Needs line shows the union computed from the loaded versions, so it updates as soon as a card edit saves. It falls back to `project.needs` when there are no versions.
  - Contribute page: "What did you add?" offers the base version's needs first, then the contributor's other skills. Below it, a "Your version will need" `SkillPicker` starts from the fill rule's result and keeps the contributor's own additions and removals when the added parts change.
  Governs R5, R6, R8, R9, R10.
- KTD9. **Merge after the three wave-1 lanes and resolve their overlaps here.**
  - Privacy lane, contributions handler in `server/src/projects/routes.ts`: keep this plan's handler. Keep any test that a contribution leaves the parent and other versions unchanged, but drop or adapt a test asserting the project's `needs` stays identical, because the summary now grows with the new version's needs (KTD2).
  - Owner-tools lane, `ProjectPage.tsx` header and `parseProjectUpdate`/`PATCH`: keep their edit, close and reopen controls and this plan's needs removal from PATCH. The Needs line and version-card needs editing stay this plan's.
  - New Project lane: this plan does not change `NewProjectPage.tsx`; the server writes v1's needs from the same request fields, so no conflict is expected.

### High-Level Technical Design

Where a version's needs come from on read (KTD1, KTD5):

```mermaid
flowchart TB
  A[Version on read] --> B{needs stored?}
  B -->|yes| C[stored needs and descriptions]
  B -->|no| D{version 1?}
  D -->|yes| E[project needs and descriptions]
  D -->|no| F[fill rule: parent's effective needs minus what this version's added parts fill]
```

Writes that change version needs (KTD3, KTD5, KTD6):

```mermaid
sequenceDiagram
  participant C as Client
  participant R as Projects route
  participant V as Contribution docs
  participant P as Project doc
  C->>R: POST contribution or PUT version needs
  R->>V: check authorship or parent (PUT: contributor only)
  R->>V: write derived needs onto unconverted versions (exists-false guard)
  R->>V: save new version, or set this version's needs
  R->>P: contribution only: conditional currentVersion increment
  loop until the revision matches (bounded)
    R->>P: read needsRevision
    R->>V: read published versions' needs
    R->>P: set union summary if revision unchanged, increment it
  end
  R-->>C: ContributionDto with needs
```

### Assumptions

These were inferred during planning without user confirmation; each is a bet for raburt3 to confirm or correct.

- Elements are cumulative along the lineage, because they are "parts already in the mix" (Summary); the card marks the version's own additions. If elements should list only the version's own added parts, U6's derivation narrows to `skillsAdded`.
- A version may be edited to need nothing, including v1, which takes the project out of matched feeds until something is needed again. New projects still need at least one.
- AE5's "refused" means no request can change a version other than the one being created or the caller's own: the contribution route has no way to name another version, and the needs endpoint refuses non-authors with 403. Unknown body fields stay ignored, as today.
- Materializing legacy versions on the first needs write after deploy counts as normal application behavior covered by raburt3's merge and deploy, not a separate production change. Only the whole-database script needs a separate go-ahead.
- The demo audio script's `needs` on Dm87's v2 now set v2's needs. Dm87's v1 keeps needing Bass, so the project's summary becomes Bass, Guitar, Keys, Vocals and Lyrics.
- On the live Dm87 project, R11 is applied literally: the project list that Kai's contribution overwrote becomes v1's needs.

### Considered and Not Built

- A transaction or lock around needs writes: the optimistic revision check (KTD3) covers the race, and the test database is a standalone in-memory server without transactions. Revisit if a stale summary is ever seen in production.
- Removing the tolerant read: it stays until raburt3 has run the conversion (U5) on production and confirmed it; dropping it is a later cleanup.

### Sources and Research

- `server/src/projects/routes.ts`: `parseContribution` accepts `needs`, and the contributions handler applies `needsUpdate` with no owner check (issue #47); the matched feed filters `Project.needs` with `matchingSkills`.
- `server/src/models/project.model.ts`: `tagList` is the tolerant-read precedent; `needs` has a non-empty validator that KTD6 relaxes.
- `server/src/models/contribution.model.ts`: `toContributionDto` already tolerates absent fields on legacy versions (`parentVersion ?? version - 1`).
- `client/src/projects/versionTree.ts`: `buildTree` and `lineage` give the ancestry KTD1's elements need.
- `docs/solutions/best-practices/force-the-interleaving-in-mongo-race-tests.md`: race tests must force the interleaving with a one-time spy and a raw-driver write, not `Promise.all`.
- Local patterns were strong for every layer, so no external research ran.

---

## Implementation Units

### U1. Shared fill rule and API types

- **Goal:** one fill rule and the new request and response fields, shared by server and client.
- **Requirements:** R1, R3, R4; KTD4, KTD6, KTD7.
- **Dependencies:** none.
- **Files:** `shared/src/vocabulary.ts`, `shared/src/projects.ts`, `server/test/vocabulary.test.ts`.
- **Approach:**
  1. Add the fill function beside `skillsMatch`/`matchingSkills`, keeping the file a leaf with erasable syntax only.
  2. In `shared/src/projects.ts`, add optional `needs`/`needNotes` to `ContributionDto`, `needNotes` to `CreateContributionRequest` (and document that `needs` there now means the new version's needs), an `UpdateVersionNeedsRequest`, and optional `matchedVersions` on `ProjectDto`; remove `needs`/`needNotes` from `UpdateProjectRequest`.
- **Patterns to follow:** `skillsMatch`, `matchingSkills` and their doc comments.
- **Test scenarios:**
  - Covers AE1. Needs [Bass, Drums] with Bass added leave [Drums].
  - Covers AE2. Needs [Woodwinds] with Saxophone added leave [].
  - Needs [Woodwinds, Saxophone] with Saxophone added leave [Woodwinds] (exact before family).
  - Needs [Woodwinds] with Saxophone and Clarinet added leave [], Woodwinds filled once and Clarinet filling nothing.
  - Needs [Woodwinds, Flute] with Saxophone and Flute added leave []: Flute takes the exact match first, so Saxophone still fills Woodwinds.
  - Needs [Drums, Tambourine] with Percussion added leave [Tambourine] (first family match in list order).
  - A part that fills nothing (Lyrics on [Bass]) leaves [Bass].
  - Empty needs or empty parts return the needs unchanged, in the original order.
- **Verification:** the shared tests pass, and the server and client typecheck against the new types.

### U2. Version needs storage, derivation and summary refresh

- **Goal:** the server can store, derive, materialize and summarize per-version needs.
- **Requirements:** R1, R2, R3, R7, R9, R11; KTD1, KTD2, KTD3, KTD5.
- **Dependencies:** U1.
- **Files:** `server/src/models/contribution.model.ts`, `server/src/models/project.model.ts`, new `server/src/versionNeeds.ts`, new `server/test/versionNeeds.test.ts`, `server/test/models.test.ts`.
- **Approach:**
  1. Contribution schema: `needs` (skill enum, `default: undefined`) and `needNotes` (Map, as on Project); `toContributionDto` passes them through when given, flattening notes with `plainNotes`.
  2. Project schema: drop the non-empty `needs` validator and add `needsRevision`.
  3. `server/src/versionNeeds.ts`: a pure derivation from a project and its versions to effective needs and descriptions per version (KTD5), a materialize step for one project (KTD5), and a summary refresh (KTD3) that ignores versions above `currentVersion`.
- **Execution note:** write the derivation test-first; it is pure and carries R11.
- **Patterns to follow:** `server/src/notes.ts` (`plainNotes`, `keptNotes`) for descriptions; the conditional-update style of `claimRecording`.
- **Test scenarios:**
  - Covers AE6. A legacy project (needs [Bass, Drums], no stored version needs) with v2 adding Bass derives v1 [Bass, Drums] and v2 [Drums].
  - A legacy grandchild derives from its derived parent, and a legacy version with no `skillsAdded` inherits its parent's needs.
  - A legacy v1 inherits the project's Other description; a legacy child keeps it only while the need remains.
  - Stored needs win over derivation, including a stored empty list.
  - Materializing writes derived needs onto unconverted versions only and leaves a version with stored needs untouched; running it twice changes nothing.
  - Refresh sets the union in vocabulary order with the lowest version's description, and leaves out a version numbered above `currentVersion`.
  - A project inserted through the raw driver without `needsRevision` (as every production project is) gets its summary updated on the first refresh, and the field is stored afterwards.
  - Refresh race, forced per the interleaving learning: a raw-driver revision bump between the read and the set makes the first set match nothing, and the retry stores a union that includes both writes.
  - A Project with empty `needs` now saves; a Contribution saved without `needs` reads back with the field absent, not `[]`.
- **Verification:** derivation, materialize and refresh behave as above against the in-memory database; existing model tests still pass.

### U3. Server writes: create, contribute, edit a version's needs, PATCH

- **Goal:** every write path follows the ownership rules, and no request can change a version it doesn't create or own.
- **Requirements:** R2, R3, R5, R6, R7, R11; KTD5, KTD6. Closes #47.
- **Dependencies:** U2.
- **Files:** `server/src/projects/routes.ts`, new `server/test/branchNeeds.test.ts`, `server/test/projects.test.ts`, `server/test/notes.test.ts`, `server/test/collaboration.test.ts`, `server/test/demoAudio.test.ts`.
- **Approach:**
  1. `POST /projects`: v1 gets `needs`/`needNotes`, the summary keeps the same values, and `needsRevision` starts at 0.
  2. `POST /projects/:id/contributions`: parse optional `needs` (empty allowed) and `needNotes`, validating the notes against the sent or default needs. Materialize, compute the new version's needs (sent, or the fill rule from the parent's effective needs), save, run the existing conditional `currentVersion` increment without any needs fields, then refresh. Delete `needsUpdate`.
  3. New `PUT /projects/:id/contributions/:version/needs` per KTD6: reuse `projectId`/`versionNumber`, look up the version, check `contributor` equals the caller, materialize, set, refresh.
  4. `parseProjectUpdate`: remove `needs`/`needNotes` from the allowed list and the PATCH handler's need-description logic.
  5. Move existing needs tests: contribution-overwrites-needs cases in `projects.test.ts`, `notes.test.ts` and `collaboration.test.ts` now assert the new version's needs and an unchanged parent; PATCH need-description tests move to the new endpoint; `demoAudio.test.ts` expects the summary from the Assumptions.
- **Patterns to follow:** `setVersionApproval` for the version lookup and 403/404 shape; the existing contribution compensation in its `catch`.
- **Test scenarios:**
  - Covers AE1. v1 needs [Bass, Drums]; a contribution on v1 adding Bass with no `needs` makes v2 need [Drums]; v1 still needs [Bass, Drums]; the project summary is [Bass, Drums].
  - Covers AE3. The same contribution sending `needs: [Vocals]` makes v2 need [Vocals]; the summary becomes [Bass, Drums, Vocals].
  - Covers AE4. v2's contributor sets v2's needs to [Vocals, Keys] (200); the owner gets 403 on v2's needs; v2's contributor gets 403 on v1's needs; nothing changed on the refused requests.
  - Covers AE5. A non-owner's contribution with `needs` and `needNotes` leaves v1's needs and descriptions, and every other version, exactly as before (the #47 scenario).
  - Needs edit on an unpublished or missing version returns 404; invalid skills or a description for an unchosen Other entry return 400; an empty list is accepted and the summary shrinks once no version needs a skill.
  - Omitted `needNotes` on a needs edit keeps descriptions of kept needs; on a contribution, the new version inherits the parent's descriptions for the needs it keeps.
  - Covers AE6. On a legacy project (inserted without version needs), the first contribution materializes v1 from the old project needs before the summary changes, so v1 keeps its old needs afterwards.
  - `PATCH` with `needs` or `needNotes` returns 400 and changes nothing; other PATCH fields still work.
  - A contribution to a closed project is still 409; a needs edit on a closed project succeeds.
  - A failed contribution (for example a recording already attached) leaves no new version and an unchanged summary.
- **Verification:** all server tests pass, and #47's request no longer changes anyone else's version.

### U4. Server reads: effective needs on the version list, matched versions on the feed

- **Goal:** clients see every version's needs, legacy versions included, and the feed knows which versions need the viewer.
- **Requirements:** R8, R9, R11; KTD5, KTD7.
- **Dependencies:** U2.
- **Files:** `server/src/projects/routes.ts`, `server/test/branchNeeds.test.ts`, `server/test/projects.test.ts`.
- **Approach:**
  1. `GET /projects/:id/contributions`: attach each version's effective needs and descriptions from the derivation, without writing.
  2. `GET /projects` with `matched=true`: after the existing query, load those projects' published versions in one query, derive, and set `matchedVersions` using `matchingSkills` on the viewer's skills. Other list modes leave the field out.
- **Patterns to follow:** the owner-name batch lookup in the same handler.
- **Test scenarios:**
  - Covers AE1. After the bassist's v2 (needs [Drums]), a second bassist's matched feed shows the project with `matchedVersions` [1]; a drummer's shows [1, 2].
  - A saxophonist matches a version needing Woodwinds through family matching.
  - A version whose needs no longer match the viewer is left out; a project where no version matches is not in the feed (summary filter unchanged).
  - A project created directly without versions still appears in the matched feed with `matchedVersions` [].
  - Covers AE6. The version list of a legacy project shows v1 with the old project needs and v2 with derived needs, and the database is unchanged by the read.
  - `mine=true` and the general list carry no `matchedVersions`.
- **Verification:** feed and version-list tests pass, and the existing filter tests in `projects.test.ts` pass unchanged.

### U5. Opt-in conversion script

- **Goal:** raburt3 can convert every project at a time of his choosing, after seeing exactly what would change.
- **Requirements:** R11; KTD3, KTD5.
- **Dependencies:** U2.
- **Files:** new `server/src/scripts/convertVersionNeeds.ts`, `server/package.json`, `package.json`, new `server/test/convertVersionNeeds.test.ts`.
- **Approach:**
  1. Dry run by default: for each project, print the needs each unconverted version would get and the summary it would set, and write nothing.
  2. `--apply` materializes and refreshes each project using U2's functions.
  3. Load the env file the way `seed.ts` does (`loadSeedEnvFile`, `--env-file`). No `--in-memory` mode: an empty throwaway database would have nothing to convert.
  4. Add `convert:needs` scripts in `server/package.json` and the root `package.json`, following `demo:audio`.
- **Patterns to follow:** `server/src/models/seed.ts` (env loading, `main` guard), `server/src/scripts/demoAudio.ts` (logging).
- **Test scenarios:**
  - A dry run over a legacy project reports v1's and v2's derived needs and leaves the database byte-for-byte unchanged.
  - `--apply` writes the derived needs and the summary; a second `--apply` reports nothing to do.
  - A project already converted is reported as such and not rewritten.
- **Verification:** the script tests pass; nobody runs it against production in this work.

### U6. Project page: version needs, elements, and editing

- **Goal:** each version card shows its needs and what is in its mix, the author can edit the needs there, and the header shows everything any version needs.
- **Requirements:** R1, R2, R6, R7, R9; KTD1, KTD8.
- **Dependencies:** U3, U4.
- **Files:** `client/src/api/client.ts`, `client/src/projects/types.ts`, `client/src/projects/projectRoutes.tsx`, `client/src/projects/demoProject.ts`, `client/src/projects/versionTree.ts`, `client/src/projects/format.ts`, `client/src/projects/VersionCard.tsx`, new `client/src/projects/VersionNeedsEditor.tsx`, `client/src/projects/ProjectPage.tsx`, `client/src/projects/projectPage.css`, `client/src/projects/ProjectPage.test.tsx`, `client/src/projects/versionTree.test.ts`.
- **Approach:**
  1. Client API `setVersionNeeds`; `ProjectSource.setVersionNeeds` (absent in the demo source, so no editor shows there).
  2. An elements helper in `versionTree.ts` over `lineage` (root excluded), and a union-of-needs helper for the header.
  3. `VersionCard` shows Needs and "In this mix"; `VersionNeedsEditor` reuses `SkillPicker` with notes, keeps edits and shows the error on a failed save, and updates the loaded version on success.
  4. The edit button shows only when `viewerId` equals the version's `contributorId`; the server still decides.
  5. The page reuses one card for whichever version is open, so the editor's draft belongs to one version: selecting another version discards it, as Cancel does, and a save always targets the version the draft was opened on.
  5. Demo versions get needs.
- **Patterns to follow:** `toggleApprove`'s pending, message and announce handling in `ProjectPage.tsx`; `SkillPicker` with `notes` as on New Project.
- **Test scenarios:**
  - A version card shows its own needs with descriptions and its cumulative elements, own additions marked; v1 shows no elements.
  - The header Needs line shows the union of all versions' needs in vocabulary order.
  - Covers AE4. The author of v2 sees "Edit needs" on v2 only; the owner sees it on v1 only; another viewer sees none.
  - Saving new needs calls the source with the chosen needs and descriptions, updates the card and the header, and announces the change.
  - A failed save keeps the edited choices, shows the error, and allows retry; Cancel restores the saved needs.
  - An author of both v2 and v3 who opens the editor on v2, changes a need, then selects v3 sees v3's saved needs with the editor closed, and no request is sent for either version.
  - The demo page shows needs and elements but no edit button.
- **Verification:** client tests pass and the page shows per-version needs against a local server.

### U7. Contribute page: base version's needs and the new version's needs

- **Goal:** the contributor works from the base version's needs and decides what their version will need before sending.
- **Requirements:** R3, R4, R5, R10; KTD4, KTD8.
- **Dependencies:** U1, U4.
- **Files:** `client/src/projects/ContributePage.tsx`, `client/src/projects/contributePage.css`, `client/src/projects/ContributePage.test.tsx`.
- **Approach:**
  1. Replace `project.needs` with the base version's needs for options and pre-ticking.
  2. Hold the contributor's added and removed needs separately from the fill rule's default, so changing "What did you add?" re-runs the fill and keeps their choices.
  3. Send `needs` and trimmed `needNotes` with the contribution.
- **Patterns to follow:** the existing `parts`/`chosen` derivation; `filledNotes` from `format.ts`.
- **Test scenarios:**
  - Covers AE1. With base v1 needing [Bass, Drums] and a bassist viewer, Bass is pre-ticked and "Your version will need" shows Drums only.
  - Covers AE2. A saxophonist on a base needing Woodwinds sees Saxophone offered and pre-ticked, and the new version needs nothing.
  - Covers AE3. Adding Vocals and removing Drums sends `needs: [Vocals]`.
  - Unticking the added part puts the filled need back, and a need the contributor removed stays removed.
  - Options come from the base version, not the project: a need only another branch has is not offered first.
  - A retry after a failed send sends the same needs.
- **Verification:** client tests pass and a sent version shows the chosen needs on the project page.

### U8. Feed card points to the versions that need you

- **Goal:** a musician sees which versions need them and goes straight there.
- **Requirements:** R8; KTD7, KTD8.
- **Dependencies:** U4.
- **Files:** `client/src/feed/FeedPage.tsx`, `client/src/feed/feedPage.css`, `client/src/feed/FeedPage.test.tsx`.
- **Approach:** under the Needs chips, render the "Needs you on" line from `matchedVersions`, each link to `/projects/:id?v=N`; render nothing when the list is empty or absent. The Needs chips keep reading the project summary.
- **Patterns to follow:** the card's existing `Link` and chip markup.
- **Test scenarios:**
  - Covers AE1. A project with `matchedVersions` [1] shows "Needs you on v1" linking to `?v=1`.
  - Two matched versions show both links in order.
  - An absent or empty list shows no line and the card is otherwise unchanged.
- **Verification:** feed tests pass.

### U9. Documentation and glossary

- **Goal:** teammates can read the new contract without reading the code.
- **Requirements:** R1, R6, R7, R8; KTD6, KTD7.
- **Dependencies:** U3, U4, U5.
- **Files:** `docs/api.md`, `CONCEPTS.md`.
- **Approach:**
  1. `docs/api.md`: add the needs endpoint to the table and a section for it; rewrite the contribution `needs` paragraph (branch-specific now); document `needNotes`, `ContributionDto.needs`, `matchedVersions`, the PATCH change, and the conversion script with its dry-run default.
  2. `CONCEPTS.md`: add **Need** (an open slot on a version, controlled by the version's author) and **Element** (a part already in a version's mix), and update **Project** so the project's needs are described as the summary of its versions' needs.
- **Test expectation:** none -- documentation only.
- **Verification:** the docs match the shipped behavior and the shared types.

---

## Verification Contract

| Gate | Command or check | Applies to |
| --- | --- | --- |
| Types | `npm run typecheck` from the repo root | all units |
| Tests | `npm test` (server vitest with in-memory MongoDB, client vitest) | U1–U8 |
| Build | `npm run build` | all units |
| Lint | `npm run lint` | all units |
| Local browser check | boot a standalone throwaway MongoDB and run the seed and dev servers against it with `MONGODB_URI` set in the shell, as `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` describes (`npm run seed -- --in-memory` cannot serve: its database stops when the script exits). Create a project as one user, branch it as a bassist with needs changed, and confirm the cards, the header, the second user's feed link, and that another user has no edit button | U6–U8 |
| Conversion dry run | against that same throwaway database, whose seeded contributions have no stored needs, `npm run convert:needs` reports the seeded projects' derived needs and writes nothing | U5 |

Never run the conversion script, the seed or the demo audio script against production in this work.

---

## Definition of Done

- Every unit's test scenarios exist and pass, and all four root commands succeed.
- Each of AE1–AE6 is covered by at least one passing test, traced through the "Covers AE" lines in the units' test scenarios; AE IDs do not appear in test names.
- #47's request (`POST` a contribution with `needs` to someone else's project) leaves every existing version and its descriptions unchanged.
- A project created before the change shows its old needs on v1 and derived needs on later versions, with no manual step.
- No production database write happened; the conversion script defaults to a dry run.
- Plan IDs (R, AE, KTD, U numbers) appear nowhere in code, comments or test names; tests describe behavior in words.
- `llm_logs_raburt3.csv` is not edited by hand, and no teammate's code outside this scope is reformatted.
- Abandoned or experimental code from approaches that did not pan out is removed from the diff.
- The PR description names the three lanes it was merged after and how each conflict point in KTD9 was resolved.

---

## Deferred / Open Questions

These entries are review items left for the author. They do not block implementation.

### From 2026-12-06 review

- **Keep or drop the whole-database conversion script in this PR** — U5 Opt-in conversion script (P3, scope-guardian, confidence 75)

  Existing projects already keep working without it, through the tolerant read and the conversion that happens on a project's first needs write, so the script mainly lets the tolerant read be removed later. Keeping it adds a module, tests, two package scripts and a production-write path that needs its own go-ahead; dropping it means building it later together with that cleanup.
  Change: either keep U5 as planned, or remove U5 with its package scripts, its verification row and its docs, and list it under Considered and Not Built.

- **Empty needs and empty "in this mix" lists have no specified display** — Planning Contract UI placement, project page and Contribute units (P2, design-lens, confidence 75)

  The plan lets any version, v1 included, need nothing, and v1 always lists no parts, so a bare "Needs" label with nothing under it can read as a bug and the contributor who removes every need gets no confirmation.
  Change: name the empty states (for example "Nothing more needed" on a card, "Nothing needed right now" in the header, a one-line note on the Contribute picker, and the "in this mix" list hidden on v1), each with a test.

- **The inline needs editor has no focus or saving-state behavior** — project page unit (P2, design-lens, confidence 75)

  Without it, keyboard and screen-reader users can lose their place when the picker opens or closes.
  Change: opening the editor moves focus to the picker's legend, Save and Cancel return focus to the "Edit needs" button, and the buttons are disabled and marked busy while saving, with a test for the focus return.
