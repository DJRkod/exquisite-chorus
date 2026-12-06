---
title: Several genres and moods per project - Plan
type: feat
date: 2026-12-05
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Several genres and moods per project - Plan

## Goal Capsule

- **Objective:** A project owner can describe a track with every genre and mood that fits it, and musicians browsing the feed find it under any of those genres.
- **Means:** projects store genre and mood lists, and the server reads both the old single-value shape and the new list shape, so no production data has to change at deploy (KTD1, KTD2).
- **Product authority:** raburt3, in the 2026-12-05 session that staged wave 1 (issue #38). The surrounding wave-1 areas (#40 sliders, #39 Samples, #11 feed look) are not active scope.
- **Execution profile:** one PR from a feature branch, closing #38. Merging it auto-deploys `main` to Render; that deploy writes nothing to existing documents.
- **Stop conditions:** stop and ask raburt3 before running anything against the production database, including the seed. Stop if a change would alter a Product Contract rule.
- **Who finishes:** the implementer opens the PR; raburt3 reviews and merges. Teammates' PRs are not merged by the implementer.
- **Open blockers:** none.

---

## Product Contract

### Summary

A project's single genre and single mood become lists with no upper limit. Picking a fifth or later genre or mood asks for confirmation first. Existing projects carry their current genre and mood over as one-item lists.

### Key Decisions

- **No cap, with a warning from the fifth pick on.** Governs R2, R3. (session-settled: user-directed — chosen over a cap of 3 or of 2: owners decide what's accurate; the warning discourages tag spam without forbidding it)
- **"Other" keeps one typed description per list.** Governs R4. An owner who picks Other among their genres types one description for it, as today.

### Requirements

**Choosing**

- R1. On New Project, an owner can pick any number of genres and any number of moods, including none.
- R2. Picking a fifth genre, or any genre after that, first asks: "Users may see a large number of genres as spam rather than accuracy. Pick anyway?" Declining leaves that genre unpicked.
- R3. The same rule applies to moods, with the wording "Users may see a large number of moods as spam rather than accuracy. Pick anyway?"
- R4. When Other is among the picked genres, the owner can type one optional genre description, with the existing 40-character rule; the same goes for moods. Unpicking Other discards its description.

**Showing and finding**

- R5. A project's tag line (feed card and project page) shows every picked genre and mood. Other is shown as its typed description when there is one.
- R6. The feed's genre filter shows a project when any of its genres is the chosen one.
- R7. The New Project review step lists every picked genre and mood.

**Existing data and the API**

- R8. Every existing project keeps its genre and mood: a set value becomes a one-item list, and no value becomes an empty list. The same goes for their descriptions.
- R9. The server rejects an unknown genre or mood and a description without Other, as it does today, and never stores the same genre or mood twice in one project.

### Acceptance Examples

- AE1. Covers R1, R5. An owner picks Folk and Ambient, and Hopeful and Melancholy. The feed card's tag line reads "Folk · Ambient · Hopeful · Melancholy", in some readable form.
- AE2. Covers R2. An owner has four genres and picks a fifth. The warning appears; they press Cancel and the fifth stays unpicked. They pick it again and accept, and it is added. A sixth pick asks again.
- AE3. Covers R6. A project tagged Folk and Ambient appears under both the Folk and the Ambient feed filters.
- AE4. Covers R8. A project saved before this change with genre Rock and mood Epic loads showing Rock and Epic, and the Rock filter still finds it.

### Scope Boundaries

- No cap and no server-side limit beyond what R9 needs. The warning is a client confirmation only.
- No mood filter on the feed (still out of scope from #35).
- Editing genres and moods after a project is created stays out of scope, as today.
- Small server cleanup that rides along: replace the bare "Other" string for genre and mood with one shared constant, and keep need-description checks in one place rather than two (left over from the #35 review).

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers #38 only. The rest is the current understanding, not a committed roadmap.

- #40 contribution sliders: can proceed independently of this work.
- #11 feed look: can proceed independently; both touch the feed card, so whichever merges second resolves a small conflict.
- #16 "Exquisite" badge: depends on this work. Its "complete metadata" rule will read "at least one genre and one mood".
- #41 MIDI and text files: still to decide; it edits New Project too, so it is planned after this merges.

### Outstanding Questions

- Deferred to Planning: how existing documents are converted (a one-off script, or reading both shapes), given the production database is only changed with raburt3's go-ahead.

---

## Planning Contract

**Product Contract preservation:** Product Contract unchanged. Its one planning-deferred question (how existing documents are converted) is answered by KTD1: reading both shapes needs no conversion at all.

### Problem Frame

Each project stores one `genre` and one `mood` string, and production on MongoDB Atlas already holds projects in that shape. The feed filter, the tag line and New Project all assume one value. Changing the shape must not lose an existing project's tags or need a database write that raburt3 has not chosen to run.

### Key Technical Decisions

- KTD1. **Read both shapes; new writes use lists.** New fields `genres` and `moods` (string arrays) hold the lists. The old `genre` and `mood` fields stay declared in the Mongoose schema as legacy fields, never written with a value again. One normalizer turns a stored project into lists: a non-empty `genres` wins, otherwise a legacy `genre` becomes a one-item list, otherwise the list is empty (same for moods). `toProjectDto` is the only caller, so every read path (lean and hydrated) gets it. This satisfies R8 at deploy time with zero production writes. The legacy paths must stay in the schema, because Mongoose's strict mode drops updates (including `$unset`) to undeclared paths.
- KTD2. **Every write that sets a list also unsets the legacy field.** Create writes `genres`/`moods` only. PATCH that sends `genres` or `moods` (including an empty list or `null`) also `$unset`s `genre` or `mood`. Without this, clearing the list on an old project would bring the legacy value back through KTD1.
- KTD3. **The feed filter matches either shape.** `GET /api/projects?genre=X` matches projects where `genres` contains X or legacy `genre` equals X (an `$or` added to the filter's `$and` list, alongside the existing `need` clause). The `mood` query works the same. The query parameters stay single-valued and keep their names (R6, AE3, AE4).
- KTD4. **API fields are renamed, not overloaded.** `ProjectDto`, `CreateProjectRequest` and `UpdateProjectRequest` replace `genre`/`mood` with `genres`/`moods` (string arrays). `genreNote`/`moodNote` keep their names and single-string shape (Key Decision on Other). PATCH accepts `[]` or `null` to clear a list, matching the documented "null clears optional metadata" rule. The client is the only consumer and ships in the same deploy (Express serves `client/dist`), so no compatibility alias is kept.
- KTD5. **Description rules live in `server/src/notes.ts`.** The rule "a genre or mood description needs Other in its list" moves out of `routes.ts` (`tagNoteFor`) into `notes.ts` next to `parseTagNote`, and both create and PATCH call that one function. A shared `OTHER` constant in `shared/src/vocabulary.ts` replaces the bare `'Other'` strings for genre and mood on server and client. This is the server cleanup the Scope Boundaries name.
- KTD7. **One picker component for both lists.** A new `TagPicker` (checkbox group in a fieldset, mirroring `SkillPicker`'s markup and its "unticking Other discards the description" rule, with `NoteInput` for the Other description) serves both genres and moods on New Project. The warning from R2/R3 lives in it, using `window.confirm` as `MyProjectsPage` already does for deletes. The threshold (a pick that would make five or more) is a client-only constant, per Scope Boundaries.

### High-Level Technical Design

How a project's genres travel between the two stored shapes and the API:

```mermaid
flowchart TB
  A[Stored project] --> B{genres non-empty?}
  B -->|yes| C[genres]
  B -->|no| D{legacy genre set?}
  D -->|yes| E[one-item list]
  D -->|no| F[empty list]
  C --> G[ProjectDto.genres]
  E --> G
  F --> G
  H[POST or PATCH with genres] --> I[set genres]
  I --> J[unset legacy genre]
  K[Feed filter genre=X] --> L[genres contains X OR legacy genre = X]
```

Moods follow the same paths.

### Assumptions

- "Keep need-description checks in one place rather than two" refers to the Other-description rule for genre and mood, which today runs in `tagNoteFor` in `routes.ts` while the rest of the description rules sit in `notes.ts` (KTD5). Need descriptions (`parseSkillNotes`) are already in one function and stay as they are.
- Lists are kept in vocabulary order (the order of `GENRES` and `MOODS`), as `SkillPicker` does for needs. AE1's "in some readable form" allows this order. The server de-duplicates and keeps the order it was sent.
- The New Project review step labels its rows "Genres" and "Moods" and joins values with ", ", showing Other as its typed description when there is one (R5, R7).
- The seed keeps its seven projects' tags, each as a one-item list. Adding second genres to seed projects is left out to keep the teammate-owned demo data unchanged in meaning.

### Implementation Scope Boundaries

- Considered and not built: accepting the old single `genre`/`mood` keys on POST for a browser tab left open across the deploy. The client and server deploy together and such a tab is rare; a report of a lost tag would change this.
- Considered and not built: an index on `genres`. The feed already filters by status and sorts by `updatedAt` with a limit of 50, and the collection is small.

#### Deferred to Follow-Up Work

- An opt-in conversion script (dry run by default, writes only with `--apply`, never wired into build, start or deploy) and, after raburt3 has run it on production, removal of the legacy `genre`/`mood` read branch and schema paths. Nothing in this plan needs either: reading both shapes already keeps every existing project's tags.

### Sources

- `server/src/projects/routes.ts`: `parseCreateProject`, `optionalTag`, `tagNoteFor`, the list filter and PATCH note-cleanup loop.
- `server/src/models/project.model.ts`: schema and `toProjectDto`.
- `client/src/projects/format.ts`: `customTag`, `projectTagList`, `projectTags`, the one tag-line helper used by the feed card, project page and My Projects.
- `client/src/components/SkillPicker.tsx`, `client/src/components/NoteInput.tsx`: picker and description patterns.
- `client/src/my/MyProjectsPage.tsx`: existing `window.confirm` pattern.
- `server/src/models/seed.ts`: the seed data and its vocabulary check.
- `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`: how to check the change in the running app with a throwaway database.

---

## Implementation Units

### U1. Shared contract and project model

**Goal:** Projects store and serialize genre and mood lists while reading old documents unchanged.

**Requirements:** R8, R9; KTD1, KTD4, KTD5.

**Dependencies:** none.

**Files:**
- `shared/src/vocabulary.ts` (add `OTHER`)
- `shared/src/projects.ts` (`ProjectDto`, `CreateProjectRequest`, `UpdateProjectRequest`)
- `server/src/models/project.model.ts`
- `server/test/models.test.ts`
- `server/test/vocabulary.test.ts`

**Approach:**
1. Add `OTHER` to `vocabulary.ts`, keeping the file a leaf with erasable syntax only.
2. Replace `genre`/`mood` with `genres`/`moods` in the three shared types. Update the `genreNote`/`moodNote` doc comments to "when the list includes Other".
3. In the schema, add `genres`/`moods` as string arrays with the `GENRES`/`MOODS` enums. Keep `genre`/`mood` declared, marked legacy in a comment.
4. Add the normalizer (KTD1) and use it in `toProjectDto`. `ProjectDto` no longer carries `genre`/`mood`.

**Patterns to follow:** the `needs` array path (enum on a `[String]`), `plainNotes` handling both stored shapes.

**Test scenarios:**
- A project created with `genres: ['Folk', 'Ambient']` and `moods: ['Hopeful']` serializes with those lists.
- A project created with no tags serializes `genres: []`, `moods: []`, `genreNote: null`, `moodNote: null`.
- Covers AE4. A document inserted raw through the collection with `genre: 'Rock'`, `mood: 'Epic'` and no list fields serializes as `genres: ['Rock']`, `moods: ['Epic']`, read both lean and hydrated.
- A raw legacy document with `genre: 'Other'` and `genreNote: 'Shoegaze'` serializes as `genres: ['Other']` with the note.
- An unknown entry inside `genres` or `moods` fails schema validation.
- `OTHER` equals the last entry of both `GENRES` and `MOODS`.

**Verification:** model and vocabulary tests pass; the old `genre: null` / `mood: null` DTO expectations are replaced by list expectations.

### U2. Project routes: create, list filter, PATCH

**Goal:** The API accepts, validates, filters and edits genre and mood lists.

**Requirements:** R1, R4, R6, R8, R9; KTD2, KTD3, KTD4, KTD5.

**Dependencies:** U1.

**Files:**
- `server/src/projects/routes.ts`
- `server/src/notes.ts`
- `docs/api.md`
- `server/test/projects.test.ts`
- `server/test/notes.test.ts`
- `server/test/collaboration.test.ts` (fixture only)

**Approach:**
1. Add a list parser beside `optionalTag`: absent means not sent; otherwise an array of vocabulary strings, de-duplicated in sent order, else 400 with the existing "selected from the available options" wording.
2. Move the Other-description rule into `notes.ts` as one function that takes the description and the list (KTD5). Create and PATCH both call it.
3. Create: parse `genres`/`moods`, store them, check descriptions against them.
4. List: replace `filter.genre = …` and `filter.mood = …` with the either-shape clauses (KTD3). Push them and the existing `need` clause onto one `$and` list so none overwrites another.
5. PATCH: allow `genres`/`moods` keys in place of `genre`/`mood`. Read legacy fields in the `existing` projection and normalize them, so the after-write list decides whether a description stays. Sending a list also unsets the legacy field (KTD2). A list without Other drops its stored description, as today.
6. Update `docs/api.md`: create body, `ProjectDto` fields, PATCH fields, and that `genre`/`mood` filters match any entry in the list.

**Patterns to follow:** `parseNeeds` for array validation and de-duplication; the existing set/unset split in the PATCH handler.

**Test scenarios:**
- Covers AE1. POST with `genres: ['Folk', 'Ambient']`, `moods: ['Hopeful', 'Melancholy']` returns 201 with those lists.
- POST with five or more genres succeeds (no server cap).
- POST with `genres: ['Rock', 'Rock']` stores `['Rock']` once.
- POST with `genres: ['Polka']`, `genres: 'Rock'` (not an array) or `genres: [1]` returns 400.
- POST with `genreNote` and `genres` lacking Other returns 400; with Other included it is stored.
- POST with no tags stores empty lists.
- Covers AE3. Projects tagged `['Folk', 'Ambient']` appear under both `?genre=Folk` and `?genre=Ambient`, not under `?genre=Rock`.
- Covers AE4. A raw legacy document with `genre: 'Rock'` appears under `?genre=Rock`.
- `?genre=Rock&need=Bass` with `matched=true` still requires both the genre and the need (the `$and` list keeps both).
- `?mood=Driving` matches a list entry and a legacy value; `?genre=Other` still finds Other projects.
- PATCH `genres: ['Rock', 'Jazz']` replaces the list and returns it.
- PATCH `genres: []` on a raw legacy `genre: 'Rock'` document returns `genres: []`, and a later GET still shows `[]` (the legacy field is gone).
- PATCH `genres: ['Rock']` on a project with `['Other']` and `genreNote` drops the note.
- PATCH `genreNote` alone on a legacy `genre: 'Other'` document is accepted.
- PATCH with the old `genre` key returns 400 (not an editable field).
- notes.ts: the moved description rule rejects a description without Other and accepts one with Other in the list.

**Verification:** server suite passes; `docs/api.md` describes lists everywhere it described single values.

### U3. Seed data

**Goal:** The demo seed writes the list shape.

**Requirements:** R8.

**Dependencies:** U1.

**Files:**
- `server/src/models/seed.ts`
- `server/test/models.test.ts` (seed assertions, if any check genre or mood)

**Approach:** `SeedProject` carries `genres`/`moods` lists, each project's current value as a one-item list (Assumptions). `validateVocabulary` checks every list entry.

**Test scenarios:**
- Seeding an in-memory database produces projects whose DTOs carry one-item `genres`/`moods` lists matching today's seed values.
- An unknown genre in a seed list makes `validateVocabulary` throw.

**Verification:** seed tests pass; `npm run seed -- --in-memory` completes.

### U4. Tag line and existing client fixtures

**Goal:** Every place that shows a project's tags shows all its genres and moods.

**Requirements:** R5; KTD5.

**Dependencies:** U1.

**Files:**
- `client/src/projects/format.ts`
- `client/src/projects/format.test.ts`
- `client/src/projects/demoProject.ts`
- `client/src/feed/FeedPage.tsx` (the `'Other'` literal in the empty state becomes `OTHER`)
- `client/src/feed/FeedPage.test.tsx`, `client/src/my/MyProjectsPage.test.tsx`, `client/src/projects/ContributePage.test.tsx`, `client/src/projects/ProjectPage.test.tsx` (fixtures)

**Approach:** `customTag` maps a whole list, putting the typed description in place of Other. `projectTagList` lists BPM, key, every genre, then every mood. The feed card, project page and My Projects already share this helper, so none of them changes beyond fixtures. The feed's genre chips and `listProjects` keep their single `genre` query.

**Test scenarios:**
- Covers AE1. `projectTags` for `genres: ['Folk', 'Ambient']`, `moods: ['Hopeful', 'Melancholy']` and no BPM or key reads "Folk · Ambient · Hopeful · Melancholy".
- `genres: ['Other', 'Rock']` with `genreNote: 'Shoegaze'` reads "Shoegaze · Rock".
- `genres: ['Other']` with no note shows "Other".
- Empty lists and no BPM or key give `null`.
- Feed card test: a project with two genres shows both in its tag line.

**Verification:** client suite passes with all fixtures on the list shape.

### U5. New Project: pick several genres and moods

**Goal:** An owner picks any number of genres and moods, is warned from the fifth pick on, and sees them all in the review.

**Requirements:** R1, R2, R3, R4, R7; KTD7.

**Dependencies:** U1, U4.

**Files:**
- `client/src/components/TagPicker.tsx` (new)
- `client/src/components/tagPicker.css` (new, if `skillPicker.css` cannot be shared)
- `client/src/components/TagPicker.test.tsx` (new)
- `client/src/projects/NewProjectPage.tsx`
- `client/src/projects/NewProjectPage.test.tsx`

**Approach:**
1. `TagPicker` takes the vocabulary list, the chosen list, the Other description, a noun for the warning ("genres" or "moods"), and change callbacks. It keeps choices in vocabulary order. Unticking Other clears the description.
2. Ticking an entry when four or more are already chosen calls `window.confirm` with the R2/R3 wording. Declining leaves the entry unticked.
3. In `NewProjectPage`, `Details` holds `genres`/`moods` lists in place of the single selects, and `chooseTag` is removed. `toRequest` sends non-empty lists only, and a description only when its list includes `OTHER`.
4. The review rows show every chosen genre and mood (Assumptions).

**Patterns to follow:** `SkillPicker` (fieldset, legend, checkbox list, description reveal), `NoteInput`, `MyProjectsPage`'s `window.confirm`.

**Test scenarios:**
- Covers AE2. With four genres ticked, ticking a fifth calls `confirm` with the genre wording. Returning false leaves it unticked. Ticking again and returning true adds it. A sixth asks again.
- The mood picker uses the mood wording.
- Ticking the first through fourth entries never calls `confirm`.
- Unticking back to four, then ticking another, asks again.
- Ticking Other reveals "Describe genre". Unticking Other hides it, and re-ticking shows an empty box.
- Covers AE1. Publishing with Folk, Ambient, Hopeful and Melancholy sends `genres: ['Folk', 'Ambient']`, `moods: ['Hopeful', 'Melancholy']` (vocabulary order).
- With no genres or moods ticked, the request has no `genres`, `moods` or description keys.
- Other plus a description sends `genreNote`. A description typed and then Other unticked sends none.
- The review step lists every chosen genre and mood, with Other shown as its description.

**Verification:** the existing New Project tests are updated to the picker and pass, alongside the new picker tests.

---

## Verification Contract

| Gate | Command (repo root) | Proves |
|---|---|---|
| Types | `npm run typecheck` | shared, server and client agree on the list fields |
| Lint | `npm run lint` | oxlint clean |
| Tests | `npm test` | server (mongodb-memory-server) and client (Vitest) suites, including the scenarios above |
| Build | `npm run build` | client and server build for the Render deploy |
| Running app | throwaway in-memory MongoDB + `npm run seed` + `npm run dev`, per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` | New Project with five genres shows the warning; the feed card shows every tag; the genre chips find a multi-genre project under each genre |

No gate touches the production database.

---

## Definition of Done

- All Verification Contract gates pass.
- AE1 to AE4 are each covered by at least one named test (U1, U2, U4, U5).
- No code path writes a value to the legacy `genre` or `mood` fields, and every write of a list unsets the matching legacy field.
- `docs/api.md` matches the new request and response fields.
- No plan IDs (R, U, AE, KTD numbers) appear in code, comments or test names.
- Abandoned or experimental code from approaches that did not pan out is removed from the diff.
- The PR description tells raburt3 that the deploy writes nothing to existing projects, and that any re-seed of production is his to run when he chooses.
- No production database command was run.

