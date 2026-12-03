---
title: Friends Page Follow-Ups - Plan
type: fix
date: 2026-12-02
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Friends Page Follow-Ups - Plan

## Goal Capsule

- **Objective:** A musician can find, add and remove friends on the Friends page using only a keyboard or screen reader, and the page never misstates who is a friend, how many results there are, or why an action failed.
- **Means:** A small follow-up to PR #22 that touches only the Friends feature files (KTD6).
- **Authority:** The Requirements below win on behavior. The KTDs win on mechanism. A unit overrides neither.
- **Execution profile:** One PR against `main`, built after PR #22 merges. U5 is optional and can be dropped without affecting U1–U4.
- **Stop conditions:**
  - Stop and ask if PR #22 changes shape before merging (for example, the response format or the page structure).
  - Stop and ask if a fix would need changes outside the files listed in the units.
- **Who finishes:** raburt3 opens the PR and asks Zed (zmckinney22) to review. Merging stays with the team.

---

## Product Contract

### Summary

This plan fixes the rough edges a browser check found on the Friends page from PR #22:
- keyboard focus is kept through search, add and remove;
- capped search results and an expired session are said out loud;
- search results never claim a friendship the page doesn't know about;
- the status message clears and the phone layout holds;
- optionally, search ignores accents.

### Problem Frame

PR #22 shipped a working Friends page, approved with follow-ups. A Playwright check against a local copy found these problems:
- **Focus loss:** after each search, add or remove, keyboard focus fell back to the top of the page, because the controls it sat on were disabled or removed.
- **Silent cap:** a search matching 30 musicians showed 25 with no hint.
- **Expired session:** after the session ended in another tab, an action showed a bare "Not signed in". The New Project page and the recordings upload offer an inline sign-in instead.
- **Unknown friend state:** while the friends list had failed to load, a musician who was already a friend showed a disabled "Add friend" button.
- **Polish:**
  - the "Added …" message stayed on screen indefinitely;
  - at phone width, a long name pushed its Remove button onto its own line;
  - "zoe" did not find "Zoë".

None of these break the feature, but the first one makes it hard to use without a mouse, and the next three show the user something untrue.

### Requirements

**Keyboard focus**

- R1. After a search finishes, focus is on the search input, whether the search succeeded, found nothing or failed.
- R2. After a musician is added from the search results, focus stays on that result's action, which now reads "Added".
- R3. After a friend is removed, focus moves to the next friend's Remove button, then the previous one, then the "Your friends" heading when the list is empty.
- R4. While a request is running, pressing a control again does nothing, and focus does not move.

**Honest results**

- R5. When a search returns as many results as the server's limit, the page says there may be more results and suggests a longer name ("Showing 25 results. There may be more, so try a longer name."). Screen readers announce the hint with the results.
- R6. Until the friends list has loaded, search results show neither "Add friend" nor "Added"; they say the friends list must load first.

**Session expiry**

- R7. When any Friends request answers 401, the page says the session expired and shows the existing inline sign-in form. After signing in, the action that failed runs again.

**Polish**

- R8. The "Added …" or "Removed …" message clears when the user starts a new search.
- R9. At 320px wide, a long display name wraps inside its column, and its action button stays on the same row.
- R10. (Optional, U5.) Search ignores accents both ways: "zoe" finds "Zoë", and "zoë" finds "Zoe".

**Constraints**

- R11. Only these change: the Friends feature files, the shared musician types and their `shared/package.json` export entry, and `docs/friends-api.md`. `client/src/index.css` is not touched. The documented response shapes in `docs/friends-api.md` stay the same.

### Key Decisions

- **Fixes land as a follow-up PR after #22 merges, with Zed asked to review.** (session-settled: user-approved — chosen over pushing fixes onto Zed's branch: CLAUDE.md says not to rewrite a teammate's work without asking.) Governs R11.
- **The 25-result hint is client-side.** (session-settled: user-approved — chosen over adding a "more results" flag to the response: that would change the shape Zed documented.) Governs R5.
- **An expired session gets an inline sign-in, not a redirect.** (session-settled: user-approved — chosen over sending the user to `/signin`: a redirect drops what they typed.) Governs R7.
- **Accent-insensitive search is a separate, optional last unit.** (session-settled: user-approved — chosen over folding it into the other fixes: it is the only server behavior change.) Governs R10.

### Scope Boundaries

- Mutual friendships, friend requests, notifications, pagination and profile pages are out.
- Considered and not built:
  - **Server-side limit on how often search can run.** The existing session guard and the 25-result cap already bound a single request. The evidence that would change this is someone scripting the search to collect every display name.
  - **Clearing friend entries for deleted accounts.** The list already filters them out, and there is no account deletion yet. Revisit when account deletion exists.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **In-flight controls use `aria-disabled` and a guarded handler instead of the `disabled` attribute.** A disabled element drops focus in browsers, which is the root of R1, R2 and R4. The search input stays editable during a search. The Search, Add and Remove buttons stay focusable and ignore clicks while busy.
