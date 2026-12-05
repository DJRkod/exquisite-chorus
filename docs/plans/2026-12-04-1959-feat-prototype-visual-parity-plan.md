---
title: Prototype Visual and UX Parity - Plan
type: feat
date: 2026-12-04
topic: prototype-visual-parity
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Prototype Visual and UX Parity - Plan

## Goal Capsule

- **Objective:** Someone who clicked through the evaluated prototype recognizes the app as the same product, and can complete each of the prototype's three tasks for real: sign up and choose skills, start a project, and find a project that needs them and send it their mix.
- **Product authority:** this Product Contract. `prototype/index.html` is the visual and interaction reference wherever a requirement says "as in the prototype"; the requirements win any disagreement.
- **Ownership:** Nalin Tiwary (visual design lead) and Srinath Venkatesh (app logic lead) cleared this work being done here. Nalin reviews the design-system work, and Srinath reviews the Feed and Contribute work.
- **Means:** one app-wide design system ported from the prototype (KTD1–KTD5), then the missing screens built on it in parallel (KTD6–KTD10).
- **Authority order:** this Product Contract, then the Planning Contract's KTDs, then `CLAUDE.md` (branch and PR per change, respect teammates' work).
- **Execution profile:** four PRs grouped by reviewer, built in parallel and merged in order: PR1, PR2, PR3, PR4 (see Implementation Units).
- **Stop conditions:** stop and ask if matching the prototype would break an existing behavior that a requirement does not explicitly change, or if a teammate has opened overlapping work in the meantime.
- **Finishing:** each PR is opened, reviewed by the named teammate, and merged by the user. Nothing is merged without approval.
- **Open blockers:** none.

## Product Contract

### Summary

Bring the prototype's design system (its fonts, Illinois colors, light and dark themes, components, and credited Noun Project icons) to every screen of the app. Build the prototype screens the app lacks: Welcome, a skills-matched Feed as the signed-in home, Contribute with its confirmation, and My projects. The Recordings page goes away.

### Problem Frame

The class evaluated the clickable prototype on Nov 17, and design (UX, UI, responsiveness, the heuristic evaluation) is 35% of the grade. The app built since then works, but it looks and flows nothing like what was evaluated. It uses the browser's default font, `client/src/index.css` calls itself "Minimal, functional styling", and only the project page uses the Illinois colors. It has no icons, and its home page is a developer-era Recordings list. Three prototype screens have no app equivalent: Welcome, Feed and Contribute. The project page still says "Uploading a new part is coming soon" where contributing should start. A grader comparing the app to the prototype sees two different products, and the prototype's core loop (get matched, then pass the track on) cannot be done in the app.

### Key Decisions

