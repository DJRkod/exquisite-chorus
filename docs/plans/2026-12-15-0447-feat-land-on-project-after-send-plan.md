---
title: Land on the Project After Sending a Version - Plan
type: feat
date: 2026-12-15
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Land on the Project After Sending a Version - Plan

## Goal Capsule

- **Objective:** A musician who sends a version lands on the project with their new version open in the tree, and is told whether it is live or waiting on the owner.
- **Means:** On a successful Send, the contribute page navigates to the project page with `?v=<new version>`, handing it a one-time "sent" notice through router state (KTD1, KTD2).
- **Authority:** This plan's Requirements govern behavior; the KTDs govern mechanism.
- **Execution profile:** One PR, client only. No server or API change.
- **Stop conditions:** Stop if the project page cannot show a non-owner's just-sent version (it can today: versions are listed regardless of approval).
- **Who finishes:** `ce-work` implements and verifies; the PR is merged by raburt3 on request.

## Product Contract

### Summary

After Send succeeds, the contributor goes straight to the project page with their new version open, instead of to a separate "sent" confirmation screen. A short notice at the top of the project page carries what the confirmation screen used to say.

### Problem Frame

Today a successful Send turns the contribute page into a confirmation screen ("Your version is on its way to Ana" with "Find another project" and "Back to <project>" buttons). The contributor has to click again to see where their work landed in the version tree, which is the most rewarding moment of contributing.

### Requirements

**Landing**
- R1. When a Send succeeds, the contributor is taken to that project's page with the new version open (`?v=<n>`), so the tree and its card show their version.
- R2. The contribute page is replaced in history, so Back from the project page goes to wherever the contributor was before they opened the contribute page, not to a sent (now empty) form.

**What the contributor is told**
- R3. The project page shows a one-time notice above the versions: on the owner's own project "Your version is now v<n>."; on someone else's project "Sent v<n> to <owner>. You'll find it under My projects, along with what <owner> decides." with My projects as a link.
- R4. The notice is announced to screen readers, and keyboard focus lands on the open version's card heading once the project loads, as when a version is opened from the tree.
- R5. The notice does not reappear on reload, on Back/Forward, or when the project page is opened any other way.

### Key Decisions