- KTD2. **After a remove, focus moves to a neighbor's Remove button, found through refs keyed by friend id.** When the list is empty, focus moves to the "Your friends" heading, given `tabIndex={-1}`. This mirrors the heading-focus pattern in `client/src/auth/SignUpPage.tsx`.
- KTD3. **The search limit becomes a shared constant, exported through a new `./friends` subpath.** `MUSICIAN_SEARCH_LIMIT` lives in `shared/src/friends.ts`. The shared package's root entry is types-only (it has no runtime `default` export), so the constant is not re-exported from `shared/src/index.ts`. Instead, `shared/package.json` gains a `./friends` export with `types` and `default`, mirroring the existing `./vocabulary` entry. `server/src/friends/routes.ts` and `FriendsPage.tsx` import it from `@exquisite-chorus/shared/friends`, the server in place of its local `SEARCH_LIMIT` (Key Decision: client-side hint). The response shape is unchanged.
- KTD4. **The expired-session flow reuses `ReauthForm` from `client/src/recordings/RecordingsPage.tsx`, the same way `client/src/projects/NewProjectPage.tsx` does.** The page remembers the failed action as a retry callback and runs it once sign-in succeeds. The message is Friends-specific, because `SESSION_EXPIRED` in `client/src/recordings/upload.ts` talks about saving a recording.
- KTD5. **Accent folding happens in the query, with no stored field.** The server folds the search text (Unicode NFD, combining marks stripped). It then widens each letter in the escaped pattern to a character class of that letter's common accented forms, so the existing `$regex` match ignores accents. This needs no new field on `User`, no backfill for existing accounts, and no change to the seed. Letters that NFD does not split, such as `ø`, `ł`, `æ` and `ß`, are listed explicitly in the table.
  - This replaces the earlier assumption that accent-insensitive search needed a stored, simplified copy of each name.
  - A stored field was rejected because it needs a backfill, and seeded or older accounts would silently miss matches until it ran.
- KTD6. **Ownership:** the work starts from `main` after #22 merges. The diff adds to Zed's code rather than restructuring it (Key Decision: follow-up PR).

### Sequencing

U1 first, because it changes how every control on the page is disabled, and U2 and U3 build on those controls. U4 is independent CSS and status work. U5 is server-only and comes last so it can be dropped.

---

## Implementation Units

### U1. Keep keyboard focus through search, add and remove

- **Goal:** Focus never falls back to the top of the page after a Friends action.
- **Requirements:** R1, R2, R3, R4
- **Dependencies:** PR #22 merged
- **Files:** `client/src/friends/FriendsPage.tsx`, `client/src/friends/friendsPage.css`, `client/src/friends/FriendsPage.test.tsx`
- **Approach:**
  1. Replace `disabled={searching}` on the input with an always-editable input. Guard the submit handler with the `searching` flag, and render the Search button with `aria-disabled` while searching (KTD1).
  2. Render the Add, Remove and Search buttons with `aria-disabled` while busy, and return early from their handlers (KTD1).
  3. After adding, render the result's action as a still-focusable "Added" button (`aria-disabled`, no action), so focus stays in place (R2).
  4. After removing, move focus to the neighbor's Remove button or the heading (KTD2).
  5. After a search settles, return focus to the input if it was lost.
  6. In `friendsPage.css`, give `.friends-page button[aria-disabled="true"]` a visibly inactive look (reduced opacity, `cursor: not-allowed`). The browser's built-in disabled styling no longer applies, and `client/src/index.css` stays untouched (R11).- **Patterns to follow:** heading focus with `useRef` in `client/src/auth/SignUpPage.tsx`.
- **Test scenarios:**
  - Typing "Bob" and pressing Enter leaves focus on the search input once results appear.
  - A search that fails leaves focus on the search input and shows the alert.
  - Clicking "Add Bob" leaves focus on Bob's action in the results, which now reads "Added".
  - Removing the first of two friends moves focus to the remaining friend's Remove button.
  - Removing the only friend moves focus to the "Your friends" heading.
  - Clicking "Add Bob" twice while the first request is pending sends one request.
- **Test seam:** the client fake-API tests catch focus and request counts. They miss real browser focus rendering, which the manual check covers.
- **Verification:** the new tests pass, and the manual check in the Verification Contract shows no focus loss.

### U2. Say when results are capped, and don't guess friendship

- **Goal:** Search results tell the truth about how many matched and who is already a friend.
- **Requirements:** R5, R6
- **Dependencies:** U1
- **Files:** `shared/src/friends.ts`, `shared/package.json`, `server/src/friends/routes.ts`, `client/src/friends/FriendsPage.tsx`, `client/src/friends/FriendsPage.test.tsx`, `server/test/friends.test.ts`
- **Approach:**
  1. Export `MUSICIAN_SEARCH_LIMIT` (25) from `shared/src/friends.ts`, add the `./friends` subpath to `shared/package.json`, and import the constant from that subpath in `server/src/friends/routes.ts` (KTD3).
  2. In `FriendsPage.tsx`, show the capped-results hint when `results.length` equals the limit (R5).
  3. While `loading` or `loadError` is set, render a short note in each result's action slot instead of a button (R6).
