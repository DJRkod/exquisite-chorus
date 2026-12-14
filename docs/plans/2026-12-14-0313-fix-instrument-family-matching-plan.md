---
title: Instrument Family Matching - Plan
type: fix
date: 2026-12-14
topic: instrument-family-matching
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Instrument Family Matching - Plan

## Goal Capsule

- **Objective:** A musician's feed and "Needs you" highlights show only needs they actually fit: a Xylophone player no longer sees projects that want Percussion, while a Percussion player still sees projects that want Xylophone, an "Other percussion" player still sees them too, and a Xylophone stem still fills a Percussion need.
- **Means:** split the one shared skill-matching rule into a one-way "fits" rule for people and the existing two-way rule for filling needs (KTD1).
- **Product authority:** raburt3, issue #112 (decision of 2026-12-14).
- **Execution profile:** one PR off `main`, per `CLAUDE.md`. No stored data changes, no migration.
- **Stop conditions:** stop and ask raburt3 if any caller turns out to need the two-way rule for a "does this person fit" question, or if #113 has already changed `remainingNeeds` or `SkillNotes` in a way that makes the edits below overlap (see Risks).
- **Who finishes:** the implementer opens the PR; raburt3 merges.

---

## Product Contract

### Summary

Playing a named instrument stops matching requests for its family, in all seven families. An Other entry in a family ("Other strings", "Other voice") still matches requests for its family. A family player still matches requests for any of its instruments, and filling needs keeps matching both ways. The feed's matched list, its "Needs you on vN" line and the need highlights on the feed and project page all follow the new rule.

### Problem Frame

Since 5a2fed1, a family name and its instruments match each other both ways through one rule (`skillsMatch` in `shared/src/vocabulary.ts`). raburt3: "if I indicate that I play the Xylophone, tracks that want generic Percussion show up on my feed. We should reverse this decision." A request for a whole family often wants something a single-instrument player cannot give, so those projects are noise in that player's feed.

### Key Decisions

- **Instrument to family only, for every family.** Governs R1, R2, R3. (session-settled: user-directed — chosen over an exact-only feed, removing families entirely, and changing Percussion alone: raburt3 wants family players to keep finding instrument requests and the rule to stay uniform across families.)
- **Other entries keep matching their family.** Governs R1, R6. (session-settled: user-directed — chosen over applying the new rule to Other entries too: "Other" is vague, so it keeps matching its family.)
- **Filling needs is unchanged.** Governs R4. (session-settled: user-directed — chosen over applying the one-way rule to filling too: a Xylophone part is still a Percussion part when a version is built.)

### Requirements

**Who a need fits**

- R1. A player of a named instrument does not fit a need for that instrument's family, for Strings, Brass, Woodwinds, Percussion, Keys, Guitar and Vocals (Violin does not fit a Strings need; Xylophone does not fit a Percussion need).
- R6. A player of an Other entry that belongs to a family still fits a need for that family, as today ("Other strings" fits a Strings need; "Other voice" fits a Vocals need). Other entries in no family ("Other folk", "Other electronic", "Other instrument", "Other studio skill") match only themselves, as today.
- R2. A player of a family fits a need for the family and for each of its instruments, as today.
- R3. Every place that asks whether a person fits a need uses R1, R2 and R6: the "For you" feed's project list, each card's "Needs you on vN" versions, and the need highlights ("you play this") on feed cards and the project page.

**What fills a need**

- R4. Filling needs keeps today's two-way rule: a part fills a need for its family, and a family part fills a need for one of its instruments (`remainingNeeds`).

**Documentation**

- R5. `CONCEPTS.md` and the comments on `SKILL_FAMILIES` describe both rules.

### Acceptance Examples

- AE1. **Covers R1.** Given a user who plays Xylophone and an open project that needs Percussion, the project is not in their "For you" feed and its Percussion chip is not highlighted.
- AE2. **Covers R2.** Given a user who plays Percussion and an open project that needs Xylophone, the project is in their feed, its card says "Needs you on v1", and the Xylophone chip is highlighted.
- AE3. **Covers R4.** Given v1 needs Percussion, when v2 adds a Xylophone stem, v2 no longer needs Percussion.
- AE4. **Covers R6.** Given a user who plays Other voice (beatbox) and an open project that needs Vocals, the project is in their feed and its Vocals chip is highlighted.

### Scope Boundaries

