---
title: More Instruments - Plan
type: feat
date: 2026-12-05
topic: more-instruments
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# More Instruments - Plan

## Goal Capsule

- **Objective:** Musicians who play something other than the eight instruments the app knows today can say what they play, get matched to projects that need it, and see it with an icon that looks like the rest of the app.
- **Means:** One shared family map and matching rule in the vocabulary, reused by every place that compares skills (KTD1).
- **Product authority:** This Product Contract, then the Planning Contract. User-created tags (issue #14) are not active scope.
- **Open blockers:** None.
- **Execution profile:** One PR, units U1–U5 in order. Build in a new worktree on a feature branch from `origin/main`. Never switch or commit from the main checkout, which holds the user's uncommitted files on another branch. Open the PR against `main` and never merge it.
- **Stop conditions:** Stop and ask if an icon from the approved list can't be fetched, or if it reads badly at the app's 34px size. Don't substitute another icon without the user's approval.
- **Who finishes:** `ce-work` builds and verifies. The user decides on merging.

---

## Product Contract

### Summary

The instrument list grows from 8 to 30. Instruments are grouped into families. A family matches its members in both directions, so a request for Woodwinds reaches saxophonists, and a saxophonist sees Woodwinds requests. Every new instrument has an icon in Eucalyp's style.

### Problem Frame

The app knows eight instruments: Vocals, Guitar, Bass, Drums, Keys, Synth, Strings and Brass. A saxophonist, fiddler, accordionist or DJ can't say what they play. A project that wants one of them can't ask for it either. Matching between a project's needs and a musician's skills is by exact name. So simply adding specific names next to the family names (Violin next to Strings) would split the audience: a project asking for Strings would miss everyone who ticked only Violin. Heuristic evaluation issue #14 raised the same coverage gap and proposed user-created tags. This work closes most of the gap with a curated list instead.

### Requirements

**The list**

- R1. The instruments are these 30, in six families plus eight standalone instruments:

| Family (pickable itself) | Members |
|---|---|
| Strings | Violin, Harp |
| Brass | Trumpet, French horn |
| Woodwinds | Saxophone, Clarinet, Flute, Recorder, Bagpipes |
| Percussion | Drums, Tambourine, Maracas, Xylophone |
| Keys | Organ, Accordion |
| Guitar | Electric guitar |
| Standalone | Vocals, Choir, Bass, Banjo, Mandolin, Harmonica, Synth, Turntables |

- R2. The studio skills (Production, Mixing, Lyrics) are unchanged.
- R3. Every existing skill name keeps its exact spelling and meaning, so stored users, projects and contributions stay valid without a migration.

**Matching**

- R4. A family and each of its members match each other in both directions. Members of the same family do not match each other, and standalone instruments match only themselves.
- R5. The personal feed shows a project to a musician when any of the project's needs matches any of the musician's skills under R4.
- R6. The feed's "You play this" marking on a project's needs uses R4.
- R7. On the contribute page, the parts pre-ticked for a contributor are the ones that match a project need under R4.

**Picker and icons**

- R8. The skill picker, wherever it appears today (sign-up, the Skills page, New Project), shows instruments in labelled groups of related instruments, with each family's members kept together with that family. These groups are only for display; matching follows R4's families, not the picker groups.
- R9. Every instrument in R1 shows an icon. All icons are Eucalyp's Noun Project glyphs except Organ, which uses Side Project's glyph.
- R10. Every new icon is credited in the footer's icon credits, with title, creator and link, as the CC BY 3.0 license requires.

### Acceptance Examples

- AE1. **Covers R4, R5.** **Given** a project needing Woodwinds, **when** a musician whose only instrument is Saxophone opens their feed, **then** the project appears.
- AE2. **Covers R4, R5.** **Given** a project needing Saxophone, **when** a musician who ticked only Woodwinds opens their feed, **then** the project appears. A musician who ticked only Clarinet does not see it.
- AE3. **Covers R4, R5.** **Given** a project needing Percussion, **when** a kit drummer (Drums) opens their feed, **then** the project appears. A project needing Guitar likewise reaches someone who ticked only Electric guitar.
- AE4. **Covers R4.** A project needing Guitar does not reach a Banjo or Mandolin player. A project needing Keys does not reach a Synth player.
- AE5. **Covers R6.** A Saxophone player viewing a project that needs Woodwinds sees Woodwinds marked "You play this".
- AE6. **Covers R7.** A Saxophone player contributing to a project that needs Woodwinds and Bass has Saxophone pre-ticked, and Bass is not.
- AE7. **Covers R3.** A user whose stored skills are Strings and Drums from before the change signs in and sees both still ticked. Drums now sits in the Percussion group.

### Key Decisions

- **Specific instruments grouped into families that match both ways.** Governs R1, R4–R7. (session-settled: user-directed — chosen over family names only, and over specific instruments with no family links: families alone are too vague, and unlinked names would split who sees a request.)
- **Drums belongs to Percussion, and Electric guitar to Guitar.** Governs R1, R4. (session-settled: user-approved — chosen over keeping them as separate exact names: these pairs are close enough that a request for one should reach the other.)
- **A trimmed list of 30.** Governs R1. (session-settled: user-directed — chosen over a longer draft: Castanets, Woodblock, Cymbals, Pan flute, Ocarina and Theremin were dropped for a shorter picker.)
- **Icons must match Eucalyp's style; other creators only where the user judged the fit right.** Governs R1, R9. (session-settled: user-directed — chosen over text-only chips and over taking any available icon: of the other-creator candidates reviewed side by side, only Side Project's Organ was accepted.)
- **No icon for "Hand drum".** Eucalyp's "Drum" glyph is a bass drum on a stand and would read as a duplicate of Drums, so the instrument was left out.
- **Violin and Trumpet share their family's icon.** Strings' current icon is a violin and Brass's is a trumpet, so a second glyph would only duplicate the drawing. Governs R9.

