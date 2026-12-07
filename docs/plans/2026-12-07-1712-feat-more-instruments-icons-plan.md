---
title: More Instruments and Icons - Plan
type: feat
date: 2026-12-07
topic: more-instruments-icons
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# More Instruments and Icons - Plan

## Goal Capsule

- **Objective:** Cellists, pianists, sitar players, and folk and electronic musicians outside the listed instruments can pick a choice that names what they play, and every skill tile shows an icon that tells it apart from its neighbours.
- **Product authority:** raburt3 named the new choices, their groups and each icon on 2026-12-07, and confirmed the matching and migration choices below.
- **Execution profile:** One PR from a feature branch in a scratch worktree: a shared-vocabulary change, nine icon files and their credits, and the tests that pin them. Picker, feed and server validation pick up the new skills through the shared vocabulary; no page code changes.
- **Stop conditions:** Stop and ask if an icon's Noun Project preview cannot be fetched or has no transparent background, or if any existing saved skill name would have to change.
- **Who finishes:** `ce-work` implements and verifies; raburt3 reviews and asks for the merge.
- **Open blockers:** None.

---

## Product Contract

### Summary

The skill picker gains five choices: Cello in Strings, Piano in Keys, Sitar and "Other folk" in Folk, and "Other electronic" in Electronic. Five existing skills get new icons: Strings, Other strings, Brass, Other brass and Synth. Each new icon is a Noun Project icon raburt3 chose, credited like the rest.

### Problem Frame

Today a cellist, pianist or sitar player has to pick a family entry such as "Strings" or type their instrument into an Other box, and folk and electronic musicians have no Other entry at all. Several skills also borrow a sibling's icon: Strings and Other strings show the violin, and Brass and Other brass show the trumpet. Now that skill choices are large icon tiles, those duplicates make neighbouring tiles hard to tell apart.

### Key Decisions

- **Cello and Piano join their families.** Cello is a Strings instrument and Piano a Keys instrument, as Violin and Organ already are, so family requests and players match both ways. Governs R5. (session-settled: user-approved — chosen over leaving them outside any family: proposed in the scoping summary, and the user confirmed)
- **Sitar, "Other folk" and "Other electronic" stand alone.** Folk is a display group rather than a family, and Electronic has no umbrella entry, so each matches only itself, like "Other instrument". Governs R6. (session-settled: user-approved — chosen over creating new Folk or Electronic families: proposed in the scoping summary, and the user confirmed)
- **Saved skills are not moved.** Someone who ticked "Other strings" and typed "cello" keeps exactly that; nothing converts it to Cello. Governs R7. (session-settled: user-approved — chosen over migrating typed descriptions to the new entries: proposed in the scoping summary, and the user confirmed)
- **The chosen icons are used even where they resemble a neighbour.** Other strings gets a harp beside the existing Harp tile, and Brass, Other brass and Trumpet show three different trumpets. Governs R9. (session-settled: user-approved — chosen over substituting less similar icons: raised in the scoping summary, and the user confirmed)

### Requirements

**New choices**

- R1. Cello is a skill in the Strings group.
- R2. Piano is a skill in the Keys group.
- R3. Sitar is a skill in the Folk group.
- R4. "Other folk" in the Folk group and "Other electronic" in the Electronic group are skills that, like the other Other entries, can carry a short typed description.
- R5. A request for Strings matches cellists and a request for Keys matches pianists, and the reverse, the same way family members match today.
- R6. Sitar, "Other folk" and "Other electronic" each match only themselves.
- R7. Skills and needs already saved keep their current values and descriptions.
- R8. The new choices appear everywhere skills already appear: sign-up, the Skills page, Start a project, Contribute, the needs editor, needs chips and feed matching.

**Icons**

- R9. Each skill shows the icon raburt3 chose:

| Skill | Icon |
|---|---|
| Cello (new) | https://thenounproject.com/icon/cello-4686502/ |
| Piano (new) | https://thenounproject.com/icon/piano-4647989/ |
| Sitar (new) | https://thenounproject.com/icon/sitar-4686496/ |
| Other folk (new) | https://thenounproject.com/icon/dulcimer-4686507/ |
| Other electronic (new) | https://thenounproject.com/icon/synthesizer-3631841/ |
| Strings | https://thenounproject.com/icon/bass-3089148/ |
| Other strings | https://thenounproject.com/icon/harp-4686482/ |
| Brass | https://thenounproject.com/icon/trumpet-2902860/ |
| Other brass | https://thenounproject.com/icon/trumpet-3048652/ |
| Synth | https://thenounproject.com/icon/synthesizer-2311508/ |