- No change to which skills are in which family, or to the picker groups.
- No change to stored skills, needs or versions.
- The `need=` filter on `GET /api/projects` (API-only, no client uses it) follows the fit rule because it shares the function; this is a consequence, not a goal (KTD2).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Add a one-way `fitsNeed(plays, need)` beside `skillsMatch`, and make `matchingSkills` use it.** `fitsNeed` is true when the two are equal, when `need` is a member of the family `plays`, or when `plays` is an Other entry (in `OTHER_SKILLS`) whose family is `need` (R6). `skillsMatch` keeps its two-way body and becomes the fill rule, used only by `remainingNeeds`. Every current caller of `matchingSkills` asks "which needs does this person fit", so they all pick up the new rule with no call-site change (see the caller table below). Keeping both names avoids touching the call sites and the `remainingNeeds` body that #113 is likely to edit. Rejected: renaming `matchingSkills` to something like `needsFitBy`, which is clearer but touches five call sites in files #113 also edits.
- KTD2. **The `need=` list filter keeps using `matchingSkills`.** `GET /api/projects?need=X` reads as "projects that a player of X fits". So `need=Woodwinds` still returns Saxophone and Clarinet projects, and `need=Drums` stops returning Percussion projects. Rejected: giving the filter its own two-way rule, a second rule for an API nobody calls from the client.

### Caller audit

Every use of the matching functions, and the rule each needs:

| Caller | Question it asks | Rule |
|---|---|---|
| `server/src/projects/routes.ts` `GET /projects`, `matched=true` filter (`needs: { $in: matchingSkills(user.skills) }`) | Which projects need this viewer | fit (one-way) |
| same handler, `need=` filter | Which projects a player of X fits (KTD2) | fit |
| same handler, `matchedVersions` (`fits = matchingSkills(user.skills)`) | Which published versions need this viewer ("Needs you on vN") | fit |
| `client/src/feed/FeedPage.tsx` `ProjectCard` `fits` | Which chips to highlight and sort first | fit |
| `client/src/projects/ProjectPage.tsx` `played` | Which needs to highlight on the project page (also the demo project) | fit |
| `client/src/projects/NeedChips.tsx` | Takes `played` from the two callers above | none (comment only) |
| `shared/src/vocabulary.ts` `remainingNeeds` (via `skillsMatch`) | Which needs a new version's parts fill | fill (two-way, unchanged) |
| `server/src/projects/routes.ts` contribution create, `server/src/versionNeeds.ts`, `client/src/projects/ContributePage.tsx`, `client/src/projects/demoProject.ts` | Call `remainingNeeds` | fill (unchanged) |
| `client/src/friends/FriendsPage.tsx` | Shows a friend's skills as text; no matching | none |

No server or client source needs a logic change; only `shared/src/vocabulary.ts` changes behavior.

### Assumptions

- No client caches a matched list across deploys in a way that would need invalidating; the feed is fetched on each visit.

### Risks & Dependencies

Parallel plan #113 (`docs/plans/2026-12-14-0310-feat-multiple-other-descriptions-plan.md`, requirements-only so far) touches the same files. Likely overlaps:

- `shared/src/vocabulary.ts`: #113 will change `SkillNotes` (just above `familyOf`) and probably `remainingNeeds` and its doc comment (its R4 makes each described need its own slot). This plan leaves `SkillNotes`, `remainingNeeds` and its doc comment alone and adds `fitsNeed` after `skillsMatch`, so textual conflicts should stay small. If #113 lands first and rewrites `remainingNeeds`, it must keep calling the two-way rule (`skillsMatch`), never `matchingSkills` or `fitsNeed`.
- `server/test/vocabulary.test.ts`: both add tests. Put this plan's new `describe` between `matchingSkills` and `remainingNeeds`, not at the end of the file, where #113's `remainingNeeds` tests will most likely go.
- `CONCEPTS.md`: #113 will likely rewrite the Need entry. This plan adds a separate "Skill family" entry after Need instead of editing the Need paragraph.
- `client/src/feed/FeedPage.tsx`, `client/src/projects/ProjectPage.tsx`, `client/src/projects/NeedChips.tsx` and `client/src/feed/FeedPage.test.tsx`: #113's R5 changes how needs render. This plan only edits two comments and flips existing tests, and leaves `NeedChips.tsx` untouched.
- Meaning: #113's R6 says matching "follows whatever rule #112 sets", so the two plans do not disagree. Whichever merges second merges `main` into its branch and keeps both sides (`CLAUDE.md`: no rebasing a shared branch).

---

## Implementation Units

### U1. One-way fit rule in the shared vocabulary