### Scope Boundaries

- Cello, Ukulele, Trombone, Tuba, Double bass, Sitar, Steelpan, Bongos and Theremin, because no candidate icon fit the style.
- User-created tags for instruments, genres and moods (issue #14).
- Counts or roles on a need, such as "2× Guitar" or "lead guitar".
- Editing a project's needs after it is created.
- Renaming or removing any existing skill.
- Changes to genres, moods or the studio skills.

### Sources / Research

- Eucalyp's "Music Instrument Glyph" collection supplies most icons: https://thenounproject.com/browse/collection-icon/music-instrument-glyph-90692/. Accordion 3089118, Bagpipe 3089119, woodwind 3089123, flute blow 3089126, Banjo 3089127, Clarinet 3089128, Harmonica 3089129, electric 3089131, Harp 3089132, Maracas 3089133, Horn 3089134, Mandolin 3089135, percussion 3089137, soprano (recorder) 3089140, Saxophone 3089141, Tambourine 3089142, Xylophone 3089146.
- Eucalyp's other sets: Turntable 2610176 (Music and multimedia glyph) and choir 3158986 (Sound studio glyph).
- Side Project, Organ 8495923: https://thenounproject.com/icon/organ-8495923/
- The skill list is defined once in `shared/src/vocabulary.ts` and drives the pickers, server validation and the database enums. Exact-name matching lives in the feed query (`server/src/projects/routes.ts`), the feed's "You play this" marking (`client/src/feed/FeedPage.tsx`) and the contribute page's pre-ticking (`client/src/projects/ContributePage.tsx`).
- Icons are looked up by lowercased skill name in `client/src/components/Icon.tsx`, and credits come from `client/src/assets/icons/credits.json`. The prototype's README records the existing icon sourcing: 128px copies of Noun Project previews, all instrument icons by Eucalyp.

Product Contract preservation: changed: R8, now worded as display groups that keep each family together, which matches the picker groups confirmed during planning (KTD2). Otherwise restructured, no scope change: planning resolved the three questions deferred to it (picker groups, the API need filter, seed data) in KTD2, KTD3 and KTD7 and removed them from the contract. The icon-sharing Key Decision now records the choice made, which was one of the two options it allowed.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One family map and one matching rule live in `shared/src/vocabulary.ts`, and every comparison uses them.** The feed query expands a musician's skills to the set they match. The feed's "You play this" marking and the contribute page's pre-ticking call the same pairwise check. `vocabulary.ts` must stay a leaf module (no runtime imports, erasable syntax only), and a plain const object and plain functions satisfy that. This is the first runtime function in `shared`. Because `shared` has no test runner, its tests run under the server's Vitest. Governs R4–R7.
- KTD2. **The picker's groups are presentation; the families are matching.** `SKILL_CATEGORIES` becomes the ordered picker groups: Voice (Vocals, Choir), Guitar & bass (Guitar, Electric guitar, Bass), Folk (Banjo, Mandolin, Harmonica), Drums & percussion (Percussion, Drums, Tambourine, Maracas, Xylophone), Keys (Keys, Organ, Accordion), Electronic (Synth, Turntables), Strings (Strings, Violin, Harp), Brass (Brass, Trumpet, French horn), Woodwinds (Woodwinds, Saxophone, Clarinet, Flute, Recorder, Bagpipes), and Studio (Production, Mixing, Lyrics). A separate family map holds only R1's matching families. `SKILLS` stays the flattened group order and remains the picker and request-body order. Harmonica sits in Folk so that nothing in a family-named group looks like a match that isn't one. Governs R8.
- KTD3. **The API's `need=` filter expands with the same rule.** No page sends it, but leaving one exact-name path would let it drift from the feed. Governs R5.
- KTD4. **Pre-ticking ticks the contributor's own declared skills that match a need.** A Woodwinds player on a Saxophone project gets Woodwinds ticked, because the chips are the contributor's skills, not the project's. The option list (project needs, then the contributor's other skills) is unchanged. Governs R7.
- KTD5. **Icons map skills explicitly, and credits list each icon file once.** `Icon.tsx` replaces the lowercased-name lookup with an explicit skill-to-image map, so multi-word names work and Violin and Trumpet reuse `strings.png` and `brass.png`. Each `credits.json` entry gets a list of the names it serves in place of its single `skill`. The footer still renders one line per icon, keyed by URL. New PNGs are 128×128 RGBA copies of the 200px Noun Project previews, like the existing ones. Only the alpha channel matters, because icons are drawn through a CSS mask. Governs R9, R10.
- KTD6. **The Welcome page's decorative strip shows a fixed selection, not every skill.** At 33 icons, every skill would triple the strip's length. A fixed list of about 12 that mixes old and new instruments keeps the look. Supports R9 without changing product behavior.
- KTD7. **No seed or demo-data changes.** Existing names stay valid (R3), and the seed validates membership only.

