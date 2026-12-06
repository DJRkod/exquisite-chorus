---
title: Contribution sliders for post-processing, effects and AI - Plan
type: feat
date: 2026-12-05
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Contribution sliders for post-processing, effects and AI - Plan

## Goal Capsule

- **Objective:** Listeners and collaborators can see how each version of a track was made (how processed, how much effect, how much AI), as stated by the person who made it.
- **Product authority:** raburt3, in the 2026-12-05 session that staged wave 1 (issue #40). The surrounding wave-1 areas (#38 genres and moods, #39 Samples, #11 feed look) are not active scope.
- **Open blockers:** none.
- **Means:** three optional fields on every version record, set through one shared slider component on New Project and Contribute, shown on the version card (KTD1, KTD3).
- **Execution profile:** one pull request from a feature branch, per CLAUDE.md. No production run, no migration.
- **Stop conditions:** stop and ask if any requirement would need a stored-data migration, an edit path for sent versions, or a change to the R5 warning text.
- **Who finishes:** the implementing agent builds, tests and opens the PR. raburt3 merges.

---

## Product Contract

### Summary

Every version gets three optional sliders, set by whoever sends it: post-processing, effects and AI. They appear when starting a project (version 1) and when sending a contribution, and each version's card on the project page shows the answers. Choosing full AI asks for confirmation first.

### Key Decisions

- **Optional, starting unset.** Governs R4, R7. (session-settled: user-directed — chosen over required sliders and over sliders pre-set to the lowest value: less friction, and an untouched slider claims nothing)
- **On both New Project and Contribute.** Governs R1. (session-settled: user-approved — chosen over Contribute only: every version, including the first, can be judged the same way by #16)
- **Answers are fixed once a version is sent,** like the rest of a version. Governs R6.

### Requirements

**The sliders**

- R1. New Project and Contribute each show three sliders for the track being sent.
- R2. Post-processing has five steps: Raw, Minimal, Lightly Corrected, Heavily Corrected, Fully Processed. Its help text says it covers digital noise reduction, pitch and time correction, and similar methods.
- R3. Effects has four steps: Raw, Light, Heavy, Full. Its help text says it covers delay, distortion, chorus and other traditional effects. AI has four steps: None, Minimal, Medium, Full.
- R4. Each slider starts unset and can be returned to unset before sending. Sending never requires them.
- R5. Moving AI to Full asks, word for word: "Exquisite Chorus allows all kinds of music on our site, but we are primarily meant to put musicians in contact with other musicians. Fully AI contributions are generally discouraged. Are you sure you want to continue?" Declining moves AI back to its previous value.
- R6. The chosen values are saved with that version and cannot be changed after it is sent.

**Showing them**

- R7. Each version's card on the project page shows the three answers, with an unset slider shown as "Not stated".
- R8. The sliders are usable by keyboard and screen reader, and announce their current step by name, not by number.

**Existing data**

- R9. Versions saved before this change load with all three shown as "Not stated".

### Acceptance Examples

- AE1. Covers R1, R6, R7. A contributor sets Post-processing to Lightly Corrected, Effects to Light, and leaves AI unset. The new version's card shows "Lightly Corrected", "Light" and "Not stated".
- AE2. Covers R5. A contributor moves AI to Full, sees the warning and cancels. AI goes back to where it was. They move it to Full again, accept, and send; the card shows AI Full.
- AE3. Covers R1. An owner starting a project sets Effects to Heavy on New Project; version 1's card shows it.
- AE4. Covers R9. A version saved before this change shows "Not stated" for all three.

### Scope Boundaries

- Sliders don't filter or sort the feed, and don't affect matching.
- No badge or approval logic here. #16 "Exquisite" will read these answers later.
- No editing after sending (R6).

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers #40 only. The rest is the current understanding, not a committed roadmap.

- #16 "Exquisite" badge: depends on this work, since its "no AI" rule reads the AI answer. Whether an unset AI answer can ever qualify is still to decide.
- #41 MIDI and text files: still to decide; it edits Contribute too, so it is planned after this merges.
- #38 genres and moods: can proceed independently; both edit New Project, so whichever merges second resolves a small conflict.

---

## Planning Contract

Product Contract preservation: Product Contract unchanged.

### Key Technical Decisions

- KTD1. **Store each answer as its step name, in three optional fields on the version record.** The fields are `postProcessing`, `effects` and `ai` on `server/src/models/contribution.model.ts`, each a Mongoose string enum. An unset answer is an absent field, and the API returns it as `null`. Names survive reordering or adding a step and read plainly when #16 checks the AI answer, where numeric indexes would not. Absent-means-unset is also what makes R9 work with no migration, the same way `toContributionDto` already handles legacy `parentVersion` and `skillsAdded`.
- KTD2. **The step lists live once in `shared/src/vocabulary.ts`.** Add one ordered, `as const` list per scale (steps exactly as R2 and R3 give them) and one map from field name to list. Server validation, the model enums and the client sliders all read that map, as genres and moods already do. The file stays a leaf with erasable syntax only, per its header comment.
- KTD3. **Each slider is a native `input type="range"` whose leftmost stop is "Not stated".** The range runs from 0 to the scale's length: 0 means unset, 1 to N are the named steps. It starts at 0 (R4), and moving back to 0 returns it to unset. `aria-valuetext` carries the step name, so screen readers announce names rather than numbers (R8). The current step name is also shown as visible text. A native range gives arrow, Home and End keys and the slider role for free, and Mixer already uses one (`client/src/components/Mixer.tsx`). The rejected alternative was a range over the named steps plus a separate Clear button. A native range always has a value, so an unset state would need a fake thumbless look, and the first arrow key press from unset would skip a step.
- KTD4. **The R5 warning uses `window.confirm`, inside the shared slider component.** The component asks only when AI moves from a step that is not Full onto Full. On cancel it keeps the earlier value. `window.confirm` blocks, is announced by screen readers, and is already the app's confirmation pattern (`client/src/my/MyProjectsPage.tsx` delete, tested with a `vi.spyOn(window, 'confirm')` stub). The server does not re-check: the warning is advice, not a rule.
- KTD5. **One shared component renders the three sliders on both pages.** It is `client/src/components/LevelSliders.tsx`, and it is a controlled component. Each page keeps the values in its own state and adds them to the request body only when set. This follows the repo's reuse-over-duplication rule and the existing `SkillPicker` and `NoteInput` components. Display on the card uses a single format helper so "Not stated" is written once.
- KTD6. **The request bodies take the same three fields flat, and omitting a field means unset.** `CreateProjectRequest` (applied to version 1) and `CreateContributionRequest` gain optional `postProcessing`, `effects` and `ai`. The server validates them with the existing `optionalTag` helper in `server/src/projects/routes.ts`, so an unknown step, `null` or a non-string returns 400. On project create, the route strips the three fields from the project document and writes them onto the version 1 record.
- KTD7. **R6 needs no new guard.** No route edits a version after it is created. The approval routes update only `approved`, and `PATCH /api/projects/:id` rejects keys outside its allow-list. The plan adds tests that pin this behavior instead of new code.

### High-Level Technical Design

The data path for one answer, from slider to card:

```mermaid
flowchart TB
  V[shared vocabulary: step lists per field] --> S[LevelSliders on New Project or Contribute]
  V --> P[route parsers: optionalTag per field]
  V --> M[Contribution schema enums]
  S -->|set fields only| P
  P -->|version 1 or new version| M
  M -->|absent field becomes null| D[ContributionDto]
  D --> C[VersionCard: step name or Not stated]
```

The AI slider's transition into Full, inside the shared component:

```mermaid
stateDiagram-v2
  [*] --> NotStated
  NotStated --> Step: move to a step that is not Full
  Step --> Step: move between steps that are not Full
  Step --> NotStated: move back to 0
  NotStated --> Asking: move to Full
  Step --> Asking: move to Full
  Asking --> Full: confirm accepted
  Asking --> Previous: confirm declined (value unchanged)
  Full --> Step: move off Full (no prompt)
  Full --> NotStated: move back to 0
```

### Assumptions

These are unconfirmed guesses made in pipeline mode. The user (raburt3) has not reviewed them.

- The leftmost "Not stated" stop in KTD3 is a good way to show "unset" in a slider. If the user prefers a slider that covers only the named steps, KTD3's rejected Clear-button alternative is the fallback, and only U3 changes.
- On New Project, the sliders go on step 2, "Describe it", in a group headed "How was this track made?" marked optional. They also appear as three rows on step 3, "Check and publish". On Contribute, they go after "What did you add?" and before the note.
- On the version card, each slider is labelled "Post-processing", "Effects" or "AI" and shows the step name. On the New Project review step, an unset slider shows "Not stated", the same wording R7 uses on cards, rather than "Not set", which that page uses for other empty fields.
- The AI slider has no help text, because R3 gives help text only for Post-processing and Effects.
- The demo project in `client/src/projects/demoProject.ts` is left as it is, so its cards show "Not stated" for all three answers.

### Sequencing

U1 creates the shared vocabulary and API types that every later unit uses. U2 (server) and U3 (slider component) depend only on U1. U4 needs U3. U5 needs only U1. Everything ships in one PR.

### Risks & Dependencies

- **Native confirm during a mouse drag:** if a pointer drag reaches Full, the dialog opens while the mouse button is held. Some browsers may keep dragging after the dialog closes. The value stays correct, because the state is controlled and a cancel keeps the earlier value, but the thumb may feel stuck. The jsdom tests cannot catch this, so the Verification Contract includes a manual check in a real browser.
- **Parallel edits to the same files:** #38 (genres and moods) also edits `client/src/projects/NewProjectPage.tsx`, `shared/src/projects.ts` and `server/src/projects/routes.ts`, and #41 edits `client/src/projects/ContributePage.tsx`. Whichever PR merges second resolves the conflicts and keeps both changes, per CLAUDE.md.

---

## Implementation Units

### U1. Shared scales and API contract

- **Goal:** One shared definition of the three scales and the request and response fields that carry them.
- **Requirements:** R2, R3, R6, R9 (KTD1, KTD2, KTD6).
- **Dependencies:** none.
- **Files:**
  - `shared/src/vocabulary.ts`
  - `shared/src/projects.ts`
  - `docs/api.md`
  - `server/test/vocabulary.test.ts` (test)
- **Approach:**
  1. In `vocabulary.ts`, add the three ordered step lists, their union types, and a map from field name (`postProcessing`, `effects`, `ai`) to its list. Keep everything erasable `as const`.
  2. In `projects.ts`, add a type for the three answers. `ContributionDto` gets them as optional fields of type step-or-`null`, alongside the existing optional `parentVersion`, `approved` and `skillsAdded`, so existing client fixtures still typecheck. `CreateProjectRequest` and `CreateContributionRequest` get them as optional step values.
  3. In `docs/api.md`, document the fields: where `ContributionDto` is described, in "Submit a contribution", and in "Create a project". Note that they are optional, cannot be changed after sending, and come back as `null` when unset.
- **Patterns to follow:** `GENRES` and `MOODS` in `shared/src/vocabulary.ts`, and how `server/test/vocabulary.test.ts` pins them.
- **Test scenarios:**
  - Post-processing lists exactly Raw, Minimal, Lightly Corrected, Heavily Corrected, Fully Processed, in that order.
  - Effects lists exactly Raw, Light, Heavy, Full, in that order.
  - AI lists exactly None, Minimal, Medium, Full, in that order.
  - The field map has exactly the keys `postProcessing`, `effects` and `ai`, and each key points to its list.
- **Verification:** the vocabulary test passes, and `npm run typecheck` passes in all three workspaces.

### U2. Store, validate and return the answers

- **Goal:** Both create routes accept and store the answers. Every read of a version returns them, with `null` for unset.
- **Requirements:** R1, R4, R6, R9 (KTD1, KTD6, KTD7).
- **Dependencies:** U1.
- **Files:**
  - `server/src/models/contribution.model.ts`
  - `server/src/projects/routes.ts`
  - `server/test/models.test.ts` (test)
  - `server/test/projects.test.ts` (test)
- **Approach:**
  1. Model: add the three optional string fields with enums from the U1 map and no default. `toContributionDto` maps each absent field to `null`. Widen its `Pick` type to include the new fields.
  2. Routes: `parseCreateProject` and `parseContribution` read each field through `optionalTag` with its step list.
  3. `POST /api/projects`: take the three fields out of the input alongside `recordingId`, so they never reach `new Project(...)`, and add them to the version 1 `Contribution.create`.
  4. `POST /api/projects/:id/contributions`: add the set fields to the new `Contribution`.
  5. `GET /api/contributions?mine=true` needs no change, because it already spreads `toContributionDto`.
- **Patterns to follow:** how `skillsAdded` moves through `parseContribution` and `toContributionDto`, and how `optionalTag` is used for `genre` and `mood`.
- **Test scenarios:**
  - Covers AE1. Send a contribution with `postProcessing: 'Lightly Corrected'`, `effects: 'Light'` and no `ai`. The 201 body and the `GET /api/projects/:id/contributions` entry show `'Lightly Corrected'`, `'Light'` and `ai: null`.
  - Covers AE3. Create a project with `effects: 'Heavy'`. Version 1 in the list has `effects: 'Heavy'` and `null` for the other two. The project document holds none of the three fields.
  - A contribution with `ai: 'Full'` is stored and returned as `'Full'`, so the server does not block it.
  - Sending none of the fields creates the version with all three `null`, on both create routes.
  - An unknown step (`effects: 'Medium'`), a step from another scale (`ai: 'Raw'`), a number, and `null` each return 400 on both routes. No version is created, and an attached recording is not claimed.
  - Covers AE4. A version written straight to the collection without the fields (the legacy shape) comes back from `toContributionDto` and the list route with all three `null`.
  - The model rejects a value outside its enum on save.
  - `GET /api/contributions?mine=true` entries carry the stored answers.
  - `PATCH /api/projects/:id` with any of the three fields returns 400. Approving and then unapproving a version leaves its answers unchanged (R6).
- **Verification:** the server tests pass. A version created without the fields has none of them stored in MongoDB.

### U3. Shared slider component with the AI warning

- **Goal:** One accessible component that shows the three sliders, starts unset, and asks before AI goes to Full.
- **Requirements:** R2, R3, R4, R5, R8 (KTD3, KTD4, KTD5).
- **Dependencies:** U1.
- **Files:**
  - `client/src/components/LevelSliders.tsx`
  - `client/src/components/levelSliders.css`
  - `client/src/components/LevelSliders.test.tsx` (test)
- **Approach:**
  1. Build a controlled component that takes the current answers, an `onChange`, `disabled`, and an id prefix so two instances never share ids. Render a `fieldset` and `legend`, then one labelled range per field, in the order Post-processing, Effects, AI.
  2. For each slider, show the visible step name, set `aria-valuetext` to the same name, and link the help text from R2 and R3 with `aria-describedby`.
  3. Keep the R5 warning text as one exported constant here, copied exactly from R5.
  4. Style with the tokens in `client/src/index.css` (`--accent` for the range, `--muted` for the unset state and help text). Give the unset state a visible difference that does not rely on color alone, such as the "Not stated" text in muted italics.
- **Patterns to follow:** the range in `client/src/components/Mixer.tsx` and its CSS in `client/src/components/mixer.css`. Labelling and hint wiring as in `client/src/components/SkillPicker.tsx`.
- **Test scenarios:**
  - On first render, all three sliders have the `slider` role with their accessible names, value 0, and `aria-valuetext` "Not stated".
  - Setting Post-processing to the third stop calls `onChange` with `postProcessing: 'Lightly Corrected'`. Once re-rendered, its `aria-valuetext` and visible text read "Lightly Corrected".
  - Moving a set slider back to 0 calls `onChange` with that field removed (R4).
  - The Post-processing and Effects sliders are described by their R2 and R3 help text.
  - Covers AE2. With AI at Medium, moving to Full calls `window.confirm` once with the exact R5 text. If the stub returns false, `onChange` is not called and AI still reads "Medium". If it returns true, `onChange` receives `ai: 'Full'`.
  - Moving AI from unset straight to Full (the End key) also asks.
  - Moving AI off Full, and moving the other two sliders to their highest step, never asks.
  - `disabled` disables all three ranges.
- **Verification:** the component tests pass. Using only the keyboard, a user can tab to each slider and step through every named value.

### U4. Put the sliders on New Project and Contribute

- **Goal:** Both sending flows collect the answers and send them with the version (R1).
- **Requirements:** R1, R4, R5, R6 (KTD5, KTD6).
- **Dependencies:** U3.
- **Files:**
  - `client/src/projects/NewProjectPage.tsx`
  - `client/src/projects/ContributePage.tsx`
  - `client/src/projects/NewProjectPage.test.tsx` (test)
  - `client/src/projects/ContributePage.test.tsx` (test)
- **Approach:**
  1. New Project: add the answers to `Details` and `EMPTY_DETAILS`, so going back from review keeps them and "Start another project" clears them.
  2. New Project: render the component on the "Describe it" step and add three rows to the review summary.
  3. New Project: `toRequest` adds only the fields that are set.
  4. Contribute: keep the answers in page state and render the component after the skills fieldset, disabled while `busy`.
  5. Contribute: `handleSend` adds only the set fields to `createContribution`. A retry after a failed send sends the same answers.
  6. Placement and the review wording follow the Assumptions above.
- **Patterns to follow:** how each page already handles `needs` and `needNotes` (New Project) and `skillsAdded` (Contribute), and both pages' existing API stubs in their tests.
- **Test scenarios:**
  - Covers AE3. On New Project, set Effects to Heavy and publish. The `createProject` body has `effects: 'Heavy'` and no `postProcessing` or `ai` key. The review step shows Effects "Heavy" and "Not stated" for the other two.
  - On New Project, publishing with no slider touched sends none of the three keys (R4).
  - Going from review back to Describe it keeps the slider values. "Start another project" resets them to "Not stated".
  - Covers AE1. On Contribute, set Post-processing to Lightly Corrected and Effects to Light, then send. The `createContribution` body carries those two values and no `ai` key.
  - Covers AE2. On Contribute, move AI to Full and decline (AI stays where it was). Move it again and accept, then send. The body has `ai: 'Full'`.
  - On Contribute, the sliders are disabled while the mix uploads. After a failed send, Retry sends the same answers.
- **Verification:** the page tests pass. In the running app, both forms show the three sliders, and a sent version stores what was chosen.

### U5. Show the answers on each version card

- **Goal:** Every version card on the project page shows the three answers (R7).
- **Requirements:** R7, R9 (KTD1, KTD5).
- **Dependencies:** U1.
- **Files:**
  - `client/src/projects/format.ts`
  - `client/src/projects/VersionCard.tsx`
  - `client/src/projects/projectPage.css`
  - `client/src/projects/format.test.ts` (test)
  - `client/src/projects/ProjectPage.test.tsx` (test)
- **Approach:**
  1. Add a format helper that returns the step name, or "Not stated" for `null` or a missing field.
  2. `VersionCard` renders a small description list after the meta line, always with all three rows, labelled as in the Assumptions.
  3. Style it with the existing card tokens in `projectPage.css`.
  4. `client/src/projects/types.ts` needs no change, because `VersionNode` extends `ContributionDto`.
- **Patterns to follow:** the `vc-meta` and `vc-note` treatment in `client/src/projects/VersionCard.tsx`. Small pure helpers in `client/src/projects/format.ts`, tested in `client/src/projects/format.test.ts`.
- **Test scenarios:**
  - The format helper returns the step name for a set value, and "Not stated" for both `null` and `undefined`.
  - Covers AE1. A version with `postProcessing: 'Lightly Corrected'`, `effects: 'Light'` and `ai: null` shows "Lightly Corrected", "Light" and "Not stated" on its open card.
  - Covers AE4. A version fixture with none of the fields (the legacy shape) shows "Not stated" three times.
  - Covers AE2. A version with `ai: 'Full'` shows AI "Full".
- **Verification:** the project page tests pass. The demo project at `/demo/project` still renders, with "Not stated" on its cards.

---

## Verification Contract

| Gate | Command or check | Proves |
|---|---|---|
| Types | `npm run typecheck` (root, all workspaces) | Shared types line up across shared, server and client |
| Lint | `npm run lint` | oxlint is clean |
| Server tests | `npm run test -w server` | U1 and U2 behavior on mongodb-memory-server |
| Client tests | `npm run test -w client` | U3, U4 and U5 behavior in jsdom |
| Real-browser check | Run locally per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`, never against production | Dragging AI to Full with the mouse asks, cancel leaves the thumb where it was, keyboard and screen-reader names work, and a sent version's card shows its answers |

---

## Definition of Done

- Every R1 to R9 and AE1 to AE4 is covered by a passing test named in U1 to U5, apart from pointer drag, real keyboard stepping and screen-reader announcement, which the real-browser check in the Verification Contract covers.
- All gates in the Verification Contract pass. The real-browser check ran locally against a throwaway database.
- The R5 warning appears in the code once, word for word.
- No stored-data migration and no edit path for sent versions were added.
- Plan IDs (R, U, AE, KTD numbers) appear nowhere in code, comments or test names.
- `llm_logs_raburt3.csv` and other teammates' files are untouched, and the diff holds no reformatting outside the files listed in the units.
- Code from abandoned attempts is removed from the diff before the PR opens.
- The work ships as one PR from a feature branch, and raburt3 merges it.
