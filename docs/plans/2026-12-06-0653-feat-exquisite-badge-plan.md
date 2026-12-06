---
title: The "Exquisite" badge - Plan
type: feat
date: 2026-12-06
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# The "Exquisite" badge - Plan

## Goal Capsule

- **Objective:** Musicians can tell at a glance which versions are studio-quality, fully described, human-made work, and owners have a clear target to aim for.
- **Means:** one shared qualifying rule, evaluated on every read from stored facts that never change plus the project's live tags (KTD1, KTD3); lossless is read from the recording's declared type (KTD2).
- **Product authority:** raburt3, 2026-12-06 session staging the next round (issue #16). The other lanes (#51 upload hardening, #56 input edge cases, #41 MIDI and text files) are not active scope.
- **Execution profile:** one PR from a feature branch off `main`, merged only when raburt3 asks (CLAUDE.md). No schema change, no migration, no production write.
- **Stop conditions:** stop and ask if the work would store the badge as a field, change the in-browser recording format, or need edits to #51's content-check code.
- **Open blockers:** none.

---

## Product Contract

Product Contract preservation: Product Contract unchanged; a Problem Frame was added, and the Outstanding Question is answered by KTD2.

### Summary

A version earns an "Exquisite" badge when its audio is a lossless upload, its sender stated how it was made with AI set to None, and its project is fully tagged. The badge is worked out live, shows on qualifying version cards and on feed cards, and uses Eucalyp's laurel-wreath icon.

### Problem Frame

Versions already carry how-it-was-made sliders and projects carry key, BPM, genre and mood tags, but completing them earns nothing visible, and a listener can't pick out carefully recorded, human-made work from the rest.

### Key Decisions

- **The badge belongs to each version.** Governs R1, R6. (session-settled: user-approved — chosen over a project-wide badge: one AI-assisted contribution shouldn't take it from everyone)
- **AI must be stated as None, and all three sliders must be set.** Governs R3. (session-settled: user-directed — "Only none. Additionally, all sliders must be set")
- **Only lossless uploads qualify; in-browser recordings don't.** Governs R2. (session-settled: user-approved — chosen over switching browser recording to WAV)
- **The icon is Eucalyp's laurel wreath** (Noun Project `laurel-wreath-3154133`, CC BY 3.0, credited like the others). Governs R7. (session-settled: user-directed — picked from rendered candidates)

### Requirements

**Qualifying**

- R1. A version is Exquisite when every rule in R2–R4 holds for it at the moment it is shown.
- R2. Its audio is a lossless upload: WAV, FLAC, AIFF or ALAC. A version with no audio, or with compressed audio (including in-browser recordings), never qualifies.
- R3. Its sender set all three sliders (post-processing, effects, AI), and AI is "None".
- R4. Its project has a key, a BPM, at least one genre and at least one mood.
- R5. The badge is never stored as a fact that can go stale: if a rule stops holding (for example a genre is cleared), the badge disappears without any extra step.

**Showing it**

- R6. Each qualifying version's card on the project page shows the badge. A feed card shows it when at least one of the project's versions qualifies.
- R7. The badge uses the laurel-wreath icon with the word "Exquisite", is readable in light and dark themes, and has an accessible name. The icon is credited in the footer like the others.
- R8. A version that doesn't qualify shows no badge and no warning; explaining what's missing is not part of this work.

### Acceptance Examples

- AE1. Covers R1–R4. A FLAC upload with sliders Raw / Light / None on a project with key, BPM, genre Folk and mood Hopeful shows the badge on its card and on the feed card.
- AE2. Covers R3. The same version with AI "Not stated" or "Minimal" shows no badge.
- AE3. Covers R2. A version recorded in the browser (Opus) never shows the badge.
- AE4. Covers R5. The owner removes the project's only mood; the badge disappears from every version.

### Scope Boundaries

- No filter or sort by the badge in the feed.
- No "what's missing" checklist (R8).
- No change to in-browser recording format.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers #16 only; the rest is the current understanding, not a committed roadmap.

- #51 upload hardening: can proceed in parallel; its content checks may make the lossless test more reliable (it can tell ALAC from AAC by contents rather than by declared type).
- #41 MIDI and text files: MIDI-only and text-only versions have no audio, so they never qualify (R2).

### Outstanding Questions

- Deferred to Planning: how lossless is detected for files already stored (declared content type and file name, versus inspecting the file), and how ALAC is told apart from AAC.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One pure qualifying rule in a new shared leaf module, used by the server and the client.** `shared/src/exquisite.ts`, exposed as the `@exquisite-chorus/shared/exquisite` subpath beside `./vocabulary` and `./recordings`, holds two functions: whether a content type is lossless (KTD2), and whether a version is Exquisite given its three levels, whether its audio is lossless, and its project's key, BPM, genres and moods. The module imports types only, so it stays erasable and loads under Node's type stripping like the other subpaths. Tests live in `server/test/`, where `vocabulary.test.ts` already tests the shared module. Rejected: a server-only rule, because the project page then needs a second copy to update live (KTD3). Governs R1–R4.
- KTD2. **Lossless is read from the recording's stored, declared content type; the browser declares ALAC itself.** WAV, FLAC and AIFF qualify by their base MIME type, ignoring parameters and case: `audio/wav`, `audio/x-wav`, `audio/wave`, `audio/vnd.wave`, `audio/flac`, `audio/x-flac`, `audio/aiff`, `audio/x-aiff`. ALAC and AAC share `.m4a` and `audio/mp4`/`audio/x-m4a`, so the type alone can't separate them. When a picked file's type is one of those, the client reads the file's MP4 sample description in the browser and, when the codec is `alac`, uploads with `;codecs=alac` appended to the type. Server confirm stores the type `HeadObject` reports, and S3 keeps a presigned POST's `Content-Type` as sent. No real parameterized upload has proved this yet, so the Verification Contract includes one real ALAC round trip. An MP4-family type counts as lossless only with that `alac` codecs parameter. Browser-recorded audio (`audio/webm`, `audio/ogg`, Safari's `audio/mp4`) never qualifies. The file name is not used. The declared type is the sender's word, the same trust level as the AI slider. Rejected: inspecting stored files on the server at confirm. That needs ranged S3 reads inside the confirm handler, which #51 is rewriting for its content check. Later, #51's sniffer could verify a declared lossless type against the contents, or reject a mismatch, with no change to this rule. Answers the Outstanding Question. Governs R2.
- KTD3. **Version-intrinsic facts come from the server; the project-tag half is evaluated against live project state.** `ContributionDto` gains optional `losslessAudio` (boolean), present on `GET /api/projects/:id/contributions`, computed from each version's recording via one batched `Recording` lookup. The project page evaluates the KTD1 rule per version from that flag, the version's levels and the page's current `ProjectDto`. `EditProjectForm` replaces only the project in page state (`ProjectPage.setProject`) and does not refetch versions, so a server-computed per-version badge would stay stale after a tag edit. Evaluating it on the client makes AE4 instant. Nothing is stored, which satisfies R5. Governs R5, R6.
- KTD4. **Feed cards read server-computed `exquisiteVersions` on list responses, and the feed badge opens a qualifying version.** `ProjectDto` gains optional `exquisiteVersions` (number[]): the published version numbers (`version <= currentVersion`), ascending, that pass the KTD1 rule. Every `GET /api/projects` variant sets it. Projects whose tags fail the rule get `[]` without a version query. For the rest, one `Contribution` query over at most 50 projects and one `Recording` query by id fill it. This mirrors how `matchedVersions` is attached after the project query. The feed badge shows when the list is non-empty, and it links to `/projects/:id?v=N` for the highest listed version. The project page opens its newest approved version by default, which may not be the one that qualifies, so a plain badge could lead to a page with no visible badge. The detail route `GET /api/projects/:id` does not carry the list, because the project page computes per version (KTD3). Governs R6.
- KTD5. **One `ExquisiteBadge` component and one icon entry, used by both cards.** The laurel PNG joins `ICONS` in `client/src/components/Icon.tsx` under a non-skill name and is credited in `client/src/assets/icons/credits.json` (KTD6). `ExquisiteBadge` renders the masked icon (decorative, `aria-hidden` as every `Icon` is) beside the visible word "Exquisite", which gives the badge its accessible name. It uses the `.badge` pill plus a `.badge.exquisite` modifier with three effects. It adds a gap between the icon and the word. It gives the badge its own colour pair from theme variables, so it doesn't look like Original or Approved. Both pairs keep readable contrast in light and dark themes. `VersionCard` puts it on the first line beside the Original and Approved badges. In `FeedPage`'s `ProjectCard`, it sits on the right of `feed-card-top`, grouped with the `v{n}` label in one non-wrapping group, so the space-between row keeps two children. Governs R6, R7.
- KTD6. **Icon asset and credit.** Source: https://thenounproject.com/icon/laurel-wreath-3154133/ by Eucalyp, collection "Museum Glyph 0000010" (https://thenounproject.com/browse/collection-icon/museum-glyph-0000010-106099/), CC BY 3.0. The 512 px preview https://static.thenounproject.com/png/laurel-wreath-icon-3154133-512.png is downscaled to a 128x128 RGBA PNG at `client/src/assets/icons/laurel-wreath.png`, like the other icons. No generated or redrawn image. Governs R7.

### High-Level Technical Design

```mermaid
flowchart LR
  REC[Recording.contentType] -->|isLossless| SRV[server routes]
  CON[Contribution levels] --> SRV
  PRJ[Project tags] --> SRV
  SRV -->|ContributionDto.losslessAudio| PP[ProjectPage]
  SRV -->|ProjectDto.exquisiteVersions| FEED[FeedPage card]
  RULE[shared exquisite rule] -.used by.-> SRV
  RULE -.used by.-> PP
  PP -->|live ProjectDto after edits| PP
```

The rule runs in two places on purpose. The server runs it for the feed, where it has every fact. The project page runs it so tag edits show at once. Both call the same shared function, so they cannot disagree.

### Assumptions

These are planning bets nobody has confirmed. They are not settled decisions.

- Existing ALAC uploads, stored as plain `audio/mp4` or `audio/x-m4a`, do not get the badge until someone re-uploads them. No backfill script, because the agent has no production access and production holds few such files.
- A WAV or AIFF container that holds compressed audio, such as ADPCM, AIFF-C or MP3 in WAV, counts as lossless by its type. That is rare, and #51's content check is the place to tighten it.
- The badge shows on the open version's card only, not on the small version-tree nodes or their pop-ups. R6 names cards.
- The client has no in-browser recorder today. Older recordings made in the browser are stored as `audio/webm` or `audio/ogg`, so they never qualify.
- Browsers report `.flac`, `.wav` and `.aif` with the types KTD2 lists. A browser that reports an empty type is already refused by `checkAudioFile`, so it can't upload a file that should have qualified.
- The demo project (`client/src/projects/demoProject.ts`) carries no `losslessAudio`, so it shows no badge. Adding one is optional polish.

### Considered and Not Built

- Storing a badge field on versions or projects: R5 rules it out.
- Inspecting stored files on the server, or a script that inspects existing recordings: belongs with #51's content sniffing (KTD2). Would change the call: #51 landing a reusable file-head reader.
- Using the file extension when the type is generic: the name is owner-only, client-supplied and adds nothing the type lacks.
- A badge filter or sort, and a what's-missing checklist: Scope Boundaries and R8.

### Sources and Research

- `server/src/projects/routes.ts`: `matchedVersions` is the pattern for list-only computed fields. `GET /projects/:id/contributions` is where `losslessAudio` is added.
- `server/src/models/project.model.ts` `tagList` and `toProjectDto` resolve legacy single genre and mood values, so the rule reads the DTO's `genres`/`moods`, never the raw fields.
- `server/src/recordings/routes.ts` confirm stores the S3 object's `ContentType`, which is the exact type the browser presigned (`server/src/storage/s3.ts` `eq $Content-Type`).
- `client/src/projects/ContributePage.tsx` and `NewProjectPage.tsx` `handlePick` pass `file.type` as the upload type. `client/src/recordings/upload.ts` sends `take.contentType` to the presign call unchanged.
- `client/src/projects/ProjectPage.tsx` `closeEdit` and `setProject` replace only the project after an edit (KTD3).
- `server/src/scripts/demoAudio.ts` uploads demo audio as `audio/flac`, so seeded demo versions qualify once their sliders and tags are complete.
- `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`: how to click through the app locally without S3.

---

## Implementation Units

### U1. Shared Exquisite rule and API fields

- **Goal:** one rule and the DTO fields every other unit uses.
- **Requirements:** R1–R4; KTD1, KTD2.
- **Dependencies:** none.
- **Files:** `shared/src/exquisite.ts` (new), `shared/package.json` (exports entry), `shared/src/projects.ts` (`ContributionDto.losslessAudio?`, `ProjectDto.exquisiteVersions?`, each documented as present only on the version list or on list responses), `server/test/exquisite.test.ts` (new).
- **Approach:**
  1. Lossless check per KTD2: parse the base type and parameters case-insensitively, tolerate spaces and quoted values (`codecs="alac"`).
  2. Version rule per R2–R4: lossless audio, all three levels present, AI exactly `None`, key and BPM non-null, at least one genre and one mood.
  3. Inputs are plain shapes (levels, a lossless boolean, project tag fields) so the server's lean docs and the client's DTOs both fit without adapters.
- **Patterns to follow:** `shared/src/vocabulary.ts` leaf-module header and erasable-only syntax; the `./recordings` exports entry.
- **Test scenarios:** (this seam catches rule mistakes; it misses wiring, which U2 and U5 cover)
  - Covers AE1. Lossless, levels Raw / Light / None, key, BPM 92, genres [Folk], moods [Hopeful] qualifies.
  - Covers AE2. The same with AI null, then with AI `Minimal`, does not qualify.
  - Post-processing null, or effects null, with AI `None` does not qualify.
  - Covers AE3. `audio/webm;codecs=opus`, `audio/ogg`, `audio/mpeg` and plain `audio/mp4` are not lossless.
  - Each WAV, FLAC and AIFF type in KTD2 is lossless, including upper-case and parameterized forms.
  - `audio/mp4;codecs=alac`, `audio/x-m4a; codecs="alac"` are lossless, and `audio/mp4;codecs=mp4a.40.2` is not.
  - Missing key, null BPM, empty genres, or empty moods each block the badge. Genre `Other` counts as a genre.
- **Verification:** the subpath imports from server and client code, and typecheck passes in all workspaces.

### U2. Server: lossless flag on the version list, Exquisite flag on project lists

- **Goal:** the API supplies what the cards need without storing the badge.
- **Requirements:** R2, R5, R6; KTD3, KTD4.
- **Dependencies:** U1.
- **Files:** `server/src/projects/routes.ts`, `server/test/exquisiteBadge.test.ts` (new, to keep clear of other lanes' edits to `projects.test.ts`).
- **Approach:**
  1. `GET /projects/:id/contributions`: collect the versions' recording ids, load their `contentType` in one query, and add `losslessAudio` to each DTO. A version without a recording, or whose recording is missing, gets false.
  2. `GET /projects`: after the DTOs are built, run the KTD4 computation and set `exquisiteVersions` on every DTO. Use the DTO's resolved `genres`/`moods`, so legacy single values count.
  3. Leave create, needs-edit and `?mine=true` contribution responses unchanged.
- **Patterns to follow:** the `matched` block's batched `Contribution.find` and per-project grouping in the same handler.
- **Test scenarios:** (this seam proves the database lookups and the legacy tag reads; it misses UI rendering)
  - Covers AE1. A project with key, BPM, Folk and Hopeful and a version whose ready recording is `audio/flac` with Raw / Light / None: the version list shows `losslessAudio: true`, and `GET /projects` lists that version in `exquisiteVersions`.
  - A version with no recording, and an Opus recording, show `losslessAudio: false`.
  - Covers AE4. After `PATCH` with `moods: null`, `GET /projects` (as the owner, `mine=true`) shows `exquisiteVersions: []`, with no other request in between.
  - A project with a legacy single `mood` and no `moods` list still counts as having a mood.
  - A qualifying version numbered above `currentVersion` (unpublished) is not listed.
  - Two qualifying versions are listed in ascending order.
  - The matched feed and the plain feed both carry the list, and a project with incomplete tags gets `[]`.
- **Verification:** server tests pass. No model file or index changed.

### U3. Client: declare ALAC when the picked file is ALAC

- **Goal:** an ALAC upload is stored with a type the rule recognizes.
- **Requirements:** R2; KTD2.
- **Dependencies:** U1 (it uses the same MP4-family type list).
- **Files:** `client/src/recordings/uploadType.ts` (new), `client/src/recordings/uploadType.test.ts` (new), `client/src/projects/ContributePage.tsx`, `client/src/projects/NewProjectPage.tsx`.
- **Approach:**
  1. A helper takes a picked `File` and resolves the type to upload with: `file.type` unchanged unless it is an MP4-family type and the file's first audio sample description is `alac`, in which case `;codecs=alac` is appended.
  2. Walk the MP4 boxes with `Blob.slice` reads: top-level headers, skipping `mdat` by size, then `moov` → `trak` → `mdia` → `minf` → `stbl` → `stsd`. Never load the whole file. Any parse failure or a missing box returns `file.type`.
  3. Both `handlePick` handlers await it where they now pass `file.type`. Recorded takes and the mixer's `handleTry` preview are untouched.
- **Execution note:** write the box-walk tests against small hand-built byte arrays first. No real audio fixtures are needed.
- **Patterns to follow:** the injected-deps style of `measureDuration` in `client/src/recordings/upload.ts`.
- **Test scenarios:** (this seam proves parsing; it misses browsers' real MIME reporting, which the browser check covers)
  - An `audio/mp4` file whose `stsd` entry is `alac` resolves to `audio/mp4;codecs=alac`.
  - The same with `mp4a` resolves to plain `audio/mp4`.
  - `moov` placed after a large `mdat` is still found without reading `mdat`'s body.
  - A truncated or malformed MP4 falls back to `file.type` without throwing.
  - `audio/flac` and `audio/wav` files return their type unread.
  - Picking an ALAC file on the Contribute page uploads with the `;codecs=alac` type (mocked upload call).
- **Verification:** client tests pass, and a picked FLAC or WAV still uploads with its type unchanged.

### U4. Laurel icon, credit and `ExquisiteBadge`

- **Goal:** one badge component, credited like every other icon.
- **Requirements:** R7; KTD5, KTD6.
- **Dependencies:** none.
- **Files:** `client/src/assets/icons/laurel-wreath.png` (new), `client/src/assets/icons/credits.json`, `client/src/components/Icon.tsx`, `client/src/components/Icon.test.tsx`, `client/src/components/ExquisiteBadge.tsx` (new), `client/src/components/ExquisiteBadge.test.tsx` (new), `client/src/components/CreditsFooter.test.tsx`, `client/src/index.css` (the `.badge.exquisite` modifier).
- **Approach:**
  1. Download the preview named in KTD6 and resize it to 128x128 RGBA PNG, matching the existing icons' format. Check the result visually.
  2. Add the credit entry: used_for `Exquisite badge`, the icon title "Laurel Wreath", creator Eucalyp, the icon and collection URLs, CC BY 3.0.
  3. Add the icon to `ICONS`, then build the badge from `Icon` and the `.badge.exquisite` classes (KTD5).
- **Patterns to follow:** the `check` icon's credit and `ICONS` entry; theme colors from CSS variables, not hard-coded colors.
- **Test scenarios:**
  - The badge exposes the text "Exquisite", and its icon is hidden from assistive technology.
  - `Icon` draws the new icon name (extend the existing `it.each`).
  - The footer lists 43 credits, and "Laurel Wreath" links to its Noun Project page with "by Eucalyp".
- **Verification:** footer and icon tests pass. The badge is legible in both themes in the browser check.

### U5. Show the badge on version cards and feed cards

- **Goal:** qualifying versions and projects show the badge, and it updates live on the project page.
- **Requirements:** R1, R5, R6, R8; KTD3, KTD4, KTD5.
- **Dependencies:** U1, U2, U4.
- **Files:** `client/src/projects/ProjectPage.tsx`, `client/src/projects/VersionCard.tsx`, `client/src/projects/ProjectPage.test.tsx`, `client/src/feed/FeedPage.tsx`, `client/src/feed/FeedPage.test.tsx`.
- **Approach:**
  1. `ProjectPage` evaluates the shared rule for the open version from `node.losslessAudio`, the node's levels and the current `project`, and passes a boolean prop to `VersionCard`.
  2. `VersionCard` renders `ExquisiteBadge` on its first line when the prop is true, and nothing otherwise (R8).
  3. `ProjectCard` in `FeedPage` renders the badge as a link when `project.exquisiteVersions` is non-empty, placed as KTD4 and KTD5 say.
- **Patterns to follow:** the Original and Approved badges in `VersionCard`; the `matchedVersions` conditional line in `ProjectCard`.
- **Test scenarios:**
  - Covers AE1. A version with `losslessAudio: true`, Raw / Light / None, on a project with key, BPM, Folk and Hopeful shows "Exquisite" on its card.
  - Covers AE2. The same version with AI `Minimal` shows no badge and no warning text.
  - Covers AE4. The owner saves the project edit form with its only mood removed, and the badge leaves the open card without a reload or a version refetch.
  - A feed card with `exquisiteVersions` [2, 5] shows the badge linking to `?v=5`. With an empty or absent list it shows none and the card is otherwise unchanged.
- **Verification:** client tests pass. The browser check shows both cards.

### U6. API docs and glossary

- **Goal:** teammates can read the new fields and the rule without reading code.
- **Requirements:** R1–R6.
- **Dependencies:** U2, U3.
- **Files:** `docs/api.md`, `CONCEPTS.md`.
- **Approach:**
  1. `docs/api.md`: document `losslessAudio` on the version list and `exquisiteVersions` on project lists, plus the `;codecs=alac` convention for uploads.
  2. `CONCEPTS.md`: add **Exquisite version**, worked out on every read and never stored.
- **Test expectation:** none -- documentation only.
- **Verification:** the docs match the shared types.

---

## Verification Contract

| Gate | Command or check | Applies to |
| --- | --- | --- |
| Types | `npm run typecheck` from the repo root | all units |
| Tests | `npm test` (server vitest with in-memory MongoDB, client vitest) | U1–U5 |
| Build | `npm run build`, which proves the new shared subpath resolves for the compiled server | all units |
| Lint | `npm run lint` | all units |
| Local browser check | Run the app locally against a throwaway database, as `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` describes. Make a project with key, BPM, a genre and a mood, and a FLAC version with Raw / Light / None. Confirm the badge on its card and its feed card in light and dark themes, and at a narrow width. Click the feed badge and confirm it opens the qualifying version. Remove the mood and confirm the badge disappears. If no S3 is available, set the recording's content type directly in the throwaway database. | U4, U5 |
| ALAC round trip | When an S3 bucket is available, pick a real ALAC `.m4a`, publish it, and confirm the stored recording's content type ends in `;codecs=alac` and the version shows the badge. If no bucket is available, say so in the PR. | U2, U3 |

Never run the seed, demo audio or conversion scripts against production in this work.

---

## Definition of Done

- Every unit's test scenarios exist and pass, and all four root commands succeed.
- AE1–AE4 are each covered by at least one passing test, traced through the "Covers AE" lines. AE IDs do not appear in test names.
- No database field, index or migration is added, and the badge is never written anywhere (R5).
- The icon is the Noun Project laurel wreath by Eucalyp, credited in the footer. No AI-generated or redrawn image is used.
- Plan IDs (R, AE, KTD, U numbers) appear nowhere in code, comments or test names.
- `llm_logs_raburt3.csv` is not edited by hand, and no teammate's code outside this scope is reformatted.
- Abandoned or experimental code from approaches that did not pan out is removed from the diff.
- The PR description says that #51 can later verify declared lossless types, and that its `handlePick` edits may conflict on one line in each of the two upload pages.

---

## Deferred / Open Questions

These entries are review items left for the author. They do not block implementation.

### From 2026-12-06 review

- **Should compressed audio inside a WAV or AIFF file get the badge?** — Assumptions, WAV/AIFF containers vs R2 (the lossless-upload rule) (P2, coherence, confidence 100)

  R2 says compressed audio never qualifies. The plan judges lossless by declared type, so a WAV or AIFF file that holds compressed audio (ADPCM, AIFF-C, MP3 in WAV) would get the badge. These files are rare. The recommendation is to read R2's format list as the rule and accept the gap, which #51's content check can close later. The alternative is to have the browser also read WAV and AIFF headers and declare compressed ones, which makes U3 larger.