### High-Level Technical Design

One source feeds every surface that lists or compares skills:

```mermaid
flowchart TB
  V[shared vocabulary: groups, families, match rule]
  V --> P[SkillPicker: sign-up, Skills, New Project]
  V --> S[Server validation and Mongoose enums]
  V --> F[Feed query and need filter: expanded set]
  V --> M[FeedPage: You play this]
  V --> C[ContributePage: pre-ticked parts]
  I[Icon map and credits.json] --> P
  I --> W[Welcome strip, chips, footer]
```

### Assumptions

- The two-way rule is "a skill matches itself, its family and its members". Sibling members never match. Standalone skills and studio skills match only themselves.
- Stored arrays that hold both a family and a member need no cleanup. Expansion de-duplicates.

### Deferred / Open Questions

- Proposed, needs approval: add a one-line hint to the picker explaining family chips, for example "Pick a family to match any of its instruments, or one instrument to match just that one." Today nothing tells a musician or project owner how ticking Woodwinds differs from ticking Saxophone. The plan builds without it.

### Sequencing

U1 first, because every other unit imports from it. U2, U3 and U4 depend only on U1. U5 depends on U1 and U4, which shares the Welcome page and picker test fixtures. PR #33 (open) also edits `client/src/projects/ContributePage.tsx` next to the lines U3 changes. Whichever PR merges second resolves that one-line conflict and keeps both changes.

