---
title: Open Mix-Only Projects and Edit Stems - Plan
type: feat
date: 2026-12-14
topic: open-mix-only-projects
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Open Mix-Only Projects and Edit Stems - Plan

## Goal Capsule

- **Objective:** Projects made before stems take new versions again. Any version's author can bring its stems in line later, by relabelling, splitting a mix into separate stems or adding stems, without disturbing versions others have built on it.
- **Product authority:** raburt3. This reverses R18 of `docs/plans/2026-12-13-0434-feat-stems-plan.md` ("Old full-mix projects stay mix-only") at raburt3's request on 2026-12-14.
- **Open blockers:** none.
- **Execution profile:** one pull request covering U1–U8. Deploying it is the whole rollout: nothing is run against production by hand, and no stored data changes until an author edits their own version.
- **Stop conditions:** stop and ask if read-time stems cannot keep Dm87's converted versions (and their `premix` fields) exactly as they play today, or if a settled Key Decision proves unbuildable.
- **Who finishes:** the implementing agent builds, verifies and opens the PR; raburt3 reviews and merges.

---

## Product Contract

### Summary

Every version of an old project counts as playing one stem: its full mix. So old projects take new versions right away, and the "made before stems" message goes. A new **Edit stems** action lets a version's author relabel its stems, replace a stem's file with separate stem files, or add stems. Uploading a single full mix as a stem stays allowed, with a gentle nudge toward separate stems.

### Problem Frame

Stems (PR #98) left projects made before them mix-only by design: viewable and playable, but closed to new versions. The server refuses, and the project and contribute pages explain why (`server/src/projects/routes.ts:981`, `client/src/projects/ProjectPage.tsx:650`, `client/src/projects/ContributePage.tsx:228`).

Only Dm87 was converted, by a one-off script. raburt3 has an old project that is just a guitar riff, and it is now frozen. Nothing lets an owner or contributor bring a version's stems up to date afterwards: once a version is sent, its stems are fixed, even in stems projects.

### Key Decisions

- **Old projects open up automatically: each old version's mix becomes its one stem.** Governs R1, R2, R3. (session-settled: user-directed — raburt3: contributions shouldn't be locked out or blocked from going forward; chosen over an owner-only conversion and over keeping R18.)
- **Uploading a single full mix is possible but lightly discouraged.** Governs R8. (session-settled: user-directed — "it should be possible but lightly discouraged to just upload a mix and go from there.")
- **A version's stems can be edited by that version's author.** Governs R4–R7. (session-settled: user-directed — chosen over author-or-owner and owner-only.)
- **Edits change only that version; versions already built on it keep what they played.** Governs R6. (session-settled: user-directed — chosen over locking a version once built on and over descendants following the edit.)

### Requirements

**Opening old projects**

- R1. Every version of a project made before stems plays one stem, its full mix, wherever stems are used: project page, mixer, player, contribute page, Download all and needs.
- R2. That stem is labelled with the parts the version already lists. A version that lists none is labelled "Other instrument". Its credit is the version's author.
- R3. Old projects take new versions like any stems project: the old mix stem can be kept, left out or replaced with an edit, and new stems added. The "made before stems" message and refusal are removed.

**Editing a version's stems**

- R4. On each version, its author has an **Edit stems** action that can relabel any stem, replace a stem's file with one or more new stem files (each labelled), and add stems. It applies to every version, not only old ones.
- R5. Edit stems follows the same rules as sending a version: labels from the shared vocabulary, never Production, Mixing or Mastering; upload limits; lossless checks for Exquisite; and the needs and added parts recomputed for that version.
- R6. An edit changes only that version. Versions already built on it keep playing exactly what they played, including any file the edit replaced. Versions built afterwards start from the edited stems.
- R7. A replaced file is kept while any version still plays it and removed once none does, without anyone asking.

**Nudging toward stems**

- R8. When a stem being sent or edited has several part labels, or is labelled as a full mix, a short hint explains that separate stems let others mix and replace parts, and that they can be added later with Edit stems. Nothing is blocked.

### Acceptance Examples

