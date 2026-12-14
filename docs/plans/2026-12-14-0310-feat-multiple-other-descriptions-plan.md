---
title: Multiple Other Descriptions - Plan
type: feat
date: 2026-12-14
topic: multiple-other-descriptions
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
deepened: 2026-12-14
---

# Multiple Other Descriptions - Plan

## Goal Capsule

- **Objective:** A musician can list several described instruments under one Other entry in their skills (Other strings: viola, contrabass), and a version can ask for several, so profiles and needs say what people actually play and want.
- **Means:** descriptions become a short list per Other entry in the same `skillNotes` / `needNotes` fields, and a need's open slots are counted from its descriptions (KTD1, KTD2).
- **Product authority:** raburt3. Issue #113. Matching changes are a separate issue (#112), planned in parallel; this plan does not change how skills match.
- **Execution profile:** one PR from a feature branch, per `CLAUDE.md`. No production step: existing data is read in its old shape and rewritten only by ordinary saves (KTD3), so nobody runs a script after deploy.
- **Stop conditions:** stop and ask raburt3 if a legacy single-description document cannot be loaded, saved or signed into under the new schema (see Risks), or if #112 has merged a change to `remainingNeeds` that stops it filling the first unfilled need in list order (KTD2 depends on that).
- **Open blockers:** none.

---

## Product Contract

Product Contract preservation: Product Contract unchanged; the two Deferred-to-Planning questions are answered in place under Outstanding Questions by KTD1-KTD5.

### Summary

Each Other entry in a user's skills and in a version's needs can carry up to 5 descriptions. Once one description is typed and confirmed, an empty box appears next to it for another. Each description of a need is its own open slot.

### Problem Frame

Other entries ("Other strings", "Other guitar" and nine more) carry one short typed description, stored as one text per entry. So a user who plays 7-string, 8-string and lap steel guitar can say only one of them, and a version that wants a viola and a contrabass can ask for only one. Stems are not affected: each stem has its own name and its own parts, so two stems can already be "Other strings" named Viola and Contrabass.

### Key Decisions

- **Multiples cover skills and needs, not stem parts.** Governs R1, R4. (session-settled: user-directed — chosen over also letting one stem carry several described Others, which would add descriptions to stem labels.)
- **Up to 5 descriptions per Other entry.** Governs R2. Keeps forms and profiles bounded.
- **Matching still ignores descriptions.** Governs R6. A description is a label, as today (`OTHER_SKILLS` in `shared/src/vocabulary.ts`).

### Requirements

**Entering descriptions**

- R1. Wherever a user picks their skills (sign-up, the Skills page) or a version's needs (new project, contribute, the version needs editor), a chosen Other entry can hold several descriptions.
- R2. After the user types a description and confirms it (leaves the box or presses Enter with text in it), an empty box for another appears next to it, up to 5 descriptions per entry. Each description can be removed on its own.
- R3. Today's rules for a single description still apply to each one: at most `SKILL_NOTE_MAX` (40) characters, optional, and an Other entry with no description is still allowed. Empty boxes are not saved, and the same description twice under one entry is saved once.

**Meaning and display**

- R4. On needs, each description of an Other entry is its own open slot. Two "Other strings" needs (viola, contrabass) take two parts labelled Other strings to fill, one each, in list order.
- R5. Everywhere skills and needs are shown (profile, friends, feed, project page, version cards, needs chips), each description shows separately, such as "Other strings: viola" and "Other strings: contrabass".
- R6. Matching between people and needs goes by the entry, as today, whatever the descriptions say, and follows whatever rule #112 sets.

**Existing data**

- R7. Every existing single description becomes the first description of its entry, for users and for every version's needs, so nothing typed so far is lost.

### Acceptance Examples

- AE1. **Covers R2.** Given a user ticks Other guitar and types "7 string", when they press Enter, a second empty box appears under it; after "8 string" and "lap steel" there are three descriptions and a fourth empty box.
- AE2. **Covers R2, R3.** Given 5 descriptions under Other strings, no further empty box appears.
- AE3. **Covers R4.** Given v1 needs Other strings (viola) and Other strings (contrabass), when v2 adds one stem labelled Other strings, v2 still needs one Other strings, the contrabass (the later one in list order).
- AE4. **Covers R7.** Given a user whose profile says Other strings: cello before the change, after it their profile still says Other strings: cello, and they can add a second.