- **Go straight to the project page instead of showing the confirmation screen.** (session-settled: user-directed — chosen over keeping today's "sent" confirmation screen with its "Find another project" / "Back to <project>" buttons: raburt3 wants the contributor to immediately see the tree and their contribution in it.) Governs R1, R3.

### Scope Boundaries

- The "Find another project" shortcut goes away with the confirmation screen; the feed is one click away in the header.
- No change to what Send uploads or creates, to failed-send handling, or to the owner's approval flow.
- Considered and not built: highlighting or animating the new node in the tree. The open version is already marked as the open node with its card showing; an extra effect would be polish the request did not ask for.

## Planning Contract

### Key Technical Decisions

- KTD1. **Navigate with router state, replacing the contribute entry.** On success, `navigate(projectUrl(created.version), { replace: true, state: { sent: … } })`, mirroring how the project page hands My projects a `DeletedProjectState` after deleting a project (`client/src/projects/ProjectPage.tsx`, `client/src/my/MyProjectsPage.tsx`). Router state keeps the message out of the URL so a shared link never carries it. Covers R1, R2.
- KTD2. **A typed `SentVersionState` in `client/src/projects/types.ts` carrying only the new version number.** The project page already loads the project and knows whether the viewer owns it and the owner's display name, so it words the notice from those rather than from fields in router state that could drift. Covers R3.
- KTD3. **The project page reads the state once and clears it from history.** Same pattern as My projects' deleted-project notice: read into component state on mount, then `navigate(pathname + search, { replace: true, state: null })`. This keeps `?v=<n>` and makes reload/Back not repeat it. Covers R5.
- KTD4. **Focus the open card's heading once the project has loaded.** Reuse the project page's existing open-card focus (`focusOpenCard` / `openHeading`), but arm it only when the load resolves to ready while a sent notice is held, not on mount: the existing focus effect runs after every render and spends the flag even while `openHeading` is still null during the loading render. The notice itself is a `role="status"` line, so it is announced. Covers R4.

### Assumptions

- A non-owner's just-sent version appears in the tree immediately: the versions list is not filtered by approval (`approved` is a flag on the contribution in `server/src/projects/routes.ts`).
- The sent screen's `sentHeading` focus effect and `sentVersion` state in `ContributePage.tsx` become unused and are removed.

## Implementation Units

### U1. Contribute page navigates to the project on success

- **Goal:** Replace the confirmation screen with a navigation to the project page carrying a `SentVersionState`.
- **Requirements:** R1, R2, R3; KTD1, KTD2.
- **Dependencies:** none.
- **Files:**
  - `client/src/projects/ContributePage.tsx`
  - `client/src/projects/types.ts`
  - `client/src/projects/ContributePage.test.tsx`
- **Approach:**
  1. Add `SentVersionState` (the new version number only, per KTD2) to `types.ts` beside `ProjectTitleState` and `DeletedProjectState`.
  2. In the send handler, after `createContribution` resolves and the page is still mounted, navigate as KTD1 describes instead of setting `sentVersion`.
  3. Remove the sent-screen branch, its heading focus effect and the `sentVersion` state; update the header comment that says "On success the page turns into the 'sent' confirmation".
- **Patterns to follow:** `navigate('/my', { replace: true, state: { deletedProject } satisfies DeletedProjectState })` in `ProjectPage.tsx`.
- **Test scenarios:** (the existing suite renders the whole app with `renderApp`, so a successful send now lands on the project page; its stubs serve `GET /api/projects/p1` and `/contributions`, which must include the created v5 for the tree to open it)
  - Sending to someone else's project lands on `/projects/p1?v=5` and shows "Sent v5 to Ana…" with a My projects link.
  - Sending on the owner's own project lands on the project with "Your version is now v5.".
  - The existing tests that awaited the sent heading (`sentHeading()`) now await the project page notice instead; their assertions on what was uploaded and sent stay unchanged.
  - A failed send still stays on the contribute page with its error and Retry (unchanged).
- **Verification:** The contribute tests pass with the new landing, and no test references the removed confirmation heading.
- **Seam:** these page tests catch the navigation, its URL and the notice text; they miss real browser history behavior (covered in U2's tests and the browser check).

### U2. Project page shows the one-time sent notice

- **Goal:** Read a `SentVersionState`, show and announce its notice once, focus the open card, and clear the state from history.
- **Requirements:** R3, R4, R5; KTD3, KTD4.
- **Dependencies:** U1 (the state type).
- **Files:**
  - `client/src/projects/ProjectPage.tsx`
  - `client/src/projects/projectPage.css` (only if the notice needs spacing)
  - `client/src/projects/ProjectPage.test.tsx`
- **Approach:**
  1. Read the state into component state on mount, as My projects does, and clear it with a replace that keeps the path and `?v=`.
  2. Render the notice as a `role="status"` line above the versions, worded from the loaded project's ownership and owner name (KTD2), with the My projects link for a non-owner.
  3. Arm the existing open-card focus when the project load becomes ready while a sent notice is held (KTD4), so focus moves to the open version's heading on the first render that has it.
- **Patterns to follow:** the deleted-project notice in `client/src/my/MyProjectsPage.tsx`; the open-card focus in `ProjectPage.tsx`.
- **Test scenarios:**
  - Arriving with a sent state for v5 opens v5, shows the notice, and focuses the v5 card heading after the project data resolves (the fetch settles after mount, so the test proves focus is not spent during the loading render).
  - The owner-project wording and the non-owner wording (with a My projects link) each render from their state.
  - After arrival the history entry no longer carries the state (a re-render from the same location shows no notice), and the URL still has `?v=5`.
  - Opening the project page without the state shows no notice.
- **Verification:** The project page tests pass; the notice appears once and only after a send.

## Verification Contract

| Check | Command | Proves |
|---|---|---|
| Client tests | `npm test -w client` | U1 and U2 scenarios; nothing else regresses |
| Typecheck | `npm run typecheck` | the new state type is used consistently |
| Lint | `npm run lint` | repo lint rules |
| Browser | local app per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` | sending a version lands on the project with it open; the notice shows once; Back goes to the page before the contribute page; reload shows no notice |

## Definition of Done

- R1-R5 hold in the browser check and in tests.
- The contribute page no longer has a sent confirmation screen, and no dead code from it remains.
- Client tests, typecheck and lint pass.
- No abandoned-attempt code is left in the diff.