- AE1. **Covers R1, R3, R2.** Given raburt3's old guitar-riff project with one version, when a contributor opens it, they see "Add your part on top of v1" and the mixer plays one stem, its full mix. An old version that lists no parts (as every pre-stems v1 does) shows as "Full mix (Other instrument)" until its author relabels it with Edit stems, so raburt3's riff needs one relabel to show as Guitar. Sending a bass stem creates v2 playing both.
- AE2. **Covers R4, R6.** Given v1 is a single full mix and v6 was built on it keeping that mix, when v1's author replaces the mix with separate Guitar and Drums stems, v1 plays the two new stems, v6 still plays the old mix, and a new v7 built on v1 starts from Guitar and Drums.
- AE3. **Covers R7.** Given the replaced mix from AE2, when v6 is later deleted and no version plays the mix, the mix file is removed.
- AE4. **Covers R2.** Given an old version that lists no parts, its stem shows as "Other instrument", and its author can relabel it in Edit stems.
- AE5. **Covers R8.** Given a contributor labels one uploaded stem Guitar, Bass and Drums, the hint appears and Send stays enabled.

### Scope Boundaries

- Editing another person's version, by the project owner or anyone else.
- Splitting a mix into stems automatically (source separation).
- Changing a version's other details through Edit stems: its note, how-it-was-made answers and approval keep their existing controls.
- Rewriting versions that were already built on an edited version (R6).

### Dependencies / Assumptions

- Old versions keep their stored full mix. Whether "one stem = its mix" is stored by a conversion or worked out when read is a planning choice. Either way it needs nothing run against production by hand, and Dm87's earlier conversion stays valid.
- `CONCEPTS.md` (Stem, Recording, and the "made before stems" wording) is updated with the build.

### Outstanding Questions

**Resolved in planning**

- Stored conversion vs read-time stem: read-time, written only when the version's author changes it (KTD1, KTD3). Dm87's `premix` fields and stems are untouched; the leftover rule is KTD6.
- Needs and added parts of an edited version: KTD5.
- Where Edit stems lives and what it reuses: KTD7.

### Sources / Research

- `docs/plans/2026-12-13-0434-feat-stems-plan.md`: R18 (reversed here), AE6, KTD4 (`Project.stems` flag), KTD1 and KTD6 (stem inheritance).
- `server/src/projects/routes.ts` (`POST /projects/:id/contributions`, the refusal at line 981), `server/src/scripts/convertDm87Stems.ts` (the earlier in-place conversion and `premix`).
- `client/src/projects/ProjectPage.tsx`, `ContributePage.tsx`, `client/src/components/StemsPicker.tsx`, `StudioFilePicker.tsx`.
- ce-debug diagnosis on 2026-12-14: not a defect; a deliberate decision being reversed.

---

## Planning Contract

Product Contract preservation: R1–R8, AE2–AE5 and the Key Decisions are unchanged. AE1 was reworded on 2026-12-14 at raburt3's request after review of #117: an old version that lists no parts shows as "Full mix (Other instrument)" until its author relabels it. The three Deferred-to-Planning questions are resolved by KTD1, KTD3, KTD5 and KTD7 (see Outstanding Questions).

### Key Technical Decisions