---

## Implementation Units

### U1. Family map and matching rule in the shared vocabulary

**Goal:** Define the 30-instrument vocabulary, its picker groups, its families and the matching rule in one place.

**Requirements:** R1, R2, R3, R4; KTD1, KTD2.

**Dependencies:** None.

**Files:**
- Modify `shared/src/vocabulary.ts`
- Create `server/test/vocabulary.test.ts`. It catches rule and list regressions. It does not cover how callers use the rule.
- Modify `client/src/auth/auth.test.tsx`, which asserts the old "Instruments" group name.

**Approach:**
1. Replace `SKILL_CATEGORIES` with the ten groups in KTD2's order, and keep `SKILLS` and `Skill` derived from them.
2. Add the family map from R1: six families and their members.
3. Add a pairwise check: equal, or one is the other's family. Add an expansion that turns a skill list into the de-duplicated set of skills it matches.
4. Keep the leaf constraint in the header comment true, and extend the comment to say the module now holds the matching rule.

**Patterns to follow:** The existing `as const` arrays in `vocabulary.ts`. The `describe('shared vocabulary')` block in `server/test/models.test.ts`, which PR #33 also edits; that is why the new tests go in a new file.

**Test scenarios:**
- Every one of R1's 30 instruments and the 3 studio skills is in `SKILLS` exactly once, under exactly one picker group.
- All 11 of today's names are still present with the same spelling.
- Every family and every member named in the family map is in `SKILLS`, and no skill is a member of two families.
- Covers AE1, AE2. Saxophone matches Woodwinds, and Woodwinds matches Saxophone.
- Covers AE2, AE4. Saxophone does not match Clarinet, Guitar does not match Banjo, and Keys does not match Synth.
- Covers AE3. Drums matches Percussion, and Electric guitar matches Guitar.
- Expanding ['Saxophone'] gives exactly Saxophone and Woodwinds. Expanding ['Woodwinds'] gives the family plus all five members.
- Expanding ['Vocals', 'Mixing'] gives only those two.
- Expanding an empty list gives an empty list. Expanding ['Strings', 'Violin'] has no duplicates.
- The sign-up test asserts the new group names and keeps its "sent in picker order" check.

**Verification:** Typecheck passes in every workspace, including `shared`, and the new vocabulary tests pass.

### U2. Feed and need filter use the rule

**Goal:** The personal feed and the API's need filter match through families.

**Requirements:** R5; AE1–AE4; KTD1, KTD3.

**Dependencies:** U1.

**Files:**
- Modify `server/src/projects/routes.ts`, at the `matched` filter and the `need` filter.
- Modify `server/test/projects.test.ts`. It catches query-level matching against a real in-memory Mongo. It does not cover the client marking.

**Approach:**
1. In the `matched` branch, pass the expanded set of the signed-in user's skills to `$in`.
2. In the `need` branch, validate the name with `parseNeeds` as today, then expand it before `$in`.

**Patterns to follow:** The existing `matched=true` test, which sets up a user with Bass and Vocals and expects only "Bass wanted".

**Test scenarios:**
- Covers AE1. A Saxophone-only user's matched feed includes a project that needs Woodwinds.
- Covers AE2. A Woodwinds-only user's feed includes a project that needs Saxophone, and a Clarinet-only user's feed does not.
- Covers AE3. A Drums user's feed includes a project that needs Percussion, and an Electric guitar user's feed includes a project that needs Guitar.
- Covers AE4. A Banjo user's feed excludes a project that needs Guitar.
- The existing exact-name case (Bass user sees "Bass wanted", not "Drummer wanted") still passes.
- `need=Woodwinds` returns a project that needs Saxophone. `need=Kazoo` still returns 400.
- The user's own projects and closed projects are still excluded under expansion.