- **Test scenarios:**
  - A search returning exactly 25 musicians shows the "there may be more" hint in a status region.
  - A search returning 3 musicians shows no hint.
  - With `GET /api/friends` failing, a search result for an existing friend shows the "friends list must load" note, and no "Add friend" or "Added" control.
  - After "Try again" loads the list, the same result shows "Added".
  - Server: a search matching 30 accounts still returns 25. This guards the shared constant.
- **Verification:** client and server tests pass, and the response body for `/api/users` is unchanged.

### U3. Offer sign-in again when the session expires

- **Goal:** An expired session gets a clear message and a way to continue without leaving the page.
- **Requirements:** R7
- **Dependencies:** U1
- **Files:** `client/src/friends/FriendsPage.tsx`, `client/src/friends/FriendsPage.test.tsx`
- **Approach:**
  1. Detect `ApiError` with status 401 in the load, search, add and remove paths, as `NewProjectPage.tsx` does.
  2. Store the failed action as a retry callback. Show a Friends-specific expiry message and `ReauthForm` together in one block beside the page's alert near the top (KTD4).
  3. When the block appears, move focus to the form's email field, so keyboard and screen-reader users land on it.
  4. On sign-in success, clear the expiry state and run the retry callback. Then put focus back where the failed action started: the search input for a search, the result's action for an add, or the R3 neighbor rule for a remove.
- **Patterns to follow:** the publish error path and `ReauthForm` use in `client/src/projects/NewProjectPage.tsx`.
- **Test scenarios:**
  - When `POST /api/friends/u2` answers 401, the page shows the expiry message and the sign-in form.
  - When the sign-in form appears, focus is on its email field.
  - After signing in through the form, the add request is sent again, Bob appears in "Your friends", and focus is on Bob's action in the results.
  - A 401 on search shows the same form, and after sign-in the search runs again with the same text.
  - A non-401 failure (500) still shows its own message and no sign-in form.
- **Verification:** the new tests pass, and existing `NewProjectPage` and `RecordingsPage` tests are unaffected.

### U4. Clear the status message and hold the phone layout

- **Goal:** The status line reflects only the latest action, and rows stay on one line at phone width.
- **Requirements:** R8, R9
- **Dependencies:** U1
- **Files:** `client/src/friends/FriendsPage.tsx`, `client/src/friends/friendsPage.css`, `client/src/friends/FriendsPage.test.tsx`
- **Approach:**
  1. Clear `notice` when a new search starts (R8).
  2. In `friendsPage.css`, keep each row on one flex line. The name column may wrap its text, and the action button neither shrinks nor moves to a new line (R9).
- **Test scenarios:**
  - After adding Bob, the "Added Bob" message shows. Starting a new search clears it.
  - Layout (R9) has `Test expectation: none -- CSS only`. The manual check at 320px covers it.
- **Verification:** the test passes. At 320px, the 50-character test name wraps and its Remove button stays beside it, with no sideways scroll.

### U5. (Optional) Accent-insensitive search

- **Goal:** Musicians are found whether or not the searcher types the accents.
- **Requirements:** R10
- **Dependencies:** none (server-only)
- **Files:** `server/src/friends/routes.ts`, `server/test/friends.test.ts`, `docs/friends-api.md`
- **Approach:**
  1. Fold the trimmed query to its base letters (KTD5).
  2. Escape it as today, then replace each letter that has accented forms with a character class from a small table (KTD5).
  3. Keep the case-insensitive option, the length check and the 25-result cap.
  4. Note accent-insensitive matching in `docs/friends-api.md`.
- **Test scenarios:**
  - "zoe" finds "Zoë Ünicode".
  - "ZOË" finds "Zoe Plain" (an unaccented name).
  - "unicode" finds "Zoë Ünicode".
  - A query of `.*` still matches only the literal name `Dot.*`.
  - "ø" and "o" both find "Bjørn".
  - A 50-character query is still accepted, and 51 characters is still rejected.
- **Verification:** server tests pass, and the documented behavior matches.

---

## Verification Contract

| Check | Command or step | Covers |
|---|---|---|
| Typecheck | `npm run typecheck` | All units |
| Lint | `npm run lint` | All units |
| Tests | `npm test` (server and client) | U1–U5 |
| Build | `npm run build` | All units |
| Manual browser check | Run the app against a throwaway local database (`docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`), then repeat the PR #22 Playwright check at 1280px, 375px and 320px: focus after each action, capped hint, load-error results, expiry via signing out in a second tab, status clearing, long-name layout, and accents if U5 shipped. | R1–R10 |

---

## Definition of Done

- Every requirement R1–R9 holds, plus R10 if U5 shipped, each shown by a test or the manual check above.
- All checks in the Verification Contract pass on the PR branch.
- No file outside those listed in the units changed, and `client/src/index.css` is untouched.
- Abandoned experiments are removed from the diff.
- The PR description lists which follow-ups from the PR #22 review it closes, and asks Zed to review.