- **Full parity, not a reskin.** The work covers the look and the missing flows together. Governs R10–R22. (session-settled: user-directed — chosen over styling the existing screens only, and over styling plus the Feed alone: the user asked for full parity, staged to run in parallel.)
- **The prototype is the visual authority.** Screens the prototype never had (Sign in, Friends, My projects) get its system applied by judgment, with no separate design. Governs R1–R5, R23.
- **The header holds Feed, Start a project, My projects and Friends.** Governs R8. (session-settled: user-directed — chosen over adding Recordings to the prototype's header, and over the prototype's two-item header: My projects absorbs what Recordings offered.)
- **Uploads are file-only, as in the prototype, and the Recordings page's other features go with it.** Governs R18, R22, R24. (session-settled: user-directed — chosen over moving the mic into the upload steps, and over keeping a studio panel with Play together in My projects: the user chose after comparing sketches of all three.)
- **The global stylesheet may change.** An earlier instruction kept `client/src/index.css` untouched to protect the design lead's file. Governs R1–R5. (session-settled: user-approved — chosen over layering new styles on top of an untouched base: the design lead cleared the work.)
- **Skills can be edited after sign-up.** Planning found that no way to change skills exists, so R14's "change your skills" would have led nowhere. Governs R14, R25. (session-settled: user-approved — chosen over dropping that link from the empty Feed: musicians whose Feed is empty can fix it themselves.)
- **Delete on your own recordings moves to My projects unchanged.** It keeps its confirmation and its "Used in a project" state for recordings a version uses. Governs R21. (session-settled: user-approved — chosen over dropping it with the Recordings page: the delete feature (#26) shipped earlier the same day.)

### Requirements

**Design system**

- R1. Text uses the prototype's three fonts: Bricolage Grotesque for headings, Instrument Sans for body text, and DM Mono for data such as "92 BPM · G major". The sharp and flat signs fall back to a system symbol font, as in the prototype.
- R2. Colors come from one shared palette matching the prototype's tokens, built on Illinois Blue (#13294B) and Illinois Orange (#FF5F05). Orange primary buttons use blue text, as in the prototype, because white on that orange fails contrast.
- R3. The app follows the operating system's light or dark preference with both of the prototype's themes, on every screen including the project page.
- R4. Buttons, chips, cards, panels, form fields, labels and the header bar look and behave the same on every screen, matching the prototype's components.
- R5. Each skill shows its prototype icon wherever skills appear: the skill picker, project needs, the Feed, and the skills a version added. The play, pause and check icons are used where the prototype uses them.
- R6. Every page offers the icon credits the prototype has: the Noun Project, the CC BY 3.0 license, and each icon linked to its source page with its creator.
- R7. No image or sound in the app is AI-generated. Any icon added beyond the prototype's 14 is human-made, from the Noun Project or a similarly licensed source, and is added to the credits.
- R8. The header holds Feed, Start a project, My projects and Friends, plus the signed-in user's name and Sign out. The current page is marked by more than color.

**Accessibility and layout**

- R9. Every screen works at phone width (down to 320px) with no sideways scrolling, works by keyboard with a visible focus ring, meets WCAG AA contrast in both themes, and never uses color as the only signal.

**Welcome (signed out)**

- R10. A signed-out visitor to the home page sees the Welcome page, as in the prototype: the headline, the instrument icons, Create an account and Sign in, and the three steps "Post a track", "Get matched" and "Pass it on".

**Feed (signed-in home)**

- R11. The signed-in home page is the Feed: open projects that need at least one of your skills, excluding your own, most recently active first.
- R12. Genre chips filter the Feed, as in the prototype.
- R13. Each Feed project shows its title, owner, tags and what it needs. Needs you play are marked "You play this", in text as well as by color and weight. This resolves issue #11.
- R14. When nothing matches, the Feed says so and offers a way forward: change your skills (R25), or start your own project.
- R15. Opening a Feed project goes to its project page.
- R25. A signed-in musician can change their skills after sign-up with the same skill picker, reachable from the empty Feed and from their name in the header. The Feed reflects the new skills straight away.

**Contribute**

- R16. From any version on a project page, a signed-in musician can start a contribution that builds on that version. This replaces the "Uploading a new part is coming soon" message.
- R17. The contribute screen asks for your whole mix with your part added, not your part alone. It also asks what you added, as skill chips preselected from the project's needs that you play, and for an optional note to the owner, as in the prototype.
- R18. The mix is an audio file chosen from disk, with the same type and size limits as other uploads. Send is unavailable until a file and at least one added skill are chosen, and a hint says what is missing.
- R19. After sending, a confirmation names the owner and the project, offers "Find another project" and "Back to the project", and the new version appears in the project's version tree as a child of the version it built on.

**My projects**

- R20. My projects lists your own projects, including closed ones, and the versions you added to other people's projects. Each entry opens its project page.
- R21. My projects lists your own recordings with Play and Delete. A recording a version uses shows "Used in a project" instead of Delete. Both behave as they do today on the Recordings page.

**Existing screens and removal**

- R22. The Recordings page is removed: the list of everyone's recordings, Play together, and recording from the microphone. Its old address leads to the Feed.
- R23. Sign in, sign up with the skill picker, Start a project, the project page and Friends take on the design system. Their behavior is unchanged except where a requirement above says otherwise.
- R24. Project docs stop describing removed features. In particular, the production smoke-test checklist in `docs/setup.md` no longer tests the everyone's-recordings list, Play together or browser recording, and no longer says the app cannot delete recordings.

### Key Flows

- F1. Get matched and pass it on (prototype task 3)
  - **Trigger:** a signed-in musician opens the app.
  - **Steps:** The Feed shows projects that need what they play (R11, R13). They open one (R15) and pick a version in its tree. They start a contribution on that version (R16). They download that version's mix (existing project-page behavior) and add their part in their own audio software. They choose their mix file, mark what they added, add a note, and send (R17, R18).
  - **Outcome:** the confirmation appears and their version shows in the tree under the version they built on (R19). It also appears in My projects (R20).
- F2. First visit
  - **Trigger:** a signed-out visitor opens the home page.
  - **Steps:** Welcome (R10), then Create an account, then sign up and choose skills, then the Feed (R11).
  - **Outcome:** they land on a Feed already matched to their skills.

```mermaid
flowchart TB
  W[Welcome<br/>signed out] -->|Create an account| S[Sign up + skills]
  W -->|Sign in| I[Sign in]
  S --> F[Feed<br/>signed-in home]
  I --> F
  F -->|open project| P[Project page<br/>version tree]
  P -->|add your part on a version| C[Contribute]
  C -->|send| D[Sent confirmation]
  D -->|Find another project| F
  D -->|Back to the project| P
  H[Header: Feed · Start a project · My projects · Friends] -.-> F
  H -.-> N[Start a project]
  H -.-> M[My projects<br/>your projects · versions you added · your recordings]
  H -.-> R[Friends]
```

### Acceptance Examples

- AE1. **Covers R10, R11.** A signed-out visitor opening `/` sees Welcome. The same visitor signed in sees the Feed.
- AE2. **Covers R10.** A signed-out visitor following a link to a specific project page is sent to sign in and returned to that page afterwards, as today. Welcome is only for the home page.
- AE3. **Covers R14.** A user whose skills match no open project sees an empty-Feed message with links to change skills and to start a project, not a blank list.
- AE4. **Covers R18.** With a file chosen but no added skill selected, Send stays unavailable and the hint says "Pick what you added." With skills selected but no file, the hint asks for the mix file.
- AE5. **Covers R16, R19.** A musician who opens v3 of a project and sends a mix sees a confirmation. The project's tree then shows their new version as a child of v3, not of the newest version.
- AE6. **Covers R21.** A recording that is the audio of a version shows "Used in a project" in My projects and offers no Delete.
- AE7. **Covers R3.** With the operating system in dark mode, every screen, including the project page and its version tree, renders in the prototype's dark theme.

### Success Criteria

- A reviewer comparing screenshots of the app and the prototype at desktop and phone widths sees the same fonts, colors, components and icons on the shared screens: Welcome, Sign up with skills, Feed, Start a project, Project page, and Contribute.
- All three prototype tasks complete end to end on the hosted app with real accounts and audio.
- The heuristic-evaluation criteria for consistency and minimalist design (heuristics 4 and 8 in `docs/heuristic-evaluation.md`) hold across every screen, including those the prototype never had.

### Scope Boundaries

- Not in this work: the share link (#13), user-created tags (#14), the "Exquisite" badge (#16), the per-track mixer (#20), a profile page, notifications, and owner decisions on contributions beyond the existing approve and unapprove.
- The prototype's "Prototype tasks" helper panel is evaluation scaffolding, not part of the app.
- The `/demo/project` route keeps working, and its styling follows the design system like the real project page.

### Dependencies / Assumptions

- The design system (R1–R9) comes first, because every screen depends on it. Welcome, Feed, Contribute, My projects and the existing-screen restyle can then be built in parallel.
- The existing API already provides the Feed (matched projects), your own projects, contribution submission with a base version, and recording delete.
- Three small server additions are needed: listing the versions you added to other people's projects (R20), listing only your own recordings (R21), and saving edited skills (R25). Nothing else on the server changes.
- Assumption: there is no fixed deadline beyond "crunch time".

Product Contract preservation: changed: R14 (now cites R25), added R25 and its Key Decision. The user approved adding skill editing during planning. Everything else is unchanged.

### Sources / Research

- `prototype/index.html`: tokens and fonts (lines 9-11, 14-48), components (lines 119-158), header and nav (lines 217-224), screens (welcome 369, feed 424, project 438, contribute 462, sent 480), and the credits footer (line 241).
- `prototype/icons/credits.json`: the 14 credited icons. `prototype/README.md` lines 43-47: color, font and icon rationale.
- `client/src/App.tsx`, `client/src/components/Layout.tsx`, `client/src/auth/RequireAuth.tsx`: current routes, header and the signed-out redirect.
- `client/src/projects/projectPage.css`: the only Illinois tokens in the app today, with a forced light theme. `client/src/projects/ProjectPage.tsx:224`: the "coming soon" message.
- `docs/api.md`, "Browse and filter projects": the `matched` and `mine` filters. `server/src/projects/routes.ts`: contribution submission with a base version.
- `team-roles.md`: role ownership (Nalin Tiwary, visual design lead; Srinath Venkatesh, app logic lead).
- Comparison sketch of the three Recordings options (machine-local, best effort; a missing sketch is not a blocker, and the requirements govern): `C:\Users\User\AppData\Local\Temp\compound-engineering-197609\ce-brainstorm-visual\visual-parity\screens\001-recordings-fold.html`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Self-host the three fonts from npm packages instead of the prototype's Google Fonts link.** Visitors' browsers never contact Google, tests and local runs work offline, and the site's existing Content Security Policy already allows `font-src 'self'`. Use the variable-weight package where one exists. Governs R1.
- KTD2. **One global token set in `client/src/index.css`, copied from the prototype's `:root` names and values.** It has a light set, plus a dark set under `prefers-color-scheme: dark`. Page stylesheets use only these tokens. The project page drops its local tokens; `--rail` and `--approved-bg` become global tokens with dark values. There is no manual theme switch, because R3 follows the operating system. Governs R2, R3.
- KTD3. **Shared component classes live in `index.css`:** `.btn`, `.btn.primary`, `.btn.link`, `.chip`, `.card`, `.panel`, `.label`, `.data`, `.hint`, `.form-error` and `.visually-hidden`. They replace Start a project's `button.secondary` and the project page's local `.btn` rules. Recordings-only rules leave with that page (KTD10). Governs R4.
- KTD4. **Icons are the prototype's PNGs, drawn through a CSS mask in `currentColor`, as in the prototype.** The 14 files and `credits.json` are copied into `client/src/assets/icons/`, and the PNGs are imported through Vite. One `Icon` component takes a name, and a `SkillIcon` maps a skill to it by lowercasing (the 11 skill names match the icon names one-to-one, per `shared/src/vocabulary.ts`). Icons are always `aria-hidden` beside visible text. Governs R5, R7.
- KTD5. **A `CreditsFooter` component renders `credits.json`** as the prototype's footer: a "Icon credits" disclosure with the Noun Project and CC BY 3.0 links, and each icon linked with its creator. `Layout` renders it, and so does each signed-out page (Welcome, Sign in, Sign up, the demo project). Governs R6.
- KTD6. **The index route branches on auth status.** Signed out, it renders Welcome outside `Layout`. Signed in, it renders the Feed inside `Layout`. Every other protected route keeps `RequireAuth`'s redirect to sign-in with a return path (AE2). Signing out from the home page lands on Welcome. New routes: `/my` (My projects), `/skills` (edit skills) and `/projects/:id/contribute?base=<n>`. The sent confirmation is a state of the Contribute page, not a route. Its "Back to the project" opens `/projects/:id?v=<new version>` so the new node is open in the tree. Governs R8–R11, R16, R19, R20, R25.
- KTD7. **Contribute reuses Start a project's upload pipeline:** `checkAudioFile`, `measureDuration`, then `saveTake` with resume-on-retry and the 401 re-sign-in. A new `createContribution` client call takes `{recordingId, baseVersion, skillsAdded, note}`. The note's client limit mirrors the server's 500 characters. The "at least one added skill" rule is enforced only in the client. Governs R16–R19.
- KTD8. **Server additions follow the existing `flag()` and list patterns:**
  - `GET /api/contributions?mine=true` returns the caller's versions on other people's projects. It excludes version 1 and the caller's own projects, includes only published versions, and lists newest first, as a new `MyContributionDto` (a `ContributionDto` plus the project's title and owner name). A `{contributor: 1, createdAt: -1}` index backs it.
  - `GET /api/recordings?mine=true` filters to the caller's ready recordings, using the existing owner index.
  - `PATCH /api/auth/me` with `{skills}` validates the skills against the vocabulary, the same way sign-up does, and returns the updated `PublicUser`.
  - Each addition is documented in `docs/api.md`.

  Governs R20, R21, R25.
- KTD9. **`ReauthForm` moves to `client/src/auth/ReauthForm.tsx` with a caller-supplied button label.** The move happens before the Recordings page is deleted, because Friends and Start a project import it from that page today. Governs R23.
- KTD10. **Remove the Recordings page and its now-dead code:**
  - Removed: `RecordingsPage`, its CSS rules and tests, the microphone code in `recorder.ts` (`startRecording`, `RecorderError`), and Play together in `playback.ts` (`loadGroup`, `startGroup`) with their tests.
  - Kept: `upload.ts`, `playTrack` and `isUnlockClip` in `playback.ts`, and `Take` and `toDurationMs` in `recorder.ts`, which other code imports.
  - My projects' playback uses one shared `<audio>` element with the unlock-clip `ended` guard (`docs/solutions/ui-bugs/playtrack-unlock-clip-ended-resets-player.md`). Its delete flow is ported from the Recordings page unchanged.

  Governs R21, R22.
- KTD11. **The demo project page hides "Add your part",** because the demo source has no way to send a contribution. Governs R16.

### High-Level Technical Design

How the shared design system feeds every screen, and where each PR lands:

```mermaid
flowchart TB
  T[index.css tokens + components<br/>KTD2, KTD3] --> A[Existing screens<br/>Sign in, Sign up, Start a project,<br/>Project page, Friends, demo]
  F[Self-hosted fonts<br/>KTD1] --> T
  I[Icon + SkillIcon + CreditsFooter<br/>KTD4, KTD5] --> A
  T --> W[Welcome]
  T --> FD[Feed]
  T --> SK[Edit skills]
  T --> C[Contribute + sent]
  T --> M[My projects]
  S1[PATCH /api/auth/me] --> SK
  S2[GET /api/contributions?mine=true] --> M
  S3[GET /api/recordings?mine=true] --> M
  subgraph PR1 [PR1 · Nalin]
    F
    T
    I
    A
  end
  subgraph PR2 [PR2 · Srinath]
    W
    FD
    SK
    S1
  end
  subgraph PR3 [PR3 · Srinath]
    C
  end
  subgraph PR4 [PR4]
    M
    S2
    S3
  end
```

### Sequencing

All four PRs can be built at the same time. PR2–PR4 branch from PR1's branch, so they build on the design system before it merges. They merge in the order PR1, PR2, PR3, PR4. PR2–PR4 all edit `client/src/App.tsx`, `client/src/components/Layout.tsx` and `client/src/api/client.ts`, so merging in order does not by itself avoid conflicts. After each earlier PR merges, merge the updated main into the next PR's branch, with no rebase or force-push, per `CLAUDE.md`. Resolve those files and the auth, App and Start a project test edits there, and rerun every Verification Contract gate before review. Review changes to PR1 reach the later branches the same way. U10 (removing Recordings and redirecting `/recordings`) and U9's final header are finished only after PR2 has merged into PR4's branch, because they depend on PR2's Feed route and its rewritten auth tests. Between PR2 and PR4, the Recordings page lives at `/recordings` under a "Recordings" header link, so Delete stays reachable until My projects replaces it.

### Open Questions

- Merge gate, not a build blocker: PR4's reviewer is not named yet. Srinath fits My projects, and Zed or Zachary fit the server listings.

### Assumptions

- The team has not changed `client/` styling since `origin/main` at `0b9e49c`. Recheck open PRs before each group starts, per `CLAUDE.md`.

---

## Implementation Units

### PR1: Design system and existing screens

Waits on: nothing.

### U1. Tokens, fonts and shared components

- **Goal:** the prototype's look as one global layer every screen inherits.
- **Requirements:** R1–R4, R9; KTD1–KTD3.
- **Dependencies:** none.
- **Files:** `client/package.json` (the font packages), `client/src/main.tsx` (font imports), `client/src/index.css`, `client/index.html` (theme color and title if needed).
- **Approach:**
  1. Add the font packages and import the needed weights once in `main.tsx`.
  2. Replace `index.css`'s base with the prototype's tokens, both themes, the type scale, and the shared component classes. Keep the global form styles, restyled.
  3. Restyle the header bar (`.app-header`, `.app-nav`) to the prototype's blue bar. The current-page marker uses an underline as well as weight.
- **Patterns to follow:** `prototype/index.html` lines 14–160 for tokens and components, and lines 217–224 for the bar.
- **Test scenarios:**
  - `App.test.tsx` still renders the app shell, with the header landmark and the "Main" nav.
  - Test expectation for the styles themselves: none, because jsdom does not compute CSS. Screenshots in the Verification Contract cover them.
- **Verification:** at 1280px and 375px, in light and dark mode, the header, buttons and type match the prototype, and no text loses contrast.

### U2. Icons and credits

- **Goal:** every skill appears with its icon, and every page credits the icons.
- **Requirements:** R5–R7; KTD4, KTD5.
- **Dependencies:** U1.
- **Files:** `client/src/assets/icons/` (14 PNGs and `credits.json` copied from `prototype/icons/`), `client/src/components/Icon.tsx`, `client/src/components/CreditsFooter.tsx`, `client/src/components/Layout.tsx`, `client/src/components/SkillPicker.tsx`, `client/src/projects/VersionCard.tsx`, `client/src/projects/ProjectPage.tsx`, `client/src/projects/projectRoutes.tsx` (demo footer), `client/src/auth/SignInPage.tsx`, `client/src/auth/SignUpPage.tsx`, plus new tests `client/src/components/Icon.test.tsx` and `client/src/components/CreditsFooter.test.tsx`.
- **Approach:**
  1. `Icon` renders a masked span with `aria-hidden`.
  2. `SkillIcon` maps a vocabulary skill to its icon, and an unknown skill renders nothing.
  3. Add icons to the skill picker, the project needs, the skills a version added, and Play/Pause on the version card.
  4. The footer renders from `credits.json`.
- **Test scenarios:**
  - Every skill in the vocabulary maps to an icon file. A new skill added without an icon fails this test.
  - The credits footer lists all 14 icons, each linked to its Noun Project page with "by <creator>", plus the license link.
  - The skill picker's checkboxes keep their accessible names unchanged, and the icons are hidden from assistive technology.
- **Verification:** the credits appear on signed-in pages, the sign-in, sign-up and demo pages, and later on Welcome.

### U3. Restyle existing screens and move ReauthForm

- **Goal:** every existing screen uses the design system, including the project page in dark mode.
- **Requirements:** R3, R4, R9, R23, AE7; KTD2, KTD3, KTD9.
- **Dependencies:** U1, U2.
- **Files:** `client/src/projects/projectPage.css`, `client/src/projects/newProjectPage.css`, `client/src/projects/NewProjectPage.tsx`, `client/src/friends/friendsPage.css`, `client/src/components/skillPicker.css`, `client/src/auth/ReauthForm.tsx` (moved from `RecordingsPage.tsx`), `client/src/friends/FriendsPage.tsx`, `client/src/recordings/RecordingsPage.tsx` (imports only, still live until PR4), and the existing tests of those pages.
- **Approach:**
  1. Remove the project page's local tokens and forced light scheme. Map its classes to the shared ones.
  2. Replace `button.secondary` with `.btn`.
  3. Move `ReauthForm` and update its three importers. Each caller supplies the button label.
  4. Restyle the Recordings page lightly, since PR4 deletes it.
- **Test scenarios:**
  - Existing Friends, Start a project, project page and sign-in tests pass unchanged apart from import paths.
  - `ReauthForm` shows the label its caller supplies.
- **Verification:** no screen scrolls sideways at 320px, and the project page and version tree render in the dark theme.

### PR2: Welcome, Feed and skill editing

Waits on: PR1 (merge order only; PR2 is built on PR1's branch). Reviewed by Srinath. It is a separate PR because a different reviewer approves it.

### U4. Welcome and the home route

- **Goal:** signed-out visitors land on Welcome, and signed-in users land on the Feed.
- **Requirements:** R10, R11, AE1, AE2; KTD6.
- **Dependencies:** U1–U3.
- **Files:** `client/src/App.tsx`, `client/src/welcome/WelcomePage.tsx`, `client/src/welcome/welcomePage.css`, `client/src/components/Layout.tsx` (nav: Feed, Start a project, Recordings at `/recordings`, Friends), `client/src/auth/auth.test.tsx`, `client/src/App.test.tsx`, `client/src/projects/NewProjectPage.test.tsx` (nav assertion), and a new `client/src/welcome/WelcomePage.test.tsx`.
- **Approach:**
  1. The index route renders Welcome when signed out and Feed inside `Layout` when signed in.
  2. The Recordings page moves to `/recordings`.
  3. Rewrite the auth tests that expect the "Recordings" heading or a `/signin` landing after sign-out.
- **Test scenarios:**
  - Covers AE1. Signed out, `/` shows the Welcome heading and both buttons. Signed in, `/` shows the Feed.
  - Covers AE2. Signed out, `/projects/abc` redirects to sign in, and signing in returns to `/projects/abc`.
  - Signing out from `/` shows Welcome.
  - `/recordings` shows the Recordings page while it exists.
- **Verification:** Welcome matches the prototype at 1280px and 375px, and the instrument icons show.

### U5. Feed

- **Goal:** the skills-matched Feed as the signed-in home.
- **Requirements:** R11–R15, AE3; KTD6.
- **Dependencies:** U4.
- **Files:** `client/src/api/client.ts` (`listProjects`), `client/src/feed/FeedPage.tsx`, `client/src/feed/feedPage.css`, `client/src/feed/FeedPage.test.tsx`.
- **Approach:**
  1. Fetch `?matched=true`, adding `&genre=` when a chip is selected (URL-encoded, since `R&B` contains `&`).
  2. Cards show the title, owner, tags in `.data`, and needs as chips. Needs the user plays get the match style plus the text "You play this".
  3. With no genre selected, the empty state links to `/skills` and `/projects/new`. With a genre selected, a separate empty state says no open projects in that genre need your skills and offers "Show all genres", which clears the filter.
  4. Loading, error with Retry, and 401 re-sign-in follow the project page's patterns.
- **Test scenarios:**
  - The Feed lists matched projects in server order, and each card links to its project page.
  - Selecting a genre chip refetches with the encoded genre, and selecting it again clears the filter.
  - A need the user plays reads "You play this", and the others don't.
  - Covers AE3. An empty unfiltered result shows the message with both links.
  - An empty result with a genre selected shows the genre message, and "Show all genres" refetches without the filter.
  - A server error shows a retryable message.
- **Verification:** heuristic issue #11's request ("add borders, more noticeable color differential, or more") is met, and the match marking is not color alone.

### U6. Edit skills

- **Goal:** musicians can change their skills after sign-up.
- **Requirements:** R25, R14; KTD8.
- **Dependencies:** U4.
- **Files:** `server/src/auth/routes.ts` (`PATCH /api/auth/me`), `server/test/auth.test.ts`, `client/src/api/client.ts` (`updateSkills`), `client/src/auth/AuthProvider.tsx` and `useAuth.ts` (update the user in context), `client/src/skills/SkillsPage.tsx`, `client/src/App.tsx` (`/skills`), `client/src/components/Layout.tsx` (name links to `/skills`), `client/src/skills/SkillsPage.test.tsx`, `docs/api.md`.
- **Approach:**
  1. Reuse `SkillPicker` with the sign-up rule of at least one skill.
  2. Saving updates the auth context, so the Feed refetches with the new skills on its next mount. The save confirmation renders in a `role="status"` region, and focus stays on the Save button.
- **Test scenarios:**
  - Server: an authenticated `PATCH` with valid skills returns the updated user and persists it.
  - Server: unknown skills, an empty list or a non-array give 400, and a signed-out request gives 401.
  - Client: the page preselects the current skills, and Save is unavailable with none selected.
  - Client: saving announces the confirmation in the status region, the header still shows the user, and returning to the Feed fetches matches for the new skills.
- **Verification:** a user with no matches can fix their Feed from the empty state without signing out.

### PR3: Contribute

Waits on: PR2 (merge order only; built on PR1's branch). Reviewed by Srinath. It is a separate PR to keep each review a size one person can do well in one sitting.

### U7. Contribute and the sent confirmation

- **Goal:** a musician sends a mix built on a chosen version, and it appears in the tree.
- **Requirements:** R16–R19, AE4, AE5; KTD6, KTD7, KTD11.
- **Dependencies:** U1–U3.
- **Files:** `client/src/api/client.ts` (`createContribution`), `client/src/projects/ContributePage.tsx`, `client/src/projects/contributePage.css`, `client/src/App.tsx` (route), `client/src/projects/ProjectPage.tsx` (`addPart` navigates), `client/src/projects/VersionCard.tsx` (hide the button when the source cannot contribute), `client/src/projects/types.ts` (an optional `canContribute` on the source), `client/src/projects/projectRoutes.tsx`, `client/src/projects/ContributePage.test.tsx`, `client/src/projects/ProjectPage.test.tsx`.
- **Approach:**
  1. Load the project and confirm the `base` version exists. Otherwise show the not-found state.
  2. Preselect the project's needs that the user plays. The file pick, upload phases and resume follow `NewProjectPage`.
  3. On a 201 response, show the sent state with the new version number, and move focus to its heading (made focusable with `tabindex="-1"`). The heading is what screen readers announce.
  4. Errors follow the server's: 409 for a closed project, 404 for a missing base version, 409 for a race ("Project changed; refresh before contributing") with Retry, and 401 with re-sign-in.
- **Execution note:** start from `NewProjectPage.handlePublish` and its tests. Factor out a shared upload helper only if both pages end up identical.
- **Test scenarios:**
  - Covers AE4. Send is unavailable until a file and at least one skill are chosen, and the hint names what is missing.
  - A non-audio or over-20 MB file is refused before upload, with the existing messages.
  - The happy path uploads to S3 (fake XHR), confirms, then posts the contribution with `baseVersion`, `skillsAdded`, the trimmed note and the `recordingId`. The sent state names the owner and project, and focus is on its heading.
  - Covers AE5. Sending from v3 posts `baseVersion: 3`, and "Back to the project" opens `?v=<new version>`.
  - A failed contribute after a successful upload retries without re-uploading.
  - A 401 shows re-sign-in, and the retry completes the send.
  - On the project page, "Add your part on top of v3" navigates to the contribute URL. On the demo project, the button is absent.
- **Verification:** in a local run against `mongodb-memory-server`, with S3 stubbed per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`, a contribution appears in the version tree under its base.

### PR4: My projects and Recordings removal

Waits on: PR3 (merge order only; built on PR1's branch). It is a separate PR to keep each review a size one person can do well in one sitting.

### U8. Server listings

- **Goal:** the server can list your versions on other people's projects, and only your own recordings.
- **Requirements:** R20, R21; KTD8.
- **Dependencies:** none (server only).
- **Files:** `server/src/projects/routes.ts` or a new `server/src/projects/contributions.ts` route module, `server/src/models/contribution.model.ts` (index), `shared/src/projects.ts` (`MyContributionDto`), `server/src/recordings/routes.ts` (`mine` flag), `server/test/projects.test.ts`, `server/test/recordings.test.ts`, `docs/api.md`.
- **Test scenarios:**
  - `GET /api/contributions?mine=true` returns the caller's versions 2+ on other users' projects, newest first, with project title and owner name.
  - It excludes the caller's own projects, other users' versions, and unpublished versions.
  - Without `mine=true` it gives 400. Signed out it gives 401.
  - `GET /api/recordings?mine=true` returns only the caller's ready recordings with `inProject`. Without the flag the response is unchanged. `mine=maybe` gives 400.
- **Verification:** `docs/api.md` documents both additions, and existing project and recording tests still pass.

### U9. My projects

- **Goal:** one page for your projects, the versions you added, and your recordings.
- **Requirements:** R8, R20, R21, AE6; KTD6, KTD10.
- **Dependencies:** U8, U1–U3.
- **Files:** `client/src/api/client.ts` (`listMyContributions`, a `mine` option on `listRecordings`), `client/src/my/MyProjectsPage.tsx`, `client/src/my/myProjectsPage.css`, `client/src/App.tsx` (`/my`), `client/src/components/Layout.tsx` (nav: Feed, Start a project, My projects, Friends), `client/src/my/MyProjectsPage.test.tsx`.
- **Approach:**
  1. Three sections, each with its own loading and error state: your projects (`?mine=true`), versions you added, and your recordings. A project row shows its title, its tags in `.data`, and a text "Open" or "Closed" badge. A version row reads "v<n> on <project title> by <owner>", with the skills it added as icon chips.
  2. Port the recording rows' Play and Delete from `RecordingsPage`. That includes the confirm dialog, the 409 that switches a row to "Used in a project", treating a 404 as already gone, focus after delete, and the unlock-clip `ended` guard.
- **Test scenarios:**
  - Each section lists its items and links to the right project page. Versions open with `?v=<n>`.
  - A closed project shows the text "Closed". A version row names its version, project and owner.
  - Empty sections say so.
  - Port the existing delete scenarios from `RecordingsPage.test.tsx` unchanged in intent: confirm, cancel, 404, 409, server error with retry, and focus after delete.
  - Covers AE6. An attached recording shows "Used in a project" and no Delete.
  - Playback ignores the silent unlock clip's `ended` while the playback URL is pending, then shows Stop.
- **Verification:** the header shows exactly Feed, Start a project, My projects and Friends.

### U10. Remove the Recordings page and update docs

- **Goal:** the removed features are gone from code and docs.
- **Requirements:** R22, R24; KTD10.
- **Dependencies:** U9.
- **Files:** delete `client/src/recordings/RecordingsPage.tsx` and `RecordingsPage.test.tsx`. Remove the dead code and its tests from `client/src/recordings/recorder.ts`, `recorder.test.ts`, `playback.ts` and `playback.test.ts`. Remove the Recordings-only rules in `client/src/index.css`. Update `client/src/App.tsx` (`/recordings` redirects to `/`), `docs/setup.md` §8 and `README.md` (feature list).
- **Test scenarios:**
  - `/recordings` lands on the Feed when signed in.
  - Typecheck and lint find no remaining imports of the removed code.
- **Verification:** `docs/setup.md` §8 no longer mentions Play together, browser recording or "cannot delete recordings", and it points cleanup at My projects.

---

## Verification Contract

| Gate | Command (repo root) | Applies to |
|---|---|---|
| Typecheck | `npm run typecheck` | every PR |
| Lint | `npm run lint` | every PR |
| Tests | `npm test` | every PR |
| Build | `npm run build` | every PR |
| Visual check | Playwright screenshots against a local stack (`mongodb-memory-server`, S3 stubbed or the dev bucket) at 1280px, 375px and 320px, in light and dark mode, compared with `prototype/index.html` at the same widths | every PR, on the screens it touches |
| Contrast | Spot-check text and controls against WCAG AA in both themes (the prototype's tokens already pass; check new combinations) | PR1, plus any new token use |

## Definition of Done

- R1–R25 hold, and every test scenario above exists and passes.
- All gates in the Verification Contract pass on each PR.
- Each PR is reviewed by its named teammate (Nalin for PR1, Srinath for PR2 and PR3) before the user merges it.
- No abandoned-attempt code, debug logging or stray assets remain. Removed features leave no dead imports.
- No AI-generated image or sound is added. Every icon in the app appears in the credits.
