---
title: Custom Tags - Plan
type: feat
date: 2026-12-05
topic: custom-tags
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Custom Tags - Plan

## Goal Capsule

- **Objective:** A musician whose instrument or skill isn't in the app's list, and a project whose genre or mood isn't one of the fixed choices, can still say so in their own words. Matching keeps working.
- **Product authority:** This Product Contract. It builds on the 30-instrument families in `docs/plans/2026-12-05-1632-feat-more-instruments-plan.md` (PR #34).
- **Means:** The description is stored beside the existing skill and need lists, not inside them, and the shared vocabulary and icon map from PR #34 are extended (KTD1, KTD2).
- **Open blockers:** None. PR #34 must merge first, or this work builds on its branch (see Dependencies).
- **Execution profile:** One PR, units U1–U6 in order. Build in a new worktree on a branch cut from `feat/more-instruments`. Open the PR against `feat/more-instruments`, stacked on #34, and retarget it to `main` once #34 merges. Never switch or commit from the main checkout. Never merge.
- **Stop conditions:** Stop and ask if an R13 icon can't be fetched or reads badly at 34px, or if a description would have to change how matching works.
- **Who finishes:** `ce-work` builds and verifies. The user decides on merging.

---

## Product Contract

### Summary

The skill picker gains "Other" entries: Other Strings, Other Brass, Other Woodwinds, Other Percussion, Other Keys, Other Guitar, Other voice, Other studio skill and Other instrument. Each can carry a short typed description such as "cello". Genre and mood each gain an "Other" choice with typed text. Matching uses the entry, not the text.

### Problem Frame

The list now covers 30 instruments, but musicians outside it still have nowhere to go: cellists, tuba players, beatboxers, mastering engineers. A project in a genre like shoegaze, or with a mood the five fixed moods don't capture, has to pick something wrong or nothing. Issue #14 asked for user-created tags for instruments, genres and moods.

Free text could also split matching by spelling: "cello", "Cello" and "violoncello" would be different words. So this work lets people describe what they play while matching stays on the fixed entries.

### Requirements

**Other entries for skills**

- R1. The skill list gains nine entries: Other Strings, Other Brass, Other Woodwinds, Other Percussion, Other Keys, Other Guitar, Other voice, Other studio skill and Other instrument.
- R2. Other Strings, Other Brass, Other Woodwinds, Other Percussion, Other Keys and Other Guitar are each a member of the matching family. Other voice is a member of a new Vocals family, whose only member it is. Other studio skill and Other instrument have no family.
- R3. Each Other entry sits in its picker group: the family ones with their family, Other voice in Voice, Other studio skill in Studio. Other instrument gets its own group, "Other", placed just before Studio.

**Typed descriptions**

- R4. Choosing an Other entry, as a musician's skill or a project's need, reveals a text box for an optional description of at most 40 characters.
- R5. A description is stored with the choice it describes: per skill for a musician, per need for a project.
- R6. Wherever a skill or need with a description is shown, the description appears with it. Feed and project-page chips read "Other Strings · cello", the friends list's plain text reads "Other Strings (cello)", and the picker shows the saved text in its input.
- R7. Descriptions are plain text, shown exactly as typed. Surrounding whitespace is trimmed, and an empty description is stored as none.

**Matching**

- R8. Matching uses the entry and its family under the existing rule; the description never affects whether two choices match.
- R9. On the contribute page, "What did you add?" offers and records the entry only, without the contributor's description.

**Genre and mood**

- R10. Genre and mood each offer an "Other" choice. Choosing it reveals an optional text box of at most 40 characters.
- R11. A project's tags show its custom genre or mood text in place of the word "Other". With no text, they show "Other".
- R12. The feed's genre filter gains one "Other" chip that shows every project whose genre is Other.

**Icons**

- R13. The new entries use these Eucalyp icons:

| Entry | Icon |
|---|---|
| Other Woodwinds | Pan Flute (3089136) |
| Other Percussion | Cymbals (3089121) |
| Other Keys | Keyboard (2266784) |
| Other Guitar | Guitar (2266774) |
| Other voice | Singer (5167791) |
| Other studio skill | Sound Editing (3158999) |
| Other instrument | Music Note (2610163) |
| Other Strings | reuses the Strings icon |
| Other Brass | reuses the Brass icon |

- R14. Every new icon is credited in the footer.

**Compatibility**

- R15. Existing accounts, projects and versions stay valid with no migration. Data saved before this change simply has no descriptions.

### Acceptance Examples

- AE1. **Covers R2, R8.** A cellist picks Other Strings and types "cello". Their feed shows a project needing Strings and a project needing "Other Strings · viola", but not one needing Violin.
- AE2. **Covers R2, R8.** A beatboxer picks Other voice and types "beatbox". A project needing Vocals reaches them, and they see "You play this" on its Vocals need.
- AE3. **Covers R4, R7.** A musician picks Other Brass, types nothing and saves. Their skills show a plain "Other Brass" chip.
- AE4. **Covers R6.** A project needing Other Woodwinds with the text "oboe" shows the chip "Other Woodwinds · oboe" on the feed and on its project page.
- AE5. **Covers R10, R11, R12.** A project sets its genre to Other with the text "Shoegaze". Its tags read "Shoegaze", and it appears when the feed's "Other" genre chip is selected.
- AE6. **Covers R9.** A cellist contributing to a project that needs Other Strings sees "Other Strings" pre-ticked under "What did you add?". The version records Other Strings without "cello".
- AE7. **Covers R4.** Typing 41 characters is blocked at 40, and the server rejects a longer description.

### Key Decisions

- **All three of #14's tag kinds are in scope: instruments and skills, genres, and moods.** Governs R1, R10–R12. (session-settled: user-directed — chosen over instruments only, and over instruments now with genres and moods later: closes #14 in one piece.)
- **The typed text is a label only; matching uses the entry.** Governs R8, R9. (session-settled: user-approved — chosen over requiring the text to match, and over turning typed text into a shared tag list: spelling differences never hide a match, and no shared list needs cleaning.)
- **Nine Other entries: six family ones plus Other voice, Other studio skill and Other instrument.** Governs R1–R3. (session-settled: user-directed — chosen from the offered set, with all four kinds selected.)
- **Icons: the picks shown in R13, with Strings and Brass reusing their family icon.** Governs R13. (session-settled: user-approved — chosen over reusing family icons everywhere, and over choosing per entry: the only Eucalyp strings and brass drawings are already in use.)
- **Descriptions are optional, plain text, at most 40 characters, one per choice.** Governs R4, R7, R10. An agent default the user confirmed in the scoping summary.
- **Contributions record the entry without the description.** Governs R9. "What did you add?" lists the contributor's skills as chips, and a second free-text field there adds little.

### Scope Boundaries

- A shared list where typed words become pickable options for everyone.
- Icons for typed text. A chip shows its entry's icon.
- Moderation or profanity filtering beyond the length cap.
- Text-based search or matching on descriptions.
- A mood filter on the feed, which doesn't exist today.
- Counts or roles on needs, such as "2× Guitar".
- Editing a project's needs after creation.

### Dependencies / Assumptions

- PR #34, the 30-instrument families, must merge first, or this work branches from `feat/more-instruments`. It also extends the family map, the matching rule and the icon map from that PR.
- Two parts of the Noun Project search could not be completed. Eucalyp's full catalogue can't be listed automatically, so the search covered Eucalyp's music, sound, studio and singing sets. None of them has a cello, tuba, trombone, oboe or gong.

### Sources / Research

- Icon candidates were compared side by side in a sheet of the candidate icons; the user chose the R13 set.
- Eucalyp sets searched:
  - Music-Instrument-Glyph 90692;
  - Rock-and-Roll-Glyph 68256;
  - Music-and-multimedia-Glyph 77183;
  - Sound Studio Glyph 104812;
  - Singing Glyph 169120 (https://thenounproject.com/browse/collection-icon/singing-glyph-604-169120/);
  - Kindergarten Glyph 131836.
- Current storage:
  - User skills, project needs and contribution `skillsAdded` are enum-validated string arrays: `server/src/auth/user.model.ts`, `server/src/models/project.model.ts`, `server/src/models/contribution.model.ts`.
  - Genre and mood are single enum values from `shared/src/vocabulary.ts`.
- Issue #14: "Heuristic Eval #4: Add user-created tags for instruments, moods, genres."

Product Contract preservation: changed: R6. It now names the pages that actually show skills or needs. My projects shows no needs today, so it was dropped from the list. The friends list's plain-text form and the picker's saved text are stated explicitly. No scope change.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Descriptions live beside the lists, keyed by entry. In code, a stored description is a "note".** Users get a `skillNotes` map and projects a `needNotes` map, each from Other entry to text. Projects also get `genreNote` and `moodNote` strings. `skills` and `needs` stay `Skill[]`, so the feed's `$in` query, the enum validators, every client `Skill[]` consumer and existing data are untouched (R15). Turning the lists into `{skill, text}` objects would change about 20 call sites and need a migration. Governs R4, R5, R15.
- KTD2. **Mongoose `Map` of strings for the note maps, normalised in the DTO builders.** A Map does not validate its keys, so the route parsers accept a key only when it is an Other entry and is in the submitted skills or needs. Mongoose returns a `Map` on hydrated documents but a plain object from `.lean()`, so `toPublicUser` and `toProjectDto` convert both to a plain record, and the DTO type is `Partial<Record<Skill, string>>`. Governs R4, R5, R7.
- KTD3. **The vocabulary owns the Other entries.** `shared/src/vocabulary.ts` gains the nine entries in their picker groups (R3), an `OTHER_SKILLS` list, the new Vocals family and the Other members of the existing families. It also adds `'Other'` to `GENRES` and `MOODS`, which brings in the feed chip, the server filter, `/api/tags` and the New Project selects with no further code (R12). It also owns the 40-character limit as `SKILL_NOTE_MAX`, so client and server share it. The name avoids the existing `NOTE_MAX`, the 500-character limit on contribution notes. Governs R1–R3, R10, R12.
- KTD4. **Notes are cleaned up in the same write that changes their choice.** The API's existing PATCH of `needs` and the contribute `$set needs` remove notes for needs that are no longer present. No UI for editing needs is added; that stays out of scope. A genre or mood change away from Other clears its note. A `genreNote` or `moodNote` is judged against the genre or mood the project will have after the write, including the stored one when the request leaves it out. Otherwise a stale "cello" could reappear when someone re-ticks Other Strings. Governs R5, R7.
- KTD5. **One `NoteInput` component and one formatting helper.** The same small text input is revealed under a checked Other chip in the picker and under an Other genre or mood select. One helper, `withNote(name, note)` (directional), produces "Other Strings · cello" for chips and "Other Strings (cello)" for plain text. The project page's copy of the tag-line logic is folded into `projectTags` in `client/src/projects/format.ts`, which then shows custom genre and mood text in both places. Governs R6, R11.
- KTD6. **Create requests omit empty notes; edit requests send the full set.** Sign-up and project create send notes only when non-empty, so their existing request shapes stay the same. The Skills page's `PATCH /api/auth/me` always sends `skillNotes`, `{}` included, and the server treats a sent notes object as a full replacement. Clearing "cello" therefore really removes it. A notes field missing from a PATCH means "unchanged". Governs R7, R15.
- KTD7. **Friends routes select the notes field.** The three `.select('displayName skills')` calls in `server/src/friends/routes.ts` add `skillNotes`, so friends and search results carry descriptions. Governs R6.

### Assumptions

- Other entries' names contain no `.` and don't start with `$`, so they are valid Mongoose Map keys.
- A description is trimmed, and one that is empty after trimming is dropped, never stored as "" (R7).

### Sequencing

U1 first, the vocabulary and icons. U2, the server storage and validation, depends on U1. U3, the shared input and formatting, depends on U1. U4, the pickers and forms, depends on U2 and U3. U5, the display surfaces, depends on U2 and U3. U6, the feed's Other genre, depends on U1 and U5. PR #33 also touches `ContributePage.tsx`; this work changes nothing there except through the vocabulary, so no new conflict is expected.

---

## Implementation Units

### U1. Other entries, families and icons in the vocabulary

**Goal:** The nine Other entries exist, sit in their groups, match through families, and have credited icons. Genre and mood include Other.

**Requirements:** R1–R3, R8, R10, R12, R13, R14; KTD3.

**Dependencies:** None.

**Files:**
- Modify `shared/src/vocabulary.ts`, `server/test/vocabulary.test.ts`
- Create 7 PNGs in `client/src/assets/icons/`: other-woodwinds, other-percussion, other-keys, other-guitar, other-voice, other-studio, other-instrument
- Modify `client/src/assets/icons/credits.json`, `client/src/components/Icon.tsx`, `client/src/components/Icon.test.tsx`, `client/src/components/CreditsFooter.test.tsx`, `client/src/components/SkillPicker.test.tsx`

**Approach:**
1. Add each Other entry at the end of its picker group, and add a new "Other" group for Other instrument just before Studio. Add Other studio skill to Studio.
2. Add each family Other entry to its family. Add `Vocals: ['Other voice']` as a new family.
3. Export `OTHER_SKILLS` and `SKILL_NOTE_MAX = 40`. Add `'Other'` last in `GENRES` and `MOODS`.
4. Make 128px RGBA PNGs from the R13 preview IDs, the same way as PR #34. Map Other Strings to `strings.png` and Other Brass to `brass.png`, and add the 7 credits, each with its `used_for`.

**Patterns to follow:** PR #34's vocabulary tests, icon map and credits structure.

**Test scenarios:**
- `SKILLS` has 42 skills: the 30 instruments, the 8 Other entries in instrument groups (six family ones, Other voice and Other instrument), then 4 studio skills (3 plus Other studio skill). Each appears once, in group order with the "Other" group before Studio.
- Covers AE1. Other Strings matches Strings and Other Strings, and does not match Violin.
- Covers AE2. Other voice matches Vocals, and Vocals matches Other voice. Choir does not match Vocals.
- Other instrument and Other studio skill match only themselves.
- `OTHER_SKILLS` lists exactly the nine entries. `GENRES` and `MOODS` end with "Other".
- Every skill has exactly one credit, Other Strings and Strings draw the same image, and the footer lists 41 credits.

**Verification:** Typecheck and the vocabulary, icon and credits tests pass.

### U2. Store, validate and serve descriptions

**Goal:** Users and projects can save descriptions for their Other choices and get them back.

**Requirements:** R4, R5, R7, R9, R15; AE3, AE7; KTD1, KTD2, KTD4, KTD6, KTD7.

**Dependencies:** U1.

**Files:**
- Modify `shared/src/auth.ts`, `shared/src/projects.ts` and `shared/src/friends.ts` if it has its own user type (the DTO and request types)
- Modify `server/src/auth/user.model.ts`, `server/src/auth/routes.ts`, `server/src/models/project.model.ts`, `server/src/projects/routes.ts`, `server/src/friends/routes.ts`
- Modify `server/test/auth.test.ts`, `server/test/projects.test.ts`, `server/test/friends.test.ts`, `server/test/models.test.ts`

**Approach:**
1. Add the `skillNotes` and `needNotes` Map fields (string, trimmed, maxlength `SKILL_NOTE_MAX`) and the `genreNote` and `moodNote` strings.
2. Add one parser for a notes object. It rejects with 400 any key that is not an Other entry or not among the submitted choices, and any value over `SKILL_NOTE_MAX` or not a string. It drops values that are empty after trimming.
3. Sign-up and `PATCH /api/auth/me` accept `skillNotes`. Project create and `PATCH /api/projects/:id` accept `needNotes`, `genreNote` and `moodNote`. Add the new fields to the PATCH allow-list.
4. Clean up per KTD4: when skills or needs change, drop notes for entries no longer present. When genre or mood is not Other, clear its note, and reject a note sent with a non-Other choice.
5. `toPublicUser` and `toProjectDto` emit the notes as plain records, normalising Map and lean results, and emit `{}` or `null` when there are none. The friends routes select `skillNotes`.
6. Contributions are unchanged: `skillsAdded` stays a list of entries (R9).

**Patterns to follow:** `parseSkills` and `parseNeeds` for validation and 400 messages, and the existing PATCH allow-list.

**Test scenarios:**
- Sign-up with Other Strings and `skillNotes: {Other Strings: ' cello '}` saves "cello", and `/api/auth/me` returns it.
- Covers AE3. Other Brass with no note returns no note.
- Covers AE7. A 41-character note returns 400 and saves nothing.
- A note keyed to Violin, which is not an Other entry, or to an Other entry that wasn't chosen, returns 400.
- PATCH that removes Other Strings from skills also removes its note.
- Project create with needs Other Woodwinds and `needNotes: {Other Woodwinds: 'oboe'}`, genre Other and `genreNote` "Shoegaze" returns all of them on GET, in both the list and the detail response.
- PATCH genre from Other to Rock clears `genreNote`. A `genreNote` sent with genre Rock returns 400. So does a `genreNote`-only PATCH on a project whose stored genre is Rock.
- PATCH `/api/auth/me` with Other Strings still ticked and `skillNotes: {}` removes the saved "cello".
- Covers AE6. Contributing to a project that needs Other Strings records `skillsAdded` with Other Strings and no note.
- A project saved before this change, with no note fields, still serialises, with empty notes.
- Covers AE1. The feed matching for an Other Strings user is unchanged by the note text: a cellist sees a project needing "Other Strings · viola".
- Friends list and musician search return `skillNotes`.
- Existing full-shape tests are updated to include the empty notes field.

**Verification:** Server tests and typecheck pass. Old-shaped documents still load.

### U3. Shared description input and formatting

**Goal:** One input and one formatter that every surface reuses.

**Requirements:** R4, R6, R7, R11; KTD5.

**Dependencies:** U1.

**Files:**
- Create `client/src/components/NoteInput.tsx` and `client/src/components/NoteInput.test.tsx`
- Modify `client/src/projects/format.ts` and its test (`client/src/projects/format.test.ts`, if present, or create it)
- Modify `client/src/projects/ProjectPage.tsx` to use `projectTags` instead of its copy

**Approach:**
1. `NoteInput` is a labelled text input with `maxLength` set to `SKILL_NOTE_MAX` and a hint such as "Describe it (optional)". It takes a label naming its entry, for example "Describe Other Strings".
2. Add the formatter helper, in chip and plain forms.
3. `projectTags` shows the genre or mood note in place of "Other" (R11).

**Test scenarios:**
- `NoteInput` stops input at 40 characters and is labelled for its entry.
- The chip form gives "Other Strings · cello". The plain form gives "Other Strings (cello)". With no note, both give the bare name.
- `projectTags` with genre Other and note "Shoegaze" gives "… · Shoegaze ·…". With genre Other and no note it gives "Other".
- The project page tag line matches `projectTags` (characterisation before folding).

**Verification:** Client tests pass, and the project page shows the same tags as before for projects with no Other genre or mood.

### U4. Pickers and forms collect descriptions

**Goal:** Sign-up, the Skills page and New Project let people type descriptions.

**Requirements:** R4, R6, R10; AE3, AE7; KTD5, KTD6.

**Dependencies:** U2, U3.

**Files:**
- Modify `client/src/components/SkillPicker.tsx` and its test, `client/src/auth/SignUpPage.tsx`, `client/src/skills/SkillsPage.tsx`, `client/src/projects/NewProjectPage.tsx`, `client/src/api/client.ts`
- Modify `client/src/auth/auth.test.tsx`, `client/src/skills/SkillsPage.test.tsx`, `client/src/projects/NewProjectPage.test.tsx`

**Approach:**
1. Add `notes` and `onNotesChange` props to `SkillPicker`. For each checked Other entry, a `NoteInput` appears as a full-width row directly below its group's chip row, in picker order. It is labelled "Describe <entry>" and doesn't move the chips. Ticking reveals the input without moving focus. It comes next in tab order after its group's chips. Unticking discards the typed text, so a re-tick starts empty. The genre and mood selects reveal theirs the same way.
2. Sign-up and the Skills page send `skillNotes`, and New Project sends `needNotes`, each only when non-empty. The Skills page starts from the saved notes.
3. The New Project genre and mood selects reveal a `NoteInput` when Other is chosen. The review step shows the note text.

**Patterns to follow:** The picker's existing checkbox and group structure, and `NewProjectPage`'s `toRequest`, which leaves blank fields out.

**Test scenarios:**
- Ticking Other Strings reveals "Describe Other Strings". Typing "cello" and saving sends `skillNotes: {Other Strings: 'cello'}`.
- Covers AE3. Ticking Other Brass without typing sends no `skillNotes`, and the request body is unchanged from today's shape.
- Unticking Other Strings removes its input and its note from the next save, and re-ticking starts empty.
- On the Skills page, clearing a saved "cello" while Other Strings stays ticked sends `skillNotes: {}`. The existing body pin in `SkillsPage.test.tsx` is updated for the always-sent field.
- The Skills page shows a saved note in its input.
- New Project with genre Other and "Shoegaze", and need Other Woodwinds with "oboe", sends both. The review step shows "Shoegaze" and "Other Woodwinds · oboe".
- Covers AE7. The input stops at 40 characters.

**Verification:** Client tests pass, and in the running app at desktop and 390px the inputs appear under the right chips without breaking the picker layout.

### U5. Descriptions shown wherever skills and needs appear

**Goal:** Saved descriptions show on the feed, project page and friends list.

**Requirements:** R6, R11; AE2, AE4; KTD5.

**Dependencies:** U2, U3.

**Files:**
- Modify `client/src/feed/FeedPage.tsx` and its test, `client/src/projects/ProjectPage.tsx` and its test, `client/src/friends/FriendsPage.tsx` and its test
- Modify `client/src/projects/ContributePage.test.tsx` (test only, for AE6)

**Approach:**
1. Feed and project-page need chips use the chip form, keeping the icon and the "You play this" marking. Long chips and the tag line wrap rather than truncate, never exceed the card width, and keep the marking attached to its chip.
2. The feed's "Matched to what you play" line and its empty-state heading show the user's skills in the plain form, using `user.skillNotes`.
3. The friends list uses the plain form.
4. Version chips, which show `skillsAdded`, stay as entry names only (R9).

**Test scenarios:**
- Covers AE4. A feed card for a project needing Other Woodwinds with "oboe" shows "Other Woodwinds · oboe", and so does its project page.
- Covers AE2. A beatboxer (Other voice, "beatbox") sees "You play this" on a Vocals need.
- A friend with Other Strings "cello" reads "Other Strings (cello)" in the friends list.
- A cellist's feed reads "Matched to what you play: Other Strings (cello)".
- Covers AE6. On the contribute page, a cellist sees Other Strings pre-ticked under "What did you add?", with no description shown there.
- Needs without notes render exactly as before.

**Verification:** Client tests pass, and the running app shows the descriptions on all three pages.

### U6. The feed's Other genre

**Goal:** The feed filters to custom-genre projects, and its empty message reads well.

**Requirements:** R11, R12; AE5.

**Dependencies:** U1, U5.

**Files:**
- Modify `client/src/feed/FeedPage.tsx` and `client/src/feed/FeedPage.test.tsx`, and `server/test/projects.test.ts` for the filter

**Approach:**
1. The "Other" chip comes from `GENRES` (U1). With it selected, the empty state reads "No open projects with other genres right now." instead of "No open Other projects".

**Test scenarios:**
- Covers AE5. Selecting the Other chip requests `genre=Other` and lists a project with genre Other, whose tags show "Shoegaze".
- The empty state with Other selected uses the new wording.
- Server: `genre=Other` returns only projects whose genre is Other.

**Verification:** Client and server tests pass.

---

## Verification Contract

| Gate | Command or check | Applies to |
|---|---|---|
| Unit and component tests | `npm test` | All units |
| Types | `npm run typecheck` | All units; shared DTO types change |
| Lint | `npm run lint` | All units |
| Build | `npm run build` | All units |
| Running app | Local throwaway database (mongodb-memory-server plus the seed) on free ports, in Chromium. Sign up with Other Strings "cello" and Other voice. Create a project needing Other Woodwinds "oboe", genre Other "Shoegaze". Check the feed chip, the project page, the Other genre filter, the Skills page and the friends list, at desktop and 390px, including a 40-character description. | U4–U6 |
| Icons by eye | Check the 7 new icons at 34px against the candidate sheet | U1 |

---

## Definition of Done

- All nine Other entries can be picked, described, saved and shown. Genre and mood accept Other with text.
- Matching is unchanged by descriptions. Every AE1–AE7 has a passing test.
- Old accounts and projects load with no migration.
- `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` pass, and the running-app checks pass.
- New icons are the approved Noun Project previews, credited, and none is AI-generated.
- No scratch scripts, previews or abandoned code are in the diff.
- A PR is open against `feat/more-instruments` (stacked on #34), noting it should be retargeted to `main` after #34 merges. It is not merged.
