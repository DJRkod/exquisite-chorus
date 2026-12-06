---
title: Owner tools (edit, close, reopen) and approval status for contributors - Plan
type: feat
date: 2026-12-06
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Owner tools (edit, close, reopen) and approval status for contributors - Plan

## Goal Capsule

- **Objective:** Project owners can maintain their project from the app (fix its details, close it when done, reopen it later), and contributors can see whether the owner approved what they sent.
- **Means:** client-only work on the existing owner-only `PATCH /api/projects/:id` and the `approved` flag that `GET /api/contributions?mine=true` already returns (KTD1), with New Project's detail fields shared rather than copied (KTD2).
- **Product authority:** raburt3, 2026-12-06 session staging the review issues (#49, #53). The other wave-1 lanes are not active scope; needs editing belongs to the branch-needs lane.
- **Open blockers:** none.
- **Execution profile:** one PR from `feat/owner-tools-approval-status` into `main`, opened for review and not merged by the agent (repo `CLAUDE.md`). Units land in order U1 to U5.
- **Stop conditions:** stop and ask if the work seems to need a server or shared-type change (KTD1 says it does not), needs editing, or any edit to `VersionCard.tsx`.

---

## Product Contract

Product Contract preservation: Product Contract unchanged; a Problem Frame was added from the issues it cites.

### Summary

The project page gets owner-only Edit, Close and Reopen; My Projects gets Close and Reopen too. Closing asks for confirmation first. Contributors see Approved or Pending on each version they added, in My Projects.

### Problem Frame

Owners cannot change a project once published, and the close and reopen the API already supports has no button anywhere (#49). Contributors are told they will find the owner's decision under My projects, but that page never shows approval (#53).

### Key Decisions

- **Edit covers the project's details, not its audio or versions.** Governs R1. (session-settled: user-approved — chosen over close/reopen only and over close/reopen plus needs only)
- **Closing confirms; reopening doesn't.** Governs R3. (session-settled: user-approved — chosen over no confirmation)
- **Needs editing is not here.** It moved to the branch-needs lane, where needs belong to versions.

### Requirements

**Owner tools**

- R1. On the project page, only the owner sees "Edit project". It edits title, description, BPM, key, genres and moods (including "Other" descriptions), with the same fields, limits and warnings as New Project.
- R2. Saving shows the updated project right away. A failed save keeps the owner's edits and shows the error, with a way to retry.
- R3. The owner can close an open project from the project page and from My Projects, after a confirmation that it will leave the feed and stop taking new parts. Reopening a closed project happens straight away, from the same places.
- R4. Only the owner sees these controls, and the server still refuses everyone else.

**Approval status**

- R5. In My Projects, each entry under "Versions you added" shows whether the owner has approved it ("Approved") or not yet ("Pending").
- R6. The sent confirmation's promise ("You'll find it under My projects, along with what <owner> decides") is now true.

### Acceptance Examples

- AE1. Covers R1, R2. The owner changes the title and adds a mood; the project page shows the new title and tags after saving.
- AE2. Covers R3. The owner clicks Close, cancels, and nothing changes; clicks Close and confirms, and the project shows "Closed to new parts." and leaves other musicians' feeds. Reopen restores it without a prompt.
- AE3. Covers R4. A non-owner sees none of these controls on the project page.
- AE4. Covers R5. A contributor's v2 shows "Pending", the owner approves it, and the contributor's My Projects shows "Approved".

### Scope Boundaries

- No project deletion.
- No editing of audio, versions or needs (needs are the branch-needs lane).
- Considered and not built: a leave-page warning for an open, unsaved edit form. The form sits on the page the owner is already viewing and Cancel is one click; add one if owners report lost edits.
- Considered and not built: optimistic close and reopen. The control waits for the server, so a failed request never shows a status the server did not store.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers #49 and #53 only. The rest is the current understanding, not a committed roadmap.

- Branch-needs lane: shares the project page; it owns needs editing on version cards. Whichever merges second resolves conflicts there.
- Sign-up and accessibility lane: touches the approve button's focus behaviour on the same page.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **No server or shared-type change.** `PATCH /api/projects/:id` already accepts every R1 field plus `status`, refuses non-owners with 403, and returns the updated `ProjectDto` (`server/src/projects/routes.ts`, `parseProjectUpdate` and the PATCH handler). The 403 and the close/reopen feed behaviour are already covered in `server/test/projects.test.ts` ("PATCH /api/projects/:id", "closes and reopens projects…") and `server/test/collaboration.test.ts`. `GET /api/contributions?mine=true` already returns `approved` on each `MyContributionDto` (via `toContributionDto` in `server/src/models/contribution.model.ts`, defaulting to `false`). R4's server half and R5's data are therefore already in place.
- KTD2. **One shared detail-fields component for New Project and Edit project.** Move the title, BPM, key, genres and moods inputs, the description textarea, their limits, and `validate` out of `client/src/projects/NewProjectPage.tsx` into a shared component and model module, and point New Project at them. This is how R1's "same fields, limits and warnings" stays true, and it follows the repo's rule of reusing components rather than duplicating them. Needs and the contribution levels stay in New Project. The component takes a slot rendered before the description, so New Project keeps its current field order.
- KTD3. **Edit project is an inline form in the project page header, not a separate route.** While editing, the form replaces the title, description and tags in `pp-head`. Saving replaces `project` in the page's loaded data with the PATCH response, which meets R2's "right away" with no reload and keeps the version tree, playback and mixer state. The form is its own component, so `ProjectPage.tsx` gains only a few lines in the header, which keeps the overlap with the branch-needs lane small.
- KTD4. **Edit sends every detail field on each save.** Empty optional fields go as `null` and empty lists as `[]`. The server rule "absent keeps, null clears" then makes the saved project match the form exactly, with no client-side diff. The key splits on its last space ("C♯ minor" gives note `C♯`, mode `minor`), matching `MUSICAL_KEYS`. `needs` and `needNotes` are never sent (Key Decision: needs editing is not here).
- KTD5. **One close/reopen control shared by both pages.** A single component serves the project page and My Projects. It asks with `window.confirm` before closing and not before reopening (Governs R3). It waits for the PATCH, then hands the returned project to its parent. `window.confirm` is the confirmation pattern the app already uses (recording delete in `client/src/my/MyProjectsPage.tsx`, the fifth-tag warning in `client/src/components/TagPicker.tsx`) and the pattern existing tests stub.
- KTD6. **Owner tools depend on a new optional `ProjectSource.updateProject`.** The API route supplies it. The demo route leaves it out, so the demo, which says "nothing is saved", shows no Edit, Close or Reopen. Owner tools render only when `isOwner` is true and the source has `updateProject` (R4).
- KTD7. **My Projects rows stop being one big link.** Each "Your projects" row is now a single `Link` card, and a button cannot sit inside a link. The row becomes a card holding the link (title, badge, tags) with the close/reopen control beside it, the same shape as the "Versions you added" rows.

### High-Level Technical Design

Which components the work adds or re-points:

```mermaid
flowchart TB
  NP[NewProjectPage] --> PDF[Shared detail fields + model]
  EF[Edit project form] --> PDF
  PP[ProjectPage header] --> EF
  PP --> SB[Close/reopen control]
  MP[MyProjectsPage rows] --> SB
  EF --> SRC[ProjectSource.updateProject]
  SB --> API[updateProject in api client]
  SRC --> API
  API --> PATCH[PATCH /api/projects/:id]
```

The edit form's states (R2):

```mermaid
stateDiagram-v2
  [*] --> Viewing
  Viewing --> Editing: Edit project
  Editing --> Viewing: Cancel (draft discarded)
  Editing --> Editing: Save with invalid fields (inline errors)
  Editing --> Saving: Save with valid fields
  Saving --> Viewing: 200, header shows the returned project
  Saving --> Failed: error
  Failed --> Saving: Save again (draft kept)
  Failed --> Viewing: Cancel
```

### Assumptions

These are scope bets made without the user in the session. Each is a small change if wrong.

- Owners can edit the details of a closed project, as the server allows.
- When a save fails because the session expired (401), the form shows the existing `ReauthForm` so the owner can sign in again without losing the draft. Other errors show the server's message, and Save becomes the retry.
- After Close or Reopen, a polite live-region message announces the new state ("Closed to new parts." / "Reopened."), and focus stays on the control, whose label changes.
- Opening the edit form moves focus to the title field. Saving or cancelling returns focus to "Edit project".
- The My Projects status label reads exactly "Approved" or "Pending" (R5). The project page's "Approved by <owner>" badge is unchanged.
- The demo project shows no owner tools (KTD6).

### Conflict Points with Parallel Lanes

- `client/src/projects/ProjectPage.tsx`: the branch-needs lane edits the header's needs block and version-card wiring. The accessibility lane edits approve-button focus in `toggleApprove` and the card. This plan touches only the header markup and the loaded-data setter. Whichever merges second keeps both sides.
- `client/src/projects/types.ts` and `client/src/projects/projectRoutes.tsx`: the branch-needs lane may add its own `ProjectSource` method. Both additions are separate optional members, so resolution is additive.
- `client/src/projects/NewProjectPage.tsx`: the New Project robustness lane rewrites step navigation and BPM parsing. KTD2 moves the detail inputs and `validate` out of this file. Whichever merges second moves the robustness lane's BPM rule into the shared model, so New Project and Edit project keep the same rule.
- `client/src/projects/VersionCard.tsx` is not touched.

---

## Implementation Units

### U1. Shared project detail fields

- **Goal:** New Project and Edit project render and validate title, BPM, key, genres, moods and description from one place (KTD2).
- **Requirements:** R1
- **Dependencies:** none
- **Files:**
  - create `client/src/projects/projectDetails.ts` (details type, empty value, limits and messages, `validate`, a project-to-details conversion and a details-to-update-request conversion)
  - create `client/src/projects/ProjectDetailsFields.tsx`
  - modify `client/src/projects/NewProjectPage.tsx`
  - create `client/src/projects/projectDetails.test.ts`
  - test `client/src/projects/NewProjectPage.test.tsx` (existing; must pass unchanged)
- **Approach:**
  1. Move the limit constants, the title-required and BPM messages, and their checks into the model. Keep the needs message and check in New Project.
  2. Add the conversion from a `ProjectDto` (key split per KTD4; null fields become empty strings) and the conversion to an `UpdateProjectRequest` that sends every detail field (KTD4).
  3. Build the fields component from the current New Project markup. It takes an id prefix, the values, an update callback, the errors, and a slot rendered before the description. It renders the existing `TagPicker`, so the fifth-tag warning and Other description come with it.
  4. Point New Project at the model and component with prefix `np`, passing needs and levels through the slot. Keep the existing exports that other files import (`TITLE_MAX` and the others), re-exported or with importers updated.
- **Execution note:** Run the existing New Project tests before and after the move. They are the proof that New Project behaves the same.
- **Patterns to follow:** `client/src/components/TagPicker.tsx` and `client/src/components/SkillPicker.tsx` for id-prefixed reusable form pieces. `toRequest` in `NewProjectPage.tsx` for trimming and omitting blanks.
- **Test scenarios:**
  - `validate` with a blank or whitespace title returns the title-required message.
  - `validate` with BPM `19`, `401` or `92.5` returns the BPM message. BPM `20`, `400` or blank passes.
  - A project with `musicalKey: 'C♯ minor'` converts to note `C♯`, mode `minor`. A null key converts to an empty note and mode `major`.
  - Details with blank description, BPM and key, and no genres, convert to `description: null`, `bpm: null`, `musicalKey: null`, `genres: []`, with no `needs` or `needNotes` key.
  - A genre note is sent only while the genres include Other, and is otherwise `null`.
  - Every existing `NewProjectPage.test.tsx` case passes without edits.
- **Verification:** New Project looks and behaves as before, and both pages import the same limits and checks.

### U2. API client and project source

- **Goal:** The client can send a project update, and the project page reaches it through its source (KTD6).
- **Requirements:** R2, R3, R4
- **Dependencies:** none
- **Files:**
  - modify `client/src/api/client.ts` (add `updateProject`, a PATCH to the project path with an `UpdateProjectRequest`, returning `ProjectDto`)
  - modify `client/src/projects/types.ts` (optional `updateProject` on `ProjectSource`)
  - modify `client/src/projects/projectRoutes.tsx` (the API route supplies it; the demo does not)
  - test `client/src/api/client.test.ts`
- **Patterns to follow:** `approveVersion` and `createProject` in `client/src/api/client.ts`. The `contributeUrl` optional member for a capability the demo lacks.
- **Test scenarios:**
  - `updateProject('p1', { status: 'closed' })` sends PATCH to `/api/projects/p1` with that JSON body and resolves to the returned project.
  - A 403 reply rejects with an `ApiError` whose status is 403.
- **Verification:** Typecheck passes. The demo route still compiles without the new member.

### U3. Close and reopen control

- **Goal:** One control closes a project after confirmation and reopens it at once, for both pages (KTD5).
- **Requirements:** R3
- **Dependencies:** U2
- **Files:**
  - create `client/src/projects/ProjectStatusButton.tsx`
  - create `client/src/projects/ProjectStatusButton.test.tsx`
- **Approach:**
  - It receives the project, a function that sends the status change, and a callback for the returned project.
  - Its label names the project for screen readers where several rows share a page, for example "Close Porch Song".
  - The confirmation says the project will leave the feed and stop taking new parts, and that it can be reopened.
  - While the request runs, the button is busy and ignores clicks. On failure it shows an error next to itself and keeps the old status.
- **Patterns to follow:** the recording delete in `client/src/my/MyProjectsPage.tsx` (confirm, busy state, error text).
- **Test scenarios:**
  - Covers AE2. Close on an open project, with the confirm cancelled, sends nothing and the label stays Close.
  - Covers AE2. Close with the confirm accepted sends `{ status: 'closed' }` and calls the callback with the returned closed project.
  - Covers AE2. Reopen on a closed project sends `{ status: 'open' }` without calling `window.confirm`.
  - A rejected request shows an error and leaves the label as it was.
  - A second click while the request runs sends nothing more.
- **Verification:** Both statuses toggle in isolation with the confirm rule from R3.

### U4. Owner tools on the project page

- **Goal:** The owner edits details inline and closes or reopens the project from its page. Others see none of it (KTD3).
- **Requirements:** R1, R2, R3, R4
- **Dependencies:** U1, U2, U3
- **Files:**
  - create `client/src/projects/EditProjectForm.tsx`
  - modify `client/src/projects/ProjectPage.tsx` (header only, plus a setter that replaces `project` in the loaded data)
  - modify `client/src/projects/projectPage.css`
  - test `client/src/projects/ProjectPage.test.tsx`
- **Approach:**
  1. The form starts from the project's details (U1 conversion), renders the shared fields with its own prefix, and validates before sending.
  2. On save it calls `source.updateProject` with the full update (KTD4). On success it hands back the project. On failure it keeps the draft and shows the error, with `ReauthForm` for a 401.
  3. In the header, the owner with `source.updateProject` sees "Edit project" and the U3 control. Editing swaps the title, description and tags for the form.
  4. The page's derived state (`contributeUrl`, "Closed to new parts.", tags) follows the replaced project, with no reload.
- **Patterns to follow:** `patchVersion` in `ProjectPage.tsx` for updating loaded data in place. The publish error and `ReauthForm` handling in `NewProjectPage.tsx`.
- **Test scenarios:**
  - Covers AE1. The owner opens Edit project, changes the title, ticks a mood and saves. PATCH carries the new title and moods, and the header shows the returned title and tags with the form gone.
  - Covers AE3. A signed-in non-owner sees no Edit project, Close or Reopen.
  - Signed out, no owner tools appear.
  - The demo project shows no owner tools.
  - Covers AE2. The owner closes from the page with the confirm accepted. "Closed to new parts." appears, "Add your part on top of vN" disappears, and Reopen appears. Reopen brings the add-part button back without a prompt.
  - A blank title shows the title-required error and sends nothing.
  - A 500 on save keeps the typed title in the field, shows an error, and a second Save succeeds and updates the header.
  - A 401 on save shows the sign-in form, and the draft is still there.
  - Cancel discards the draft and the header shows the unchanged project.
  - Ticking Other under genres and typing a description sends `genreNote`. Unticking Other sends `genreNote: null`.
  - Editing leaves the open version (`?v=`) and the version tree as they were.
- **Verification:** AE1 to AE3 pass on the project page, and the diff to `ProjectPage.tsx` is limited to the header and the project setter.

### U5. My Projects: close, reopen and approval status

- **Goal:** Owners close and reopen their projects from My Projects, and contributors see Approved or Pending on each version they added.
- **Requirements:** R3, R5, R6
- **Dependencies:** U3
- **Files:**
  - modify `client/src/my/MyProjectsPage.tsx`
  - modify `client/src/my/myProjectsPage.css`
  - test `client/src/my/MyProjectsPage.test.tsx`
- **Approach:**
  - Restructure each "Your projects" row per KTD7, and add the U3 control.
  - On success, replace that row's project through the list setter that `useList` already returns. The Open/Closed badge then follows.
  - In "Versions you added", add a status label per row: "Approved" when `approved` is true, otherwise "Pending", including when the field is absent.
- **Patterns to follow:** the existing `badge` / `badge my-closed` styling, and the "Versions you added" row shape.
- **Test scenarios:**
  - Covers AE2. Close on an open row, with the confirm accepted, sends `{ status: 'closed' }` for that project, and the row's badge reads Closed with a Reopen control.
  - Reopen on a closed row sends `{ status: 'open' }` with no confirm, and the badge reads Open.
  - The row's title still links to the project page.
  - Covers AE4. A version with `approved: false` shows "Pending". After a reload in which the API returns `approved: true`, it shows "Approved".
  - A version with no `approved` field shows "Pending".
- **Verification:** R5 is visible in the list, so the sent page's promise (R6) holds with no change to `ContributePage.tsx`.

---

## Verification Contract

| Gate | Command (repo root, Node 24) | Proves |
| --- | --- | --- |
| Types | `npm run typecheck` | Shared model, source member and client function line up across client and server workspaces |
| Unit and component tests | `npm test` | U1 to U5 scenarios, plus unchanged New Project, server PATCH and close/reopen tests (KTD1) |
| Lint | `npm run lint` | No new oxlint findings |
| Build | `npm run build` | The client bundles with the new components |
| Browser check | Run the app locally (see `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`) | As owner: edit title and a mood, close with cancel then confirm, reopen, from both pages. As a second user: no owner controls, and the closed project is gone from the feed. As a contributor: Pending, then Approved after the owner approves |

---

## Definition of Done

- R1 to R6 hold, and AE1 to AE4 each have a passing test named in U3 to U5.
- New Project's existing tests pass unchanged, and New Project and Edit project share one set of detail fields and checks (KTD2).
- No server, shared-type or `VersionCard.tsx` change is in the diff.
- Every gate in the Verification Contract passes.
- No plan IDs (R, U, KTD or AE numbers) appear in code, comments or test names.
- No dead or experimental code from abandoned approaches remains in the diff.
- The work is in one PR from `feat/owner-tools-approval-status`, left open for review and not merged by the agent.

| Unit | Done when |
| --- | --- |
| U1 | Shared model and fields exist with their tests, and New Project uses them |
| U2 | `updateProject` exists and is tested, and only the API source supplies it |
| U3 | Control passes its confirm, no-confirm, failure and double-click tests |
| U4 | Project page owner tools pass AE1 to AE3 and the save-failure tests |
| U5 | My Projects close/reopen and the Approved/Pending label pass their tests |