- KTD1. **A version made before stems is read as playing one stem; nothing is converted up front.** One model function (`playedStems`) returns a version's stored stems, or, for a version with a stored `recording` and no `stems`, a single stem: that recording, labelled with the version's own `skillsAdded` minus studio work (Production, Mixing, Mastering), or "Other instrument" when none remain, named "Full mix", played by the version's author, added in that version, at full volume. A version with neither plays no stems. Every reader uses it: the version list, a send's base, Edit stems, balance and finished mix. The stored `recording` is untouched on read, so deploy alone opens every old project, and Dm87 (already stored as stems, with `premix`) reads exactly as today. Chosen over a dry-run-first conversion script, which needs a production run by hand and freezes labels before anyone can fix them. Labels come from the version's own parts, not its whole line, so a version's read-time stem never depends on another version and an edit never changes what a descendant shows (R6). The "Full mix" name tells listeners the file holds every part. The stem also carries an explicit `fromMix` flag, kept wherever the stem is kept, relabelled or stored on the author's first write and never set on any other stem, so code that needs to know a stem is an old full mix reads the flag, never the name (a stem someone names "Full mix" is an ordinary stem). Governs R1, R2, R3.
- KTD2. **`Project.stems` stops gating anything.** The refusal, the "made before stems" message on both pages and `MIX_ONLY_PROJECT` go. New projects still set the flag (it records how the project began, and Dm87's conversion and its test rely on it); the DTO keeps it as information. Governs R3.
- KTD3. **The first write by a version's author stores its stems.** Edit stems, Save balance and the finished-mix routes store the version's read-time stem list (changed as asked) and unset `recording` in one conditional update, matching only while `stems` is absent and `recording` is the mix read. So a version has stored `stems` or a full mix, never both, and the mix moves into the stem list rather than being lost. Only that version is written. Follows the repo's "store derived values before a write that changes them" idiom (`materializeVersionNeeds`). Governs R1, R4, R6.
- KTD4. **Edit stems names each of the version's own stems once.** `PUT /projects/:id/contributions/:version/stems` takes, for every stem the version itself added (`addedIn` = its number), keep with labels and optional name, or replace with one or more labelled files, plus new stems. Stems kept from earlier versions belong to those versions' authors, so they are shown but not editable (the scope boundary on editing another person's version). A replacement takes the replaced stem's place and level. It is a new take by the author (their credit, no edit chain, its own labels), except when one file replaces an edit: that is a new copy of the same edit, so it keeps the original player and the edit chain. New stems are credited to the author at full volume. A request that misses or invents a stem is refused as out of date, like a send (stems plan KTD5). Labels follow R7 of the stems plan; uploads go through the existing claim, so the per-file and daily limits and the lossless facts behind Exquisite apply unchanged. A pure `planStemEdit` in `shared/src/stems.ts` holds the rules, next to `planStems`. Governs R4, R5.
- KTD5. **Added parts and needs change only by what the edit changed.** Before writing, `materializeVersionNeeds` stores every derived need, so changing this version's `skillsAdded` cannot shift what a descendant derives. The new `skillsAdded` is what the new stems add plus any stored part the old stems never explained (an old version's Mixing or Lyrics), so an edit never drops a part it did not touch. The version's needs lose whatever its new stems add that its old stems did not (counted per stem, as a send counts); a part removed by an edit does not bring a need back, as leaving a stem out does not (stems plan R5). The finished-mix routes use the same added-parts rule. Governs R5, R6.
- KTD6. **A file lives while any version plays it.** Deleting a version releases every file it references, own or kept, that no other version of the project plays; deleting a project releases every file any version references, once; Edit stems releases each replaced file after its write, unless another version plays it. Released files go the existing way (back to its owner if saved, else deleted at once by `removeReleased` and the sweep). A version delete releases its own files before it deletes the document, as today, and the stems it only kept after, so a concurrent Edit stems and the delete each check after their own write and one of them sees the other. Three races are closed: a send re-reads its base after saving and refuses with the out-of-date message if the base's stems changed meanwhile, releasing any kept file nobody now plays; and Edit stems, Save balance and the finished-mix routes write only while the version's stem recordings are exactly those read and no delete of it has begun, so a stale write can never bring back a released file, attach files a delete will not see, or set added parts from an old stem list. Governs R6, R7.
- KTD7. **The client treats every version as a stems version.** The version list always carries `stems`, so the project page plays, mixes, waveforms and downloads (Download all) old versions through the stems paths; the single-mix paths (`versionTrack`, `recordingDurationMs`, `recordingOutline`) go. "In this mix" lists, for each `fromMix` stem a version plays (its own or kept), every part the versions before the one that made it added, as an old version lists today; so a full mix keeps listing what it holds after a balance save, an edit or being kept by a child. Edit stems is a `StemsEditor` the author opens from the version card's Edit stems button; the page shows it full width below the version tree (the contribute form's width), the card says editing is in progress, focus moves into the editor and returns to the button on Save or Cancel. It reuses relabel rows built from `SkillPicker`, a `StemsPicker` per replaced stem and one for new stems, the length warning, uploads through `useAttachmentUploads`/`uploadLists`. Chosen over editing inside the card after review: the card's narrow column squeezed each part picker into two columns and made the form many screens tall. Governs R1, R4.
- KTD8. **The stems hint lives in `StemsPicker` and the relabel rows.** A stem with more than one part, or named as a mix, shows one line: separate stems let others mix and replace each part, and they can be added later with Edit stems. It never disables anything. Because `StemsPicker` serves the contribute, new project and Edit stems pages, one helper covers every place a stem is sent or edited. Governs R8.