- **Goal:** `matchingSkills` returns only the needs a player of the given skills fits. `remainingNeeds` stays as it is.
- **Requirements:** R1, R2, R4, R5 (code comments), R6; KTD1.
- **Dependencies:** none.
- **Files:** `shared/src/vocabulary.ts`, `server/test/vocabulary.test.ts`.
- **Approach:**
  1. Add `fitsNeed(plays, need)` after `skillsMatch` (KTD1), exported so tests can call it directly.
  2. Point `matchingSkills` at `fitsNeed` and reword its doc comment: "every need a player of one of `skills` fits".
  3. Reword the `skillsMatch` doc comment to say it is the fill rule, used by `remainingNeeds`. Do not touch the body.
  4. Rewrite the `SKILL_FAMILIES` comment and the file-header note (lines 21-22) to state both rules: a family player fits a member's need, and a named instrument's player does not fit the family's need, but an Other entry's player does (R6); for filling a family and its members match both ways, and two members never match.
- **Patterns to follow:** the existing `familyOf` helper and the plain-function, erasable-syntax style the file header requires (the file must stay a leaf with no imports).
- **Test scenarios** (`server/test/vocabulary.test.ts`; this seam catches the rule itself but not whether a caller uses it):
  - `fitsNeed('Percussion', 'Xylophone')` is true, and `fitsNeed('Xylophone', 'Percussion')` is false.
  - `fitsNeed('Woodwinds', 'Saxophone')` is true, and `fitsNeed('Saxophone', 'Woodwinds')` is false.
  - `fitsNeed('Other Strings', 'Strings')` is true while `fitsNeed('Violin', 'Strings')` is false, and `fitsNeed('Strings', 'Other Strings')` is true.
  - `fitsNeed('Other voice', 'Vocals')` is true, and `fitsNeed('Vocals', 'Other voice')` is true.
  - `fitsNeed('Other Strings', 'Violin')` is false (an Other entry does not fit a sibling's need).
  - `matchingSkills(['Other folk'])`, `['Other electronic']`, `['Other instrument']` and `['Other studio skill']` still return only themselves.
  - `fitsNeed('Bass', 'Bass')` is true, and siblings (`'Saxophone'`, `'Clarinet'`) are false.
  - For every family in `SKILL_FAMILIES`, each named member fits its own need but not the family's need, each Other member fits both, and the family fits every member's need.
  - `matchingSkills(['Saxophone'])` is `['Saxophone']`, replacing the old "adds the family to a member" expectation, and `matchingSkills(['Other Woodwinds'])` is `['Other Woodwinds', 'Woodwinds']` (sorted).
  - `matchingSkills(['Woodwinds'])` still lists the family and all six members.
  - `matchingSkills(['Strings', 'Violin'])` still has no duplicates and still equals the Strings family list.
  - Keep the existing `skillsMatch` two-way tests and the "Other entries" block, retitled as the fill rule.
  - Covers AE3. `remainingNeeds(['Percussion'], ['Xylophone'])` is `[]`. `remainingNeeds(['Drums', 'Tambourine'], ['Percussion'])` stays `['Tambourine']`. The existing `remainingNeeds` block passes unchanged.
- **Verification:** the vocabulary tests pass with the old "member matches family" `matchingSkills` expectations replaced, and the `remainingNeeds` block untouched.

### U2. Feed and "Needs you on vN" follow the rule (server)

- **Goal:** prove the server's matched feed, `need=` filter and `matchedVersions` follow R1, R2 and R6. No source change is expected (see the caller audit).
- **Requirements:** R1, R2, R3, R6; KTD2.
- **Dependencies:** U1.
- **Files:** `server/test/projects.test.ts`, `server/test/branchNeeds.test.ts`.
- **Approach:**
  1. Update the instrument-family feed block in `server/test/projects.test.ts` ("shows a family request to someone who plays a member" and its neighbours) to the new expectations.
  2. Rewrite "matches a version through instrument families" in `server/test/branchNeeds.test.ts`: the family player gets `matchedVersions`, the member player does not.
  3. Leave the comments in `server/src/projects/routes.ts` as they are; they describe the viewer's skills, not the direction.
- **Patterns to follow:** the existing `feedFor(skills)` helper and the `matchedFeed` helper in `branchNeeds.test.ts`.
- **Test scenarios** (Mongo memory-server integration; catches the query and `matchedVersions` wiring, not the client highlight):
  - Covers AE1. A Saxophone player's matched feed is `['Saxophone wanted']`; "Woodwinds wanted" is gone.
  - A Woodwinds player still sees `['Saxophone wanted', 'Woodwinds wanted']`.
  - A Clarinet player sees `[]`.
  - A Drums player sees `[]`, and an Electric guitar player sees `[]`.
  - A Percussion player sees "Percussion wanted". Add a "Xylophone wanted" project to the fixture, and check the Percussion player sees it while a Xylophone player does not see "Percussion wanted".
  - An Other Percussion player still sees "Percussion wanted" (R6).
  - A Banjo player still sees `[]`.
  - Covers AE2. A project whose v1 needs Xylophone gives a Percussion player `matchedVersions: [1]`.
  - A project whose v1 needs Woodwinds is not in a Saxophone player's matched feed at all, and on the full list (no `matched`) its `matchedVersions` is `[]` for that player.
  - `need=Drums` does not return a project that needs only Percussion. `need=Woodwinds` still returns the Saxophone and Clarinet projects. The "combines a family filter with the matched feed" test still returns only "Sax and bass".
- **Verification:** the server suite passes, with the old two-way feed expectations rewritten rather than deleted.

### U3. Highlights on the feed and project page (client)

- **Goal:** the "you play this" highlight and the played-first ordering follow R1, R2 and R6, and the comments say so.
- **Requirements:** R1, R2, R3, R6.
- **Dependencies:** U1.
- **Files:** `client/src/feed/FeedPage.tsx`, `client/src/projects/ProjectPage.tsx`, `client/src/feed/FeedPage.test.tsx`, `client/src/projects/ProjectPage.test.tsx`.
- **Approach:**
  1. Replace the two comments that say "so a Woodwinds need counts for a saxophonist" (`ProjectCard` in `FeedPage.tsx`, `played` in `ProjectPage.tsx`) with the new direction: a Saxophone need counts for a Woodwinds player, and a Woodwinds need for an Other woodwinds player.
  2. Leave `NeedChips.tsx` alone; its "already widened by matchingSkills" comment stays true.
- **Test scenarios** (component tests with mocked API; catch the highlight logic, not the server's list):
  - Rewrite "marks a family need for someone who plays one of its instruments" in `FeedPage.test.tsx`: a Saxophone player's Woodwinds chip is not highlighted. Add the reverse: a Woodwinds player's Saxophone chip is highlighted and sorted first.
  - Covers AE4. Keep "shows a beatboxer that a Vocals need fits them" as it is; it must still pass.
  - Rewrite "highlights the needs you play, a family need included" in `ProjectPage.test.tsx`: Bass and Saxophone against needs Bass, Drums, Woodwinds highlight Bass only. Add a Percussion player against a Xylophone need, which is highlighted.
  - Leave "shows a need with its description…" (Other Strings to Other Strings, an exact match) as it is.
- **Verification:** client tests pass. On a local run, a Xylophone account's "For you" feed has no Percussion-only projects.

### U4. CONCEPTS.md

- **Goal:** the glossary states who a need fits and what fills it.
- **Requirements:** R5.
- **Dependencies:** none.
- **Files:** `CONCEPTS.md`.
- **Approach:** add a "Skill family" entry after Need, in the glossary's style: a family names a group of instruments (Strings, Brass, Woodwinds, Percussion, Keys, Guitar, Vocals); a family player fits a need for any of its instruments, but a named instrument's player does not fit a need for the family, while an Other entry in the family ("Other strings") still does, since Other is vague; for filling a version's needs, a part fills a need for its family or for one of its instruments. Do not edit the Need paragraph (see Risks).
- **Test expectation:** none, documentation only.
- **Verification:** the entry is consistent with the `SKILL_FAMILIES` comment from U1.

---

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| Unit and integration tests | `npm test` (server and client vitest; server uses mongodb-memory-server) | U1-U3 scenarios |
| Types | `npm run typecheck` | `fitsNeed` export and callers type-check across workspaces |
| Lint | `npm run lint` | oxlint clean |
| Manual | `npm run dev`, sign in as a Xylophone player and a Percussion player against seeded Percussion and Xylophone projects, plus an Other voice player against a Vocals project | AE1, AE2, AE4 end to end |

---

## Definition of Done

- `matchingSkills` uses the one-way rule, with the Other-entry exception (R6). `remainingNeeds` and `skillsMatch` behave exactly as before.
- Every row in the caller audit has been checked, and none still relies on the old two-way fit.
- Tests cover both directions for Percussion and Woodwinds, Other Strings fitting a Strings need while Violin does not, the unchanged beatboxer test, and unchanged filling (issue #112 "Done when").
- `CONCEPTS.md` and the `SKILL_FAMILIES` comment describe both rules.
- No leftover experimental code or unrelated edits. `NeedChips.tsx`, `SkillNotes` and `remainingNeeds` are untouched.
- One PR against `main`, not merged by the implementer.