- R10. Every new icon is credited in the app's icon credits with its title, creator, link and licence, and icons no longer used anywhere lose their credit.

### Acceptance Examples

- AE1. **Covers R1, R5.** **Given** a project version that needs Strings, **when** a user whose only skill is Cello opens the feed, **then** the project shows as a match, as it would for a violinist.
- AE2. **Covers R3, R6.** **Given** a version that needs Sitar, **when** a user who plays only Banjo opens the feed, **then** it is not a match.
- AE3. **Covers R4.** **Given** sign-up, **when** the user ticks "Other electronic", **then** a description box appears, as it does for "Other strings".
- AE4. **Covers R7.** **Given** a user saved "Other strings" described as "cello" before this change, **when** they open the Skills page, **then** "Other strings" is still ticked with "cello", and Cello is not.

### Success Criteria

- A cellist, pianist or sitar player finds their instrument by name without using an Other box.
- No two tiles in the same group show the same icon.

### Scope Boundaries

- No new families or groups, and no changes to the matching rule beyond adding members.
- Existing typed descriptions are not converted to the new entries.
- Icons other than the nine named in R9 are unchanged.
- The static mockup under `prototype/` is unchanged.
- No LLM-generated images; every icon comes from the Noun Project links above.

### Sources / Research

- The vocabulary lives in `shared/src/vocabulary.ts`: `SKILL_CATEGORIES` (display groups), `SKILL_FAMILIES` (matching), `OTHER_SKILLS` (entries that take a description) and `skillLabel`. It also drives server validation and the stored enums, so new skills reach the server through it.
- Icons are 128x128 PNGs drawn through a CSS mask, mapped in `client/src/components/Icon.tsx` and credited in `client/src/assets/icons/credits.json`. Today Strings, Violin and Other Strings share the violin icon (violin-3089144), and Brass, Trumpet and Other Brass share the trumpet icon (trumpet-3089143). Harp uses harp-3089132, and Synth uses synthesizer-4521879.

---

## Planning Contract

Product Contract preservation: changed during the brainstorm's revision only (R4, R6 and R9 gained "Other folk" at the user's request); unchanged by planning.

### Key Technical Decisions

- KTD1. **New stored names are "Cello", "Piano", "Sitar", "Other folk" and "Other electronic".** The two Other entries use the sentence-case form that "Other voice" and "Other instrument" already use, so `skillLabel` shows them unchanged and needs no special case. Stored names are permanent once saved, so they are fixed here.
- KTD2. **Display order puts each new choice where a reader expects it.** Cello goes after Violin, Piano first in Keys before Organ, Sitar after Harmonica, and each Other entry last in its group. Picker order is also the order saved lists keep (`SKILLS`).
- KTD3. **Cello joins `SKILL_FAMILIES.Strings` and Piano joins `SKILL_FAMILIES.Keys`; the Other entries join `OTHER_SKILLS`.** No new family is created. This carries out the matching Key Decisions (R5, R6).
- KTD4. **Shared drawings are split, not swapped in place.** Today `strings.png` (the violin) serves Strings, Violin and Other Strings, and `brass.png` (trumpet-3089143) serves Brass, Trumpet and Other Brass. Rename them to `violin.png` and `trumpet.png` for Violin and Trumpet, whose drawings do not change. Then add new `strings.png`, `other-strings.png`, `brass.png` and `other-brass.png`. Their credits' `used_for` lists shrink to Violin and Trumpet.
- KTD5. **Icons come only from the Noun Project previews named in R9.** Each PNG is made from `static.thenounproject.com/png/<id>-200.png`, resized to 128x128 RGBA, as the existing icons were. Never generate or redraw an icon. The creator for each credit is read from its icon page.
- KTD6. **The Synth credit is replaced, not added to.** synthesizer-4521879 no longer draws anything, so its entry is removed (R10). The credit list goes from 44 to 53 entries: 10 new, 1 removed.

### Assumptions

- Server validation and the Mongoose enums read the shared vocabulary, so new skills are accepted without server code changes; no stored data needs migrating, because values are only added.

---

## Implementation Units

### U1. New skills in the shared vocabulary