### High-Level Technical Design

How one old version reads, is built on, and is edited (AE1–AE3):

```mermaid
flowchart TB
  V1["v1 stored: recording = mix, skillsAdded [] (made before stems)"]
  R1["read: stems = [Full mix (Other instrument), raburt3]"]
  V6["v6 stored: stems = [mix kept (addedIn 1), Bass]"]
  E1["Edit stems on v1: replace mix with Guitar + Drums; v1 stored: stems = [Guitar, Drums], recording unset"]
  V7["v7 built on v1 afterwards: keeps Guitar + Drums"]
  D6["delete v6: mix played by nobody, released and removed"]
  V1 --> R1 --> V6
  R1 --> E1 --> V7
  V6 --> D6
```

### Assumptions

- Every pre-stems version 1 has an empty `skillsAdded` (the old create route always stored `[]`), so it reads as "Full mix (Other instrument)" until its author relabels it (AE1, as reworded).
- Old projects are small (a handful of versions), so reading a project's versions for each delete check stays cheap.

### Risks

| Risk | Mitigation |
|---|---|
| A delete or edit removes a file a version still plays | KTD6's "no other version plays it" filter on every release, with tests for AE2/AE3, a kept stem, a saved recording and Dm87's `premix` |
| An edit racing a send leaves the new version playing a released file | Send re-checks its base after saving (KTD6); forced-interleaving test per `docs/solutions/best-practices/force-the-interleaving-in-mongo-race-tests.md` |
| A balance save racing an edit writes the old stem list back | Balance and edit updates match the exact stem recordings read; forced-interleaving test |
| An edit shifts a descendant's derived needs | `materializeVersionNeeds` before the write (KTD5); test that a child's needs are unchanged |
| Old versions' DTOs change shape for other readers | `recordingId` stays as stored; docs/api.md documents the read-time stem |

---

## Implementation Units

| U-ID | Title | Key files | Depends on |
|---|---|---|---|
| U1 | Shared contract | `shared/src/stems.ts`, `shared/src/projects.ts`, `shared/src/messages.ts` | — |
| U2 | Read-time stems and open sends | `server/src/models/contribution.model.ts`, `server/src/projects/routes.ts` | U1 |
| U3 | Edit stems route and first-write storage | `server/src/projects/routes.ts` | U2 |
| U4 | File lifetime | `server/src/projects/routes.ts` | U2 |
| U5 | Client: old projects open | `client/src/projects/ProjectPage.tsx`, `ContributePage.tsx`, `VersionCard.tsx`, `format.ts`, `versionTree.ts` | U2 |
| U6 | Client: Edit stems | `client/src/projects/StemsEditor.tsx` (new), `VersionCard.tsx`, `ProjectPage.tsx`, `client/src/api/client.ts`, `projectRoutes.tsx`, `types.ts` | U3, U5 |
| U7 | Stems hint | `client/src/components/StemsPicker.tsx`, `client/src/projects/stems.ts` | U1 |
| U8 | Docs | `CONCEPTS.md`, `docs/api.md`, `docs/plans/2026-12-13-0434-feat-stems-plan.md` | U2–U7 |

### U1. Shared contract