**Verification:** Server tests pass, and the earlier feed cases are unchanged.

### U3. "You play this" and contribute pre-ticking use the rule

**Goal:** The feed's marking and the contribute page's default parts follow families.

**Requirements:** R6, R7; AE5, AE6; KTD1, KTD4.

**Dependencies:** U1.

**Files:**
- Modify `client/src/feed/FeedPage.tsx` and `client/src/feed/FeedPage.test.tsx`
- Modify `client/src/projects/ContributePage.tsx` and `client/src/projects/ContributePage.test.tsx`

These component tests catch what the UI marks and pre-ticks from mocked API data. They do not cover server matching.

**Approach:**
1. In FeedPage, mark a need as "You play this" when any of the user's skills matches it.
2. In ContributePage, keep the option list as it is. The default ticks are the options that are the contributor's own skills and match at least one project need.

**Patterns to follow:** The existing FeedPage marking test, with Ada's skills set to Vocals and Bass. The existing ContributePage option-order test, with Jordan's Bass and Keys against needs Bass and Drums.

**Test scenarios:**
- Covers AE5. A Saxophone user sees Woodwinds marked "You play this" on a project that needs Woodwinds and Bass, and Bass unmarked.
- An exact match (Bass user, Bass need) is still marked.
- Covers AE6. A Saxophone user contributing to a project that needs Woodwinds and Bass sees options Woodwinds, Bass, Saxophone, in that order, with only Saxophone pressed.
- A Woodwinds user on a project that needs Saxophone has Woodwinds pressed (KTD4).
- The existing Jordan case still gives options Bass, Drums, Keys with only Bass pressed.
- A user with no matching skill has nothing pre-ticked and can still tick a part by hand.

**Verification:** Client tests pass. The send request carries the ticked parts in option order, as before.

### U4. Picker shows the new groups

**Goal:** Sign-up, the Skills page and New Project show the grouped 30-instrument picker.

**Requirements:** R8; AE7; KTD2.

**Dependencies:** U1.

**Files:**
- Modify `client/src/components/SkillPicker.tsx` and `client/src/components/skillPicker.css`
- Modify `client/src/components/SkillPicker.test.tsx`

The component test catches the group structure and order. Layout is checked in the running app (see the Verification Contract).

**Approach:**
1. The picker already loops over `SKILL_CATEGORIES`. Build each group heading's element id from the group's index, not its name. "Guitar & bass" and "Drums & percussion" contain spaces, and `aria-labelledby` reads a space-separated list of ids, so a name-based id would leave those groups without an accessible name. The visible heading stays the group name.
2. Adjust spacing only if ten group headings look crowded, keeping the existing chip style.
3. In the four groups whose heading is a family's own name (Keys, Strings, Brass, Woodwinds), the family chip comes first, as KTD2's order already gives.

**Patterns to follow:** The existing `role="group"` with `aria-labelledby` per group.

**Test scenarios:**
- The picker renders ten groups with KTD2's names, in KTD2's order. Each group's accessible name equals its visible heading, including "Guitar & bass" and "Drums & percussion".
- Each group's checkboxes appear in KTD2's order.
- Covers AE7. A stored value of Strings and Drums renders both as checked, with Drums inside "Drums & percussion".
- Ticking Saxophone and then Vocals calls `onChange` with Vocals before Saxophone (picker order).

**Verification:** Client tests pass. Sign-up, the Skills page and New Project each show the groups in the running app at desktop width and at 390px.

### U5. New icons, credits and the Welcome strip

**Goal:** Every instrument shows an approved icon, every icon is credited, and the Welcome strip keeps its size.

**Requirements:** R9, R10; KTD5, KTD6.

**Dependencies:** U1, U4.