### Scope Boundaries

- Descriptions on stem labels, or several described Others on one stem.
- Descriptions on genres and moods (their single "Other" text stays as it is).
- Changing how skills match (that is #112).

Considered and not built:

- A one-off conversion script (`convert:notes`, dry run first, like `convert:needs`). The tolerant read in KTD3 already meets R7 for every document, including ones loaded between deploy and any script run, so a script would only let the tolerance be deleted later. Build it if the team wants the legacy branch in `plainNotes` gone.
- Filling a described need by comparing a stem's name to the description text. R4 sets list order, and nothing reads description text today (KTD2).
- Accepting the old single-string request shape from pages loaded before the deploy. Such a page gets a 400 and works after a reload (KTD5). Build it if stale tabs turn out to be common at deploy time.

### Outstanding Questions

**Resolved during planning**

- How the stored data and the API represent several descriptions per entry: a list of strings per entry in the existing maps and fields (KTD1, KTD5). How existing single ones are converted (R7): read-time, with no script to run (KTD3). Versions whose needs are copied from their parent: KTD4.
- Whether a need with descriptions fills its slots by description text or only by list order: list order only. `remainingNeeds` takes skills alone and stem names never reach it, so nothing relies on text (KTD2).

### Sources / Research

- `shared/src/vocabulary.ts`: `OTHER_SKILLS`, `SKILL_NOTE_MAX`, `SkillNotes`, `remainingNeeds`.
- `client/src/components/SkillPicker.tsx`: the one picker with the note boxes; used by `SignUpPage`, `SkillsPage`, `NewProjectPage`, `ContributePage`, `VersionNeedsEditor` (and without notes by `StemsPicker`, `StudioFilePicker`).
- `shared/src/auth.ts`, `shared/src/projects.ts`, `shared/src/friends.ts`: `skillNotes` and `needNotes` in the API.
- `server/src/notes.ts`: the one module that parses descriptions in (`parseSkillNotes`) and flattens them out (`plainNotes`, `keptNotes`).
- `server/src/versionNeeds.ts`: `effectiveNeeds` derives unstored version needs from the parent with `remainingNeeds`; `needsSummary` builds the project summary.
- `server/src/scripts/convertVersionNeeds.ts`: precedent for KTD3. Its header says the app's tolerant read already handles old projects and the script is optional.
- `client/src/projects/newProjectDraft.ts`: the "Start a project" draft in sessionStorage only restores maps whose values are strings.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Descriptions are a list per entry in the existing maps.** `skillNotes` (users) and `needNotes` (projects, versions) stay Mongoose Maps keyed by Other entry. Each value becomes an ordered list of up to 5 strings, each at most `SKILL_NOTE_MAX`. The shared `SkillNotes` type becomes a map of entry to string list. `skills` and `needs` stay as they are: each entry once, so the matched-feed queries (`needs: { $in: … }`) and the needs summary are untouched. Rejected: repeating an entry in `needs` once per description, which would touch every query, the `parseNeedList` dedupe and the summary for no gain; and a new field beside the old one, which would leave two sources of truth.
- KTD2. **Need slots are derived, not stored.** A need has as many slots as it has descriptions, and one slot when it has none (R4). One new shared function in `shared/src/vocabulary.ts` takes a version's needs with their descriptions and the added parts, and returns the remaining needs with their descriptions. It expands each need into its slots, calls the existing `remainingNeeds` on that expanded list, and keeps, for each entry, its last *c* descriptions, where *c* is how many of its slots remain. Because `remainingNeeds` always fills the first unfilled matching need in list order, the filled slots of one entry are always its first ones. Delegating keeps `remainingNeeds` the single rule for filling, so #112 changes nothing here (R6). Stem names are never compared with descriptions.
  The added parts must be counted, not deduplicated. `addedParts` in `shared/src/stems.ts`, and so the stored `skillsAdded`, lists each part once, so two Other Strings stems would fill only one slot and break R4. A new shared counterpart beside `addedParts` lists one part per label of each own stem, then the finished-mix tags and attachment parts that no stem already supplies, so a finished mix tagged like the stems it mixes does not fill a second slot. The create-contribution route and the contribute page feed that counted list to the KTD2 function. `addedParts`, stored `skillsAdded`, and `effectiveNeeds`' use of stored `skillsAdded` stay as they are. Versions whose needs are derived from `skillsAdded` predate this change, so their needs have at most one slot per entry, and the deduplicated list is still correct for them.
- KTD3. **Existing single descriptions are converted on read, with no script.** `plainNotes` in `server/src/notes.ts`, which every read of stored descriptions already goes through, turns a stored string into a one-item list. Every write stores lists. Loading a hydrated document also wraps a legacy string in a one-item list in memory (`node_modules/mongoose/lib/schema/map.js` casts each Map value on init, and `lib/schema/array.js` wraps a non-array, gh-2442). But the array cast marks the Map's wildcard path `skillNotes.$*` as modified, not the real key, so `doc.save()` on such a document writes a literal `$*` field and the next read loses the descriptions. A review checked this against mongodb-memory-server with the planned schema. So a hydrated document that may hold legacy descriptions is never saved with `doc.save()`. `PATCH /auth/me` is the only route that saves a loaded document (`server/src/auth/routes.ts`; the other `.save()` calls create new documents). It switches to one `findOneAndUpdate` that sets `skills` and the whole `skillNotes` map, runs validators, and answers from the returned document. This follows the `convert:needs` precedent and needs no production access, which the agent does not have. The cost is a permanent one-line legacy branch in `plainNotes`.
- KTD4. **Copied needs use the slot rule everywhere they are derived.** `effectiveNeeds` (versions with no stored needs) and the create-contribution route (a new version's starting needs) both call the KTD2 function instead of `remainingNeeds` plus `keptNotes`. Versions with a single legacy description have one slot, as today, so their derived needs do not change. When a new version sends its own `needs` but no `needNotes`, each kept need takes the descriptions it has after the slot rule, and a need the contributor added back takes the parent's descriptions, as `keptNotes` does today. The client's contribute page computes its starting needs with the same shared function, so what the form shows matches what the server would derive.
- KTD5. **The API keeps its field names and changes the value type.** Responses always send lists. Request parsing (`parseSkillNotes`) accepts lists only. A page loaded before the deploy that sends a single string gets a 400 and works again after a reload, a visible failure that is cheap to recover from. The server trims each description, drops empty ones, keeps the first of any repeats compared without regard to case, and answers 400 if more than 5 remain or any is over 40 characters. A page loaded before the deploy that reads a list where it expects a string also shows the descriptions joined by commas until it reloads. That is harmless, so no versioning is added.
- KTD6. **The project summary keeps today's rule, applied to lists.** `needsSummary` (server) and `allNeeds` (client `versionTree.ts`) describe each Other need with the whole list of the lowest-numbered version that describes it. The summary therefore never holds more than 5 descriptions per entry.
- KTD7. **One multi-box description list inside `SkillPicker`.** All five callers get R1 and R2 from the shared picker; they only change how they clean descriptions before sending. Text typed into the trailing empty box is part of the value as soon as it is typed, so submitting without leaving the box still saves it. The next empty box appears only on confirm (R2). A blur caused by pressing a button (the form's submit, or a remove button) does not add the box. Otherwise the new box would push the button down between press and release, and the click would be lost. Enter in a box that has text confirms and does not submit the surrounding form. Enter in an empty box keeps today's behavior.
- KTD8. **One display helper for described skills.** `client/src/projects/format.ts` gains a helper that turns skills with their descriptions into one label per description, next to the existing `withNote`. It keeps `withNote`'s two existing forms, "Other strings · viola" on chips and "Other strings (viola)" in running text. R5's "Other strings: viola" is an example of one label per description, not a new format. Feed, Friends, the new-project review and `NeedChips` use it. `NeedChips` shows one chip per slot, and the played highlight applies to every chip of a played entry.

### High-Level Technical Design

How a version's remaining needs are derived (KTD2), shown on AE3:

```mermaid
flowchart TB
  A["Stored needs: Other Strings with viola, contrabass (a legacy string reads as a one-item list, KTD3)"] --> B["Slots in list order: Other Strings (viola), Other Strings (contrabass)"]
  B --> C["remainingNeeds on the slot skills, unchanged"]
  D["Added parts: one Other Strings stem"] --> C
  C --> E["Remaining slots per entry: Other Strings 1"]
  E --> F["Keep each entry's last c descriptions: Other Strings with contrabass"]
```

### Assumptions

- Repeats are compared without regard to case ("Viola" and "viola" are one description), and the first spelling is kept. R3 does not say whether case counts.
- Enter in an empty description box still submits the form, as it does today. R2 only defines Enter with text.
- When a new version's form has had its needs descriptions edited, later stem changes do not rewrite them. That is how the contribute page treats edited needs today.
- Keeping the legacy string branch in `plainNotes` for good is acceptable. Removing it would need the conversion script listed under Scope Boundaries.

### Risks & Dependencies

| Risk | Mitigation |
|---|---|
| Loading a user, project or version saved with a single string under the new list schema fails or validates wrongly, which could block sign-in for anyone with a description. | `.lean()` reads go through `plainNotes`, and no loaded document is written back with `doc.save()` (KTD3). U2 inserts legacy-shaped documents directly into the collections and covers sign-in, `PATCH /auth/me` with and without `skillNotes`, project detail and list reads, and a needs edit, checking the raw stored document after each write. If any of these fails, the stop condition in the Goal Capsule applies. |
| Parallel work on #112 edits the same files. | See the next section. |
| A "Start a project" draft saved in sessionStorage before the deploy holds string descriptions, and `readDraft` would drop the whole draft once it expects lists. | U4 bumps the draft `VERSION`, which drops old drafts on purpose, and teaches `matching` to accept maps of string lists. Only drafts in tabs open across the deploy are affected. |
| Enter inside a description box submits the sign-up or project form today. | KTD7 and U4 tests cover Enter with text not submitting. |

### Coordination with #112

#112 (instrument to family matching) is planned in parallel and touches the same area. Expected overlap:

- `shared/src/vocabulary.ts`: #112 changes `SKILL_FAMILIES` comments, `skillsMatch` and `matchingSkills`, and may add a one-way fit function. This plan changes `SkillNotes`, adds a count constant and adds the KTD2 function. Put the new function after `remainingNeeds` and leave `skillsMatch`, `matchingSkills` and `remainingNeeds` untouched, so the textual conflict stays small. There is no semantic conflict: #112 keeps filling two-way and this plan only calls `remainingNeeds`.
- `server/test/vocabulary.test.ts`: both add tests. The #112 plan (`docs/plans/2026-12-14-0313-fix-instrument-family-matching-plan.md`) puts its new tests between the `matchingSkills` and `remainingNeeds` blocks and adds `fitsNeed` after `skillsMatch`. Put this plan's tests at the end of the file, after the `remainingNeeds` block, so the two sets of additions do not touch the same lines.
- `CONCEPTS.md`: #112 rewrites the matching wording, and this plan edits the `### Need` entry. Expect a conflict only if #112 also edits that paragraph.
- `client/src/projects/NeedChips.tsx`, `client/src/feed/FeedPage.tsx`, `client/src/projects/ProjectPage.tsx`: #112 may change how `played` / `fits` are computed, and this plan changes how chips and labels render. The lines are adjacent, so merge by hand and keep both changes.
- Merge order: either. Whichever PR merges second merges `main` into its branch (no rebase, per `CLAUDE.md`), reruns the tests, and checks AE3 still passes.

---

## Implementation Units

### U1. Shared contract: description lists and slot-aware remaining needs

**Goal:** Change the shared type and add the one function that derives remaining needs with descriptions.

**Requirements:** R2, R3, R4, R6; KTD1, KTD2.

**Dependencies:** none.

**Files:**

- Modify: `shared/src/vocabulary.ts`, `shared/src/stems.ts` (the counted-parts counterpart of `addedParts`), `shared/src/auth.ts`, `shared/src/projects.ts`, `shared/src/friends.ts` (doc comments only where they say "description")
- Test: `server/test/vocabulary.test.ts`, `server/test/stems.test.ts` (these catch the slot rule in isolation. They do not cover storage or routes.)

**Approach:**

1. `SkillNotes` becomes a partial map of `Skill` to a readonly string list. Add a constant for the 5-description limit beside `SKILL_NOTE_MAX`.
2. Add the KTD2 function after `remainingNeeds`. It takes `{ needs, needNotes }` and the added parts and returns `{ needs, needNotes }`. Name it at implementation. The file stays a leaf with erasable syntax only (see its header).
3. Add the counted-parts function beside `addedParts` (KTD2) and leave `addedParts` unchanged.
4. Leave `remainingNeeds`, `skillsMatch` and `matchingSkills` as they are (see Coordination with #112).

**Test scenarios:**

- Covers AE3. Needs Other Strings with [viola, contrabass] plus one added Other Strings part leaves Other Strings with [contrabass].
- Two added Other Strings parts against [viola, contrabass] remove the need entirely.
- An Other need with no descriptions has one slot: one matching part removes it.
- A family part (Violin against needs [Strings, Other Strings (viola, contrabass)]) fills what `remainingNeeds` would fill. Assert it agrees with `remainingNeeds` on the expanded list rather than hard-coding the family rule, so #112 does not break this test.
- Needs and parts with no Other entries give the same result as `remainingNeeds`.
- Counted parts list Other Strings twice for two own stems labelled Other Strings, while `addedParts` still lists it once.
- A finished mix tagged Other Strings next to one Other Strings stem counts Other Strings once.

**Verification:** The workspaces typecheck once later units adopt the new type, and the vocabulary tests pass.

### U2. Server storage, parsing and legacy reads

**Goal:** Store description lists, accept them on requests, and read legacy single strings as one-item lists.

**Requirements:** R1, R3, R5, R7; KTD1, KTD3, KTD5.

**Dependencies:** U1.

**Files:**

- Modify: `server/src/notes.ts`, `server/src/auth/user.model.ts`, `server/src/models/project.model.ts`, `server/src/models/contribution.model.ts`, `server/src/auth/routes.ts`, `server/src/friends/routes.ts` (types only if needed)
- Test: `server/test/notes.test.ts`, `server/test/auth.test.ts`, `server/test/friends.test.ts`, `server/test/inputEdgeCases.test.ts` (these exercise real Mongo through mongodb-memory-server, so they catch schema casting that unit tests would miss)

**Approach:**

1. The three schemas store each map value as a list of trimmed strings with the per-item length check, plus a check of at most 5 items.
2. `parseSkillNotes` accepts a list per entry and cleans it per KTD5. An entry left with no descriptions is omitted.
3. `plainNotes` turns a stored string into a one-item list and copies lists through. `keptNotes` keeps its meaning.
4. `PATCH /auth/me` and sign-up keep their replace and keep rules. `PATCH /auth/me` writes through one `findOneAndUpdate` instead of `user.save()` (KTD3).

**Patterns to follow:** existing raw-collection inserts in `server/test/notes.test.ts` ("loads a project saved before descriptions existed") for legacy documents.

**Test scenarios:**

- Sign-up with Other Guitar [7 string, 8 string, lap steel] returns all three, in order, from `/me`.
- A request sending a single string per entry (the old shape) answers 400 and saves nothing.
- Repeats under one entry ("viola", " Viola ") are stored once as "viola". Blank items are dropped. An entry whose items are all blank stores nothing.
- Six distinct descriptions under one entry answer 400 and save nothing. Five are accepted.
- A 41-character item answers 400. Descriptions on a non-Other or unchosen entry still answer 400.
- Covers AE4. A user document inserted with `skillNotes: { 'Other Strings': 'cello' }` signs in, and `/me` returns `['cello']`. A `PATCH /auth/me` adding "viola" stores `['cello', 'viola']` as a list.
- A legacy-string user sends `PATCH /auth/me` with new skills, keeping Other Strings, and no `skillNotes`. The raw stored document then holds `{ 'Other Strings': ['cello'] }` with no `$*` key, and a reload returns `['cello']`.
- A legacy-string user is returned with a one-item list from friends and musician search.
- Unticking an entry still drops all its descriptions, and a sent set still replaces every description.

**Verification:** Server tests pass, including the legacy-document ones. No route ever stores a bare string.

### U3. Server needs: slots, derivation, summary and contributions

**Goal:** Make version needs, copied needs and the project summary carry description lists with the slot rule.

**Requirements:** R4, R5, R6, R7; KTD2, KTD4, KTD6.

**Dependencies:** U1, U2.

**Files:**

- Modify: `server/src/versionNeeds.ts`, `server/src/projects/routes.ts` (create project, create contribution, needs edit), `server/src/scripts/convertVersionNeeds.ts` (only what the typechecker requires), `CONCEPTS.md` (`### Need`: one sentence saying each description of an Other need is its own slot)
- Test: `server/test/versionNeeds.test.ts`, `server/test/branchNeeds.test.ts`, `server/test/projects.test.ts`

**Approach:**

1. `effectiveNeeds` derives a version without stored needs from its parent through the U1 function (KTD4). Stored needs still go through `keptNotes`.
2. Create contribution: run the U1 function on the parent's needs and the counted parts (KTD2), not `skillsAdded`. With no `needs` sent, use that result. With `needs` but no `needNotes`, apply the fallback in KTD4. With `needNotes` sent, they replace, as today.
3. `needsSummary` applies KTD6. `refreshNeedsSummary` and `materializeVersionNeeds` need no logic change beyond the value shape.

**Test scenarios:**

- Covers AE3. Through the API, v1 needs Other Strings [viola, contrabass]. Contributing v2 with one stem labelled Other Strings and no `needs` gives v2 needs Other Strings [contrabass], and v1 keeps both.
- Contributing v2 with two stems labelled Other Strings (Viola and Contrabass) removes the need entirely, though `skillsAdded` lists Other Strings once.
- A legacy project whose v1 has `needNotes: { 'Other Strings': 'viola' }` as a string and no stored version needs derives v2 exactly as before this change.
- A contribution that sends `needs` including Other Strings but no `needNotes` keeps [contrabass] when the slot rule left it, and gets the parent's list when the contributor added Other Strings back after it was filled.
- The needs editor replaces a version's list. Omitting `needNotes` keeps the descriptions of kept needs.
- The summary takes the lowest-numbered version's whole list, and a later version's different list does not merge into it.
- The matched feed still shows a cellist a project needing Other Strings [viola, contrabass], and descriptions never change matching (existing "descriptions never change matching" tests).

**Verification:** Server tests pass. Every route response that carries needs carries lists.

### U4. Client entry: several description boxes per Other entry

**Goal:** Let users enter, confirm and remove up to 5 descriptions per ticked Other entry in every picker that collects them.

**Requirements:** R1, R2, R3; KTD7.

**Dependencies:** U1.

**Files:**

- Modify: `client/src/components/SkillPicker.tsx`, `client/src/components/NoteInput.tsx` (or a small list component beside it that SkillPicker renders), `client/src/components/noteInput.css`, `client/src/projects/format.ts` (`filledNotes` cleans lists), `client/src/projects/newProjectDraft.ts`, `client/src/auth/SignUpPage.tsx`, `client/src/skills/SkillsPage.tsx`, `client/src/projects/NewProjectPage.tsx`, `client/src/projects/VersionNeedsEditor.tsx`, `client/src/projects/ProjectPage.tsx`, `client/src/api/client.ts`, `client/src/auth/AuthProvider.tsx`, `client/src/auth/useAuth.ts` (types only where the compiler asks)
- Test: `client/src/components/SkillPicker.test.tsx`, `client/src/projects/format.test.ts`, `client/src/projects/newProjectDraft.test.ts`, `client/src/skills/SkillsPage.test.tsx`, `client/src/projects/NewProjectPage.test.tsx` (component tests with Testing Library catch focus, Enter and box count. Server cleaning is covered in U2.)

**Approach:**

1. Under each ticked Other entry, render one box per description plus one trailing empty box while there are fewer than 5. Each filled box gets a remove button named for its text, for example "Remove viola".
2. The trailing box's text joins the value as it is typed. The next empty box appears on blur or on Enter with text, except a blur caused by pressing a button (KTD7). Enter with text moves focus to the new box without submitting the form.
3. Removing a description moves focus to the box that takes its place, or to the trailing box. Unticking an entry drops all its descriptions, as today.
4. Each box keeps `NoteInput`'s 40-character limit and hint. Labels stay unique per box, for example "Describe Other strings, 2 of 5".
5. `filledNotes` trims, drops blanks and removes repeats (KTD5) before sending.
6. In `newProjectDraft.ts`, bump `VERSION` and accept maps of string lists in `matching`.

**Patterns to follow:** existing picker tests "reveals a description box under its group…" and "discards the description when its entry is unticked…".

**Test scenarios:**

- Covers AE1. Ticking Other Guitar shows one empty box. Typing "7 string" and pressing Enter shows a second empty box with focus in it, and the form is not submitted. After "8 string" and "lap steel", three filled boxes and a fourth empty one show.
- Covers AE2. With 5 descriptions under Other Strings, no empty box shows. Removing one brings the empty box back.
- Typing in the trailing box and leaving it (blur) adds a new empty box. Typing without leaving still reports the text in `onNotesChange`.
- Enter in an empty box does not add a box.
- Typing "viola" in the trailing box and then pressing the form's submit button submits once, sends "viola", and adds no new box first.
- Removing "8 string" of three leaves "7 string" and "lap steel" in order.
- `filledNotes` turns `{ 'Other Guitar': [' 7 string ', '', '7 String'] }` into `{ 'Other Guitar': ['7 string'] }` and drops an entry left empty.
- A sessionStorage draft from the previous version is ignored without error. A current draft with description lists restores them.
- Covers AE4. On the Skills page, a user whose `skillNotes` holds ['cello'] sees "cello" in a filled box and an empty box under it, and saving with "viola" added sends both.

**Verification:** Client tests pass, and in the running app all five forms show the multi-box list.

### U5. Client display and contribute flow

**Goal:** Show each description separately everywhere, and start a new version's needs with the slot rule.

**Requirements:** R4, R5; KTD2, KTD4, KTD6, KTD8.

**Dependencies:** U1, U4.

**Files:**

- Modify: `client/src/projects/format.ts`, `client/src/projects/NeedChips.tsx`, `client/src/feed/FeedPage.tsx`, `client/src/friends/FriendsPage.tsx`, `client/src/projects/NewProjectPage.tsx` (review line), `client/src/projects/versionTree.ts` (`allNeeds`), `client/src/projects/ContributePage.tsx`, `client/src/projects/demoProject.ts` (types only)
- Test: `client/src/projects/format.test.ts`, `client/src/projects/versionTree.test.ts`, `client/src/feed/FeedPage.test.tsx`, `client/src/friends/FriendsPage.test.tsx`, `client/src/projects/ProjectPage.test.tsx`, `client/src/projects/ContributePage.test.tsx`

**Approach:**

1. Add the KTD8 helper in `format.ts` and use it for the feed summary line, friends cards and the new-project review.
2. `NeedChips` renders one chip per slot with a key that includes the slot index. An entry with no descriptions gives one plain chip.
3. `allNeeds` follows KTD6.
4. `ContributePage` replaces `remainingNeeds(baseNeeds, added)` with the U1 function, fed the counted parts (KTD2). The "Your version adds" line keeps using `addedParts`. Its default `newNotes` comes from that result instead of the base version's notes, so the form shows what the server would derive (KTD4).

**Test scenarios:**

- The helper gives "Other strings (viola)" and "Other strings (contrabass)" for one entry with two descriptions, and a bare label for an undescribed entry.
- The project page shows two chips, "Other strings · viola" and "Other strings · contrabass", both highlighted for a viewer who plays Other Strings.
- The feed summary reads each of the user's descriptions separately.
- A friends card lists "Other guitar (7 string), Other guitar (8 string)".
- `allNeeds` takes v1's list when v1 and v3 both describe Other Strings.
- Covers AE3. On the contribute page for v1 needing Other Strings [viola, contrabass], adding one stem labelled Other Strings shows "Your version will need" with Other Strings ticked and only "contrabass" in its boxes, and sending posts `needNotes: { 'Other Strings': ['contrabass'] }`.

**Verification:** Client tests pass. In the running app, the project page, version cards, feed and friends page show one label per description.

---

## Verification Contract

| Gate | Command | Applies to |
|---|---|---|
| Types | `npm run typecheck` | all units; the `SkillNotes` change surfaces every caller |
| Lint | `npm run lint` | all units |
| Server tests | `npm test -w server` (Mongo via mongodb-memory-server) | U1, U2, U3 |
| Client tests | `npm test -w client` | U4, U5 |
| Manual check | `npm run dev` locally against a local database. Sign up with three Other guitar descriptions, start a project needing Other strings (viola, contrabass), and contribute one Other strings stem. Never against production. | U4, U5 |

---

## Definition of Done

- R1-R7 hold, and AE1-AE4 each have a passing test named in U1-U5.
- A document with a legacy single-string description loads, signs in, saves and displays as a one-item list (U2), and nobody has to run anything against production.
- No route saves a loaded document with `doc.save()` while it may hold legacy descriptions.
- No route stores a bare string, and no response sends one.
- `remainingNeeds`, `skillsMatch` and `matchingSkills` are unchanged by this PR.
- `CONCEPTS.md`'s Need entry says each description of an Other need is its own slot.
- All gates in the Verification Contract pass, and code from abandoned approaches is removed from the diff.
- The PR description lists the overlap with #112 so whoever merges second knows which files to reconcile.