- **Goal:** One definition of the read-time stem labels, the Edit stems request and its rules.
- **Requirements:** R2, R4, R5; KTD1, KTD4.
- **Files:** `shared/src/stems.ts`, `shared/src/projects.ts`, `shared/src/messages.ts`, `server/test/stems.test.ts`.
- **Approach:** `mixStemLabels(skillsAdded)` (non-studio parts or Other instrument) and the "Full mix" name; `StemEditChoice`, `EditStemsRequest`; `planStemEdit({ current, choices, newStems, author, version })` returning the new list and the replaced recordings, with the same error codes as `planStems` plus one for a replacement with no file; drop `recordingDurationMs`/`recordingOutline` from `ContributionDto`; drop `MIX_ONLY_PROJECT`, add the replacement-needs-a-file message.
- **Patterns to follow:** `planStems`, `applyBalance` in `shared/src/stems.ts`; leaf-module rule in its header.
- **Test scenarios:**
  - Covers AE4. No parts gives Other instrument; Bass and Mixing gives Bass.
  - Relabel keeps recording, player, level; replace with two files gives two entries in its place, at its level, credited to the author with no edit chain.
  - Replacing an own edit with one file keeps the original player and edit chain; with two files, each is the author's own take and adds its labels.
  - Kept stems from earlier versions pass through untouched; naming one is out of date; missing an own stem is out of date.
  - Studio label, empty labels and a replacement with no files are refused.
- **Verification:** shared rules tested under the server's vitest.

### U2. Read-time stems and open sends

- **Goal:** Old versions read as one stem everywhere and old projects take sends.
- **Requirements:** R1, R2, R3; KTD1, KTD2.
- **Files:** `server/src/models/contribution.model.ts`, `server/src/projects/routes.ts`, `server/test/stemsSend.test.ts`, `server/test/openMixOnly.test.ts` (new).
- **Approach:** `playedStems` in the model; `toContributionDto` and `stemsByVersion` emit stems for every version; `checkBase` returns played stems; remove the mix-only refusal; the post-save base re-check compares stem lists (KTD6).
- **Test scenarios:**
  - Covers AE1. An old one-version project lists v1 with one stem (its mix, labelled from its parts, credited to its author); sending a Bass stem that keeps it makes v2 playing both; v1's stored document is unchanged.
  - Covers AE4. An old version with no parts reads as Other instrument.
  - An old version with only attachments reads as playing no stems.
  - Building on an old v2 keeps its mix stem with `addedIn` 2; needs derive as before.
  - A Dm87-shaped version (stems plus `premix`) reads exactly its stored stems.
- **Verification:** existing send suites still pass; the mix-only refusal test is replaced by AE1.

### U3. Edit stems route and first-write storage

- **Goal:** A version's author edits its stems; any author write to an old version stores its stems.
- **Requirements:** R4, R5, R6; KTD3, KTD4, KTD5.
- **Files:** `server/src/projects/routes.ts`, `server/test/openMixOnly.test.ts`, `server/test/stemsVersion.test.ts`.
- **Approach:** `PUT /projects/:id/contributions/:version/stems`: author-only (404/403 as balance), works on closed projects; materialize needs; plan; claim new files; conditional update (stems unchanged, or still the read mix, and not being deleted); release claims on failure; release replaced files (U4); refresh the needs summary; return the version with stems, needs and lossless. Balance and finished-mix routes accept old versions and store their stems the same way.
- **Execution note:** forced-interleaving tests for edit-vs-balance and edit-vs-send.
- **Test scenarios:**
  - Covers AE2. v1 a mix, v6 keeps it; v1's author replaces it with Guitar and Drums: v1 plays them, v6 still plays the mix, v7 built on v1 starts from Guitar and Drums.
  - Covers AE4. Relabel an old v1 to Guitar: `skillsAdded` becomes Guitar, `recording` is unset, the stem keeps its file.
  - Another user gets 403; a kept stem cannot be named; an out-of-date request is refused and releases its claims.
  - An edit that adds Drums removes a Drums need from that version only; a child's derived needs are unchanged.
  - An old version that added Mixing keeps Mixing in `skillsAdded` after adding a stem.
  - Saving a balance or a finished mix on an old version stores its stems.
  - A balance write that lands after an edit read is refused rather than restoring the old list.
  - A finished-mix save that lands after an edit is refused as out of date.
  - An edit that lands after a delete of the version began is refused and releases its claims.
- **Verification:** suite passes; removing the stems-unchanged condition makes the race test fail.

### U4. File lifetime