**Files:**
- Create 20 PNGs in `client/src/assets/icons/`: accordion, bagpipes, choir, clarinet, electric-guitar, flute, french-horn, banjo, harmonica, harp, mandolin, maracas, organ, percussion, recorder, saxophone, tambourine, turntables, woodwinds, xylophone.
- Modify `client/src/assets/icons/credits.json`, `client/src/components/Icon.tsx` and `client/src/components/CreditsFooter.tsx`
- Modify `client/src/components/Icon.test.tsx` and `client/src/components/CreditsFooter.test.tsx`
- Modify `client/src/welcome/WelcomePage.tsx`, plus its test if that test counts icons.

**Approach:**
1. Make each PNG from the 200px preview of the Noun Project icon ID listed in Sources / Research, resized to 128×128 RGBA. The previews are already downloaded to a scratch folder outside the repo. Re-fetch any that are missing from `static.thenounproject.com/png/<id>-200.png`. Never generate or redraw an icon.
2. Replace the lowercased lookup in `Icon.tsx` with an explicit map from every skill to its image. Violin maps to `strings.png` and Trumpet to `brass.png`.
3. Give each `credits.json` entry a list of the skills or icon names it serves, and add 20 entries with title, creator, icon URL, collection URL and license. Organ is credited to Side Project. Leave `prototype/icons/credits.json` alone, because the prototype is out of scope.
4. Point the Welcome strip at a fixed list of about 12 skills.

**Patterns to follow:** The existing `credits.json` entries. `prototype/README.md` records how the existing icons were sourced.

**Test scenarios:**
- Every skill in `SKILLS` draws an icon, hidden from assistive technology. The existing `it.each(SKILLS)` loop covers the 33 skills.
- Every skill in `SKILLS` appears in exactly one credit's list of served names.
- Violin and Strings draw the same image, and so do Trumpet and Brass.
- The footer lists 34 credits, one per icon file: 14 existing and 20 new. Each links to a `thenounproject.com/icon/` URL and ends "by Eucalyp", "by Meko" or "by Side Project".
- The Organ line reads "organ by Side Project". The existing Microphone and Check Mark assertions still pass.
- An unknown skill such as "Kazoo" still draws nothing.

**Verification:** Client tests pass. In the running app, every new icon reads clearly at 34px in the picker, both in the ink colour and in the accent colour, the Welcome strip is the same size as before, and the footer lists the new credits.

---

## Verification Contract

| Gate | Command or check | Applies to |
|---|---|---|
| Unit and component tests | `npm test` (server Vitest with mongodb-memory-server, then client Vitest) | All units |
| Types | `npm run typecheck` (every workspace, including `shared`) | U1, and every unit that uses the rule |
| Lint | `npm run lint` (oxlint) | All units |
| Build | `npm run build` | All units; the shared module must load in the compiled server |
| Running app | Start the server and client locally against a throwaway database (mongodb-memory-server plus the seed) on free ports. In Chromium, sign up as a Saxophone player, check that the feed shows a project needing Woodwinds marked "You play this", and that the contribute page pre-ticks Saxophone. View the picker on sign-up, the Skills page and New Project at desktop width and at 390px. | U2–U5 |
| Icons by eye | Screenshot the picker and the footer, and check every new icon at 34px against the approved candidate sheet | U5 |

---

## Definition of Done

- All 30 instruments in R1 can be picked, matched and shown with their approved icon. The studio skills are unchanged.
- Every Acceptance Example AE1–AE7 has a passing test (U1–U4).
- `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` pass.
- The running-app checks in the Verification Contract pass, with screenshots kept outside the repo.
- Every new icon is a Noun Project preview from the approved list, and none is AI-generated. All are credited in `credits.json` and visible in the footer.
- No existing skill name is renamed or removed.
- No abandoned-attempt code, scratch scripts or downloaded previews remain in the diff.
- A PR is open against `main` from a feature branch. It mentions the expected small conflict with PR #33 in `ContributePage.tsx` and is not merged.