- **Goal:** The five new choices exist, sit in their groups, and match as R5 and R6 say.
- **Requirements:** R1, R2, R3, R4, R5, R6, R7, R8; KTD1, KTD2, KTD3.
- **Dependencies:** None.
- **Files:** `shared/src/vocabulary.ts`, `server/test/vocabulary.test.ts`, `client/src/components/SkillPicker.test.tsx`.
- **Approach:** Add the entries to `SKILL_CATEGORIES`, the two family members to `SKILL_FAMILIES`, and the two Other entries to `OTHER_SKILLS`. Update the comment on `skillLabel` if its count of capitalised entries changes (it does not).
- **Test scenarios:**
  - The skill list has 35 instruments, 10 Other entries and 4 studio skills (49 in all), each once.
  - Cello matches Strings both ways, and Piano matches Keys both ways (AE1). Cello does not match Violin, and Piano does not match Organ.
  - Sitar, Other folk and Other electronic each match only themselves (AE2).
  - `skillLabel` shows "Other folk" and "Other electronic" unchanged, and the sentence-case list covers all eleven Other entries.
  - A version needing Strings has that need filled by a Cello part (`remainingNeeds`).
  - The picker's Electronic group reads Synth, Turntables, Samples, MIDI, Other electronic (the existing order test in `SkillPicker.test.tsx`, extended).
- **Verification:** Server tests pass.

### U2. New and replacement icons with credits

- **Goal:** Every skill draws the icon R9 names, no two tiles in a group share a drawing, and every icon is credited once.
- **Requirements:** R9, R10; KTD4, KTD5, KTD6.
- **Dependencies:** U1 (the new skills must exist for the skill-to-icon map to typecheck).
- **Files:**
  - Create in `client/src/assets/icons/`: `cello.png`, `piano.png`, `sitar.png`, `other-folk.png`, `other-electronic.png`, `other-strings.png`, `other-brass.png`.
  - Rename `strings.png` to `violin.png` and `brass.png` to `trumpet.png`, then create new `strings.png` and `brass.png`. Replace `synth.png`.
  - Modify `client/src/components/Icon.tsx`, `client/src/assets/icons/credits.json`.
  - Modify `client/src/components/Icon.test.tsx`, `client/src/components/CreditsFooter.test.tsx`.
- **Approach:** Make each PNG per KTD5. In `Icon.tsx`, point each skill at its file and update the comment saying Violin, Trumpet, Other Strings and Other Brass share their family's drawing. In `credits.json`, add 10 entries (title, creator, icon URL, collection URL, licence), narrow the violin and trumpet entries' `used_for`, and remove the old synthesizer entry. The footer test allows only known creators, so extend its creator pattern with each new creator read from the icon pages. Leave `prototype/` alone.
- **Patterns to follow:** The existing `credits.json` entries and the icon unit of `docs/plans/2026-12-05-1632-feat-more-instruments-plan.md`.
- **Test scenarios:**
  - Every skill draws an icon hidden from assistive technology, and is listed in exactly one credit (the existing per-skill loops, now over 49 skills).
  - Within each picker group, no two skills draw the same image. This replaces the tests that pinned Violin, Trumpet, Other Strings and Other Brass to their family's drawing.
  - The footer lists 53 credits, each linking to a `thenounproject.com/icon/` URL.
  - An unknown skill such as "Kazoo" still draws nothing.
- **Verification:** Client tests pass. In the running app, each new icon reads clearly as a 40px tile and a 28px needs-editor tile, in light and dark mode, with no solid square from a missing transparent background.

---

## Verification Contract

| Gate | Command or check | Applies to | Done signal |
|---|---|---|---|
| Types | `npm run typecheck` | U1, U2 | Exit 0 |
| Lint | `npm run lint` | U1, U2 | Exit 0 |
| Tests | `npm test` | U1, U2 | Server and client suites pass |
| Build | `npm run build` | U1, U2 | Exit 0 |
| Browser check | Run the app per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` | U2 | The Skills page shows the five new tiles in their groups with their icons, "Other folk" and "Other electronic" show a description box when ticked (AE3), a Cello user sees a Strings-needing project as a match (AE1), and the credits footer lists the new icons |

---

## Definition of Done

- U1 and U2 are implemented and every gate passes.
- No existing stored skill name changed, and saved "Other strings: cello" profiles are untouched (AE4).
- Every icon came from its named Noun Project page and is credited; no generated images.
- Scratch downloads and abandoned attempts are not in the diff; `llm_logs_raburt3.csv` changes only through the pre-commit hook.