- **Goal:** Replaced files go once nothing plays them, never before.
- **Requirements:** R6, R7; KTD6.
- **Files:** `server/src/projects/routes.ts`, `server/test/openMixOnly.test.ts`, `server/test/attachments.test.ts`.
- **Approach:** version delete passes every referenced file to `releaseForRemoval` with the leaving version; project delete releases every referenced file; Edit stems releases replaced files; a rolled-back send releases kept files nobody plays.
- **Test scenarios:**
  - Covers AE3. After AE2, deleting v6 removes the mix from storage.
  - Replacing a stem no other version plays removes it at once; one another version plays stays.
  - Deleting a leaf keeps a stem its parent still plays (existing test stays green).
  - Deleting a project removes a replaced file still played only by a descendant.
  - A replaced file its owner saved goes back to their saved recordings.
  - A send whose base was edited after its read is refused, and leaves no file released that a version plays.
  - An edit replacing a mix and a delete of the only other version playing it, interleaved, still remove the mix.

### U5. Client: old projects open

- **Goal:** The project and contribute pages treat old projects like any other.
- **Requirements:** R1, R3; KTD2, KTD7.
- **Files:** `client/src/projects/ProjectPage.tsx`, `ContributePage.tsx`, `VersionCard.tsx`, `format.ts`, `versionTree.ts`, and their tests.
- **Test scenarios:**
  - Covers AE1. A project without the stems flag shows "Add your part on top of v1" and no "made before stems" text; the contribute page shows the form with the mix stem.
  - A "Full mix" stem lists the parts along its version's line under "In this mix", on that version and on a child that keeps it.
  - Play, replay and Download all of an old version go through its stem.

### U6. Client: Edit stems

- **Goal:** Authors edit their version's stems from its card.
- **Requirements:** R4, R5; KTD4, KTD7.
- **Files:** `client/src/projects/StemsEditor.tsx` (new), `client/src/projects/StemsEditor.test.tsx` (new), `VersionCard.tsx`, `ProjectPage.tsx`, `ProjectPage.test.tsx`, `client/src/api/client.ts`, `projectRoutes.tsx`, `types.ts`, `projectPage.css`.
- **Test scenarios:**
  - Only the version's author sees Edit stems.
  - Covers AE4. Relabelling sends keep with the new labels; Save is disabled until something changes and while a stem has no part.
  - Covers AE2. Replacing a stem with two labelled files uploads both and sends a replace naming both.
  - Kept stems from earlier versions are listed without controls.
  - A failed save keeps the picked files and shows why; Cancel returns focus to Edit stems.

### U7. Stems hint

- **Goal:** Nudge toward separate stems without blocking.
- **Requirements:** R8; KTD8.
- **Files:** `client/src/projects/stems.ts`, `client/src/components/StemsPicker.tsx`, `client/src/components/StemsPicker.test.tsx`, `client/src/projects/stems.test.ts`.
- **Test scenarios:**
  - Covers AE5. A stem labelled Guitar, Bass and Drums shows the hint and Send stays enabled.
  - One part shows no hint; a stem named "Full mix" shows it.

### U8. Docs

- **Goal:** Docs match the shipped behaviour.
- **Files:** `CONCEPTS.md` (Recording, Project, Version, Stem), `docs/api.md` (version list, send, Edit stems route, deletes), `docs/plans/2026-12-13-0434-feat-stems-plan.md` (R18, AE6 and KD marked superseded, pointing here).
- **Test expectation:** none -- documentation only.

---

## Verification Contract

| Gate | Command or check | Applies to |
|---|---|---|
| Tests | `npm test` | all units |
| Types | `npm run typecheck` | all units |
| Lint | `npm run lint` | all units |
| Build | `npm run build` | U5–U7 |
| Local browser run | In-memory MongoDB and stubbed S3 per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`, audio clips cut from raburt3's Dm87 stems; an old project inserted without the stems flag. AE1–AE5 in light and dark and at 390px, with screenshots | U5–U7 |

## Definition of Done

- Every unit's test scenarios exist and pass with the existing suites, typecheck, lint and build.
- The browser run covers AE1–AE5 without console errors.
- Nothing needs running against production; Dm87 reads unchanged.
- The PR is open and unmerged.

## Deferred / Open Questions

- Resolved 2026-12-14 (raburt3): AE1 reworded so an old version that lists no parts shows as "Full mix (Other instrument)" until relabelled; the full-mix marker is an explicit `fromMix` flag rather than the "Full mix" name; Edit stems opens full width below the tree.
