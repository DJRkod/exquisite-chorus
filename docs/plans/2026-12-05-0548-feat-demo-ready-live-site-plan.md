---
title: Demo-Ready Live Site and Mixer - Plan
type: feat
date: 2026-12-05
topic: demo-ready-live-site
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Demo-Ready Live Site and Mixer - Plan

## Goal Capsule

- **Objective:** By the Dec 8 submission, a grader who opens the live site cold can sign in with the published demo account, find the Dm87 project in their feed, hear it build from one musician's original to another's added bass, and preview parts together in a simple mixer.
- **Product authority:** This Product Contract. It finishes the demo content of `docs/plans/2026-12-02-1541-feat-hosted-app-launch-plan.md` (R5 to R9 there) and adds issue #20's mixer. Review bugs, other feature issues and housekeeping are not active scope.
- **Means:** demo audio and Dm87 go in through the live site's public API as demo users (KTD1). The seed replaces only the content it defines (KTD2). One shared mixer is built from the removed Play-together code (KTD4).
- **Execution profile:** one PR off `origin/main`, built in a git worktree. The main checkout stays on `feat/project-version-tree` with raburt3's uncommitted files. Production steps run after the PR merges and deploys (Operational Notes).
- **Stop conditions:** stop and ask if either Dm87 mix exceeds the 20 MB upload limit. Stop and ask before anything writes to production. Stop if any step would need a production credential in the agent session (R4).
- **Who finishes:** the agent builds, tests, reviews and opens the PR. raburt3 merges, runs the production seed, and does the AWS budget check. The agent runs the demo-audio script against the live site only after raburt3 says to.
- **Open blockers:** none. Merge waits on raburt3's review.

---

## Product Contract

### Summary

Seed production with the demo users, projects and Dm87 audio, and publish the live URL and demo sign-in in the README. Dm87 becomes a two-version demo project: an original by one demo user and a bass contribution by another. A rudimentary mixer, built once and shown on both the project page and the contribute page, plays a version together with your own recordings at adjustable volume.

### Problem Frame

The site has been live since Dec 4, but production was never seeded. The README's demo sign-in (`riley@example.com`) is rejected there, so a grader who follows it can't get in. Even signed in, they would find no audio, and nothing would show the idea the app exists for: one song growing as different musicians add parts. The README still says hosting is "not deployed yet".

"Play together" left with the Recordings page (commit `5e3e474`), along with recording from the microphone. Nothing on main plays two recordings at once, so a contributor can't hear their part against the version they're building on before uploading it.

### Key Decisions

- **Demo accounts share the public seed password** (session-settled: user-approved — chosen over private demo credentials: graders need to sign in without asking). Governs R1, R2.
- **The Dm87 stems are human-made and cleared for public use** (session-settled: user-directed — confirmed by the user against the project's no-AI-media rule). Governs R5, R6.
- **Versions stay full mixes; the mixer only previews** (session-settled: user-directed — chosen over versions that hold individual parts layered by lineage: no change to the version model three days before the deadline). Governs R6, R9, R11.
- **The original holds drums and 303 from one user; the bass comes from another** (session-settled: user-directed — chosen over the launch plan's three single-stem owners: demonstrates the additive concept of one musician building on another's track). Governs R5, R6.
- **Mixdowns are plain sums of the stems at their original levels.** The user said the stems were made to play together without mixing, so no balancing by ear is needed. Nothing is generated; every sound is the user's recording. Governs R6.
- **The mixer lives on both the project page and the contribute page** (session-settled: user-directed — chosen over the contribute page alone and the project page alone). Governs R9, R13.
- **One mixer, reused.** Each page points at the same component and the existing playback helpers; neither page carries its own copy. The removed Play-together code in git history is the starting point, not a rewrite. Governs R13.

### Requirements

**Live site access**

- R1. Production holds the seed's demo users and projects, and a visitor can sign in as `riley@example.com` with the public seed password.
- R2. The README publishes the live URL and the demo sign-in, and no longer says the app is undeployed.
- R3. The launch plan's unfinished checks are done and recorded where the team can see them: the $5 budget alert, the wake-up banner, and a Firefox and Safari pass.
- R4. Production credentials never enter an agent session or the LLM log. raburt3 runs any step that needs the production database connection string.

**Dm87 demo project**

- R5. The three Dm87 stems are on production as recordings. Drums and 303 belong to Sam Adeyemi (`sam@example.com`), and Bass belongs to Kai Mendes (`kai@example.com`). Each stem plays on its own.
- R6. Dm87 is a project owned by Sam Adeyemi, tagged D minor and 87 BPM. Version 1 is Sam's mix of drums and 303. Version 2 is Kai's contribution built on v1, a mix of drums, 303 and bass.
- R7. After v2, Dm87 lists Guitar, Keys, Vocals and Lyrics as still needed, so it appears in Riley's feed.
- R8. Re-running the seed leaves Dm87, its versions and its recordings intact, and still never touches non-demo users' data.

**Mixer**

- R9. The mixer plays a project version together with other tracks, starting in sync: the viewer's own recordings on the project page, or a part picked just for the preview on the contribute page.
- R10. Each track in the mixer has a volume control and a mute button, labelled with the track's name. Changes apply live while playback runs.
- R11. The mixer is preview only. It saves nothing and creates no file; contributors still upload their own mixed file.
- R12. The mixer works at phone width and from the keyboard.
- R13. The project page and the contribute page both show the mixer, built once and reused, never duplicated.
- R14. Graders can get a human-made demo part file to try in the contribute page's mixer as Riley, against Dm87, without bringing their own audio or uploading anything. The team supplies the file.

### Acceptance Examples

- AE1. **Covers R1, R7.** Given production is seeded, when a grader signs in as Riley (Bass, Vocals), then Dm87 appears in Riley's feed.
- AE2. **Covers R6.** Given a grader opens Dm87, when they play v1 and then v2, then v1 has drums and 303 only, and v2 adds the bass, credited to Kai.
- AE3. **Covers R9, R10.** Given Kai is signed in on the contribute page for Dm87 v1, when Kai plays v1 with his bass stem in the mixer and lowers the bass, then the bass gets quieter at once without playback restarting.
- AE4. **Covers R9.** Given a viewer has no recordings of their own, when they open the mixer on the project page, then it says they have no recordings to add and does not fail. A version still plays on its own.
- AE5. **Covers R14, R9.** Given a grader signed in as Riley opens Contribute on Dm87 v2 and picks the team's demo part file in the mixer's "Try a part" picker, when they press Play in the mixer, then v2 and that part play together and each track's volume can be adjusted, before anything is uploaded.
- AE6. **Covers R8.** Given Dm87 exists on production, when the seed runs again, then Dm87 and its two versions are unchanged.

### Scope Boundaries

- The video and the design write-up. They are the team's work, not an agent's.
- Review bugs from Dec 5, including `GET /api/recordings` listing everyone's recordings. That privacy fix deserves its own small change soon.
- Open issues #11, #14 and #16.
- Versions that hold separate parts, and layering a version's lineage.
- EQ, effects, panning, waveforms, solo, recording through the mixer, and exporting a mix (issue #20's own out-of-scope list, plus solo).
- Bringing back microphone recording, or seeding Riley with recordings. Graders try the team's demo part file in the contribute page's mixer instead (R14).
- Stems 3 and 4 of Dm87, which are not in `Dm87.zip`.

### Dependencies / Assumptions

- `Dm87.zip` (untracked, repo root of raburt3's checkout) holds `Dm87 1 Drums.flac`, `Dm87 2 303.flac` and `Dm87 5 Bass.flac`.
- The free Render instance sleeps. Someone opens the URL a minute before grading, as the launch plan says.

### Sources / Research

- `docs/plans/2026-12-02-1541-feat-hosted-app-launch-plan.md`: the original demo-content requirements (R5 to R9), stem owners (KTD4) and operational notes.
- GitHub issue #20: the mixer brief, by raburt3, unassigned.
- Commit `5e3e474`: removed the Recordings page with Play together and microphone recording. The Play-together code and tests are in its parent.
- `client/src/recordings/playback.ts`: the shared single-track playback helpers that stayed.
- `server/src/models/seed.ts`: demo users and their skills (Riley: Bass, Vocals) and the project replacement on re-run.
- `CONCEPTS.md`: Version, Recording (a recording is the audio of at most one version).
- `docs/solutions/ui-bugs/playtrack-unlock-clip-ended-resets-player.md`: Safari's unlock clip and the `isUnlockClip` guard, which every track the mixer plays has to respect.
- `docs/solutions/developer-experience/agent-cloud-setup-without-leaking-secrets-to-llm-log.md`: why production secrets stay human-side.
- `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`: reviewing in the running app without S3, with test audio kept in the gitignored `.playwright-mcp/`.

**Product Contract preservation:** changed: R9, R14 and AE5 — on the contribute page the mixer's second track is a part picked in its own preview picker, never uploaded and separate from "Your mix" (KTD5), as raburt3 decided in review. Otherwise restructured, no scope change. The Deferred-to-Planning questions are resolved in place by KTD1 (how audio reaches production), KTD2 (R8), KTD3 (track names), KTD5 and KTD6 (mixer sources and overlap) and KTD7 (where graders find the demo part file).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Dm87 and all demo audio go in through the live site's public API as demo users, not through the database seed.** A script signs in as Sam and as Kai with the public demo password, uploads through the existing presign, upload and confirm flow, creates Dm87 with v1, and posts v2 with `baseVersion: 1` and `needs`. No production secret is involved (R4). It runs the same code path real users do, and it can run again, deciding each step from Dm87's current state: Sam's step runs only when Sam has no Dm87, Kai's step only while Dm87 is at v1, and nothing runs once v2 exists. Governs R5, R6, R7. (session-settled: user-approved — chosen over a seed or S3 script run with production credentials: keeps secrets away from the agent and uses the real upload path.)
- KTD2. **The seed replaces only the projects it defines**, matched by owner and title, and only the contributions on those projects. Today it deletes every project a demo user owns and every contribution they made (`server/src/models/seed.ts:212-226`). After this change, anything made through the app survives a re-seed, Dm87 included. Governs R8. (session-settled: user-approved — chosen over making Dm87 seed data: seed data has no audio, and the seed must not touch S3.)
- KTD3. **Recordings get an optional `name`, taken from the uploaded file's name** and capped at a short length. Upload requests may send it. The recording DTO returns it only to the recording's owner, so the all-users recordings list exposes no file names. The mixer labels a recording with its name, or with its date when it has none. Version tracks are labelled `v<N> · <contributor>`. Governs R10. (session-settled: user-approved — chosen over labels built from owner and date: the three stems would otherwise be indistinguishable.)
- KTD4. **One mixer: a playback module in `client/src/recordings/` plus one `Mixer` component that both pages import.** It starts from `loadGroup` and `startGroup` as they were before commit `5e3e474`: Web Audio, every track decoded and then started at the same `AudioContext` time. A `GainNode` is added per track. Volume sets the gain, and mute sets it to 0 while remembering the volume. The context is created or resumed inside the click that starts playback, so Safari allows it. Governs R9, R10, R12, R13.
- KTD5. **The mixer's track sources, by page.** On the project page: the version selected in the tree, plus any of the viewer's own ready recordings (`GET /api/recordings?mine=true`), each switched on with a checkbox. On the contribute page: the base version, plus a part picked in the mixer's own "Try a part over v<N>" picker, separate from the "Your mix" upload and uploading nothing, decoded straight from memory. It is never fetched by URL, because the production Content-Security-Policy allows no `blob:` fetches (`server/src/app.ts`, `connectSrc`). Recordings of different lengths start together, and each stops at its own end. Governs R9, R11, R14. (session-settled: user-approved — chosen over uploading first: no recording is created just to listen. The separate picker is user-directed — chosen over reusing the "Your mix" file: a full mix over its base would double the base.)
- KTD6. **Only one player plays at a time.** On the project page, starting the mixer stops the version player and the reverse, using the page's existing playback state. The contribute page has no other player. Any change to the mixer's track list stops the mixer, while each track's volume and mute are kept by label for the visit. Governs R11.
- KTD7. **The grader demo part file is committed by the team and linked from the README**, next to the demo sign-in. If it isn't in the repo by merge time, the README goes without the link and the PR description notes it. Governs R14.
- KTD8. **The seed can target another env file deliberately.** A `--env-file <path>` flag loads that file instead of `.env`. A relative path resolves from the directory npm was started in (`INIT_CWD`), because the root `seed` script runs inside `server/`. raburt3 runs it with `.env.production`, which `protect_secrets.py` already covers. The seed prints counts only, never the URI. Governs R1, R4.
- KTD9. **The two Dm87 mixes are plain sums made with ffmpeg**, at the stems' original levels and with no normalisation, encoded as FLAC. They are generated outside the repo and never committed. Governs R6 (per the Product Contract's mixdown Key Decision).

### High-Level Technical Design

The order of production steps, after the PR merges and Render deploys:

```mermaid
flowchart TB
  A[PR merged, Render deploys main] --> B[raburt3: npm run seed with --env-file .env.production]
  B --> C[Demo users and 7 prototype projects exist on production]
  C --> D[raburt3 approves; agent runs demo-audio script against the live URL]
  D --> E[Sam: upload Drums, 303, v1 mix; create Dm87 with v1]
  E --> F[Kai: upload Bass, v2 mix; post v2 on v1 with needs Guitar, Keys, Vocals, Lyrics]
  F --> G[Check: Riley's feed shows Dm87; v1 and v2 play; mixer works]
```

The mixer's shape:

```mermaid
flowchart TB
  P[ProjectPage: selected version + my recordings] --> M[Mixer component]
  C[ContributePage: base version + picked file] --> M
  M --> L[mixer playback module: load, start in sync, per-track gain, stop]
  L --> U[existing playback helpers: audioContextClass, playback URLs]
```

### Assumptions

- The Dm87 stems are 11.4 MB, 10.2 MB and 7.0 MB as FLAC, so each is under the 20 MB upload limit. Each mix is expected to land near the size of the largest stem; that is checked before upload (Goal Capsule stop condition).
- Browsers decode FLAC with `decodeAudioData` in current Chrome, Firefox and Safari. The WebKit pass in the Verification Contract confirms this.

---

## Implementation Units

### U1. Seed replaces only its own content, and can target a chosen env file

- **Goal:** re-seeding leaves app-made content alone, and production can be seeded deliberately without exposing the URI.
- **Requirements:** R1, R4, R8; KTD2, KTD8.
- **Dependencies:** none.
- **Files:** `server/src/models/seed.ts`, `server/src/models/models.test.ts`, `package.json` (only if the seed script needs to pass the flag through).
- **Approach:**
  1. Find the previous seed projects by `{ owner, title }` pairs from the seed's own project list. Delete those projects and the contributions on them, and release the recordings they used, keeping today's release-last ordering.
  2. Stop deleting a demo user's contributions on projects the seed does not define.
  3. Add `--env-file <path>`, loaded with dotenv in place of the default `.env` and resolved per KTD8. Print a summary of counts only.
- **Patterns to follow:** the existing upsert-by-email for users and the release-last comment in `seedDatabase`.
- **Test scenarios:**
  - Covers AE6. Seeding, then creating a project owned by Sam with a contribution by Kai and an attached recording, then seeding again: that project, its contribution, and the recording's `project` link are all unchanged.
  - Re-seeding still replaces seed-defined projects: their count stays 7, with 11 contributions.
  - A seed project's contribution that used a recording releases that recording on re-seed.
  - A non-demo user's project and recordings are untouched by a re-seed (existing scenario kept).
  - An `--env-file` path that doesn't exist fails with a clear message and touches no database.
  - A relative `--env-file` path given while `INIT_CWD` is the repo root loads the file at the repo root.
- **Verification:** seed tests pass, and `npm run seed -- --in-memory` prints only counts.

### U2. Recordings carry an optional name

- **Goal:** a recording can be told apart from others by its file name.
- **Requirements:** R10; KTD3.
- **Dependencies:** none.
- **Files:** `server/src/recordings/recording.model.ts`, `server/src/recordings/routes.ts`, `shared/src/recordings.ts`, `client/src/recordings/upload.ts`, `client/src/projects/ContributePage.tsx`, `client/src/projects/NewProjectPage.tsx`, the routes test for recordings, `client/src/recordings/upload.test.ts`.
- **Approach:**
  1. Add an optional trimmed `name` to the model and the presign request, with a length cap. Return it in the DTO only for the caller's own recordings (KTD3).
  2. The client sends the picked file's name when it uploads. An overlong name is cut to the cap and a blank one is dropped; neither is rejected.
- **Patterns to follow:** `optionalText` validation in `server/src/projects/routes.ts`.
- **Test scenarios:**
  - Presign with `name: "Dm87 1 Drums.flac"` stores it, and `GET /api/recordings?mine=true` returns it.
  - Presign without `name` still works, and the DTO has no name.
  - A name over the cap is cut to the cap; a whitespace-only name is dropped.
  - A non-string name is rejected with 400, matching the other optional text fields.
  - Kai listing all recordings sees Sam's recording without its name; Sam's `?mine=true` list includes it.
- **Verification:** server and client tests pass, and existing upload tests are unchanged apart from the added field.

### U3. Mixer playback module

- **Goal:** start several tracks in sync with live per-track volume and mute.
- **Requirements:** R9, R10, R11; KTD4.
- **Dependencies:** none.
- **Files:** `client/src/recordings/mixer.ts` (new), `client/src/recordings/mixer.test.ts` (new), `client/src/test/fakeMedia.ts`.
- **Approach:**
  1. Restore `loadGroup` and `startGroup` from `5e3e474^:client/src/recordings/playback.ts` into the new module, along with their tests.
  2. Route each source through its own gain node to the destination.
  3. Expose set-volume, mute, unmute and stop. The context starts or resumes inside the calling click.
  4. Extend `FakeAudioContext` with `createGain`.
- **Execution note:** restore the removed tests first, then add gain behaviour test-first.
- **Patterns to follow:** the removed Play-together code and `audioContextClass` in `client/src/recordings/playback.ts`.
- **Test scenarios:**
  - Two tracks start at the same context time.
  - Setting a track's volume to 0.3 changes only that track's gain value.
  - Muting sets the gain to 0, and unmuting restores the last volume.
  - A track that fails to load reports which one failed, and no track starts.
  - Stop ends every source and a fresh start works afterwards.
  - Tracks of different lengths: the shorter one ending doesn't stop the others.
- **Verification:** the mixer tests pass in Vitest with the fake context.

### U4. Mixer component, shown on the project page and the contribute page

- **Goal:** one labelled, keyboard-usable mixer on both pages, fed by each page's sources.
- **Requirements:** R9, R10, R12, R13, R14; KTD4, KTD5, KTD6; covers AE3, AE4, AE5.
- **Dependencies:** U2, U3.
- **Files:** `client/src/components/Mixer.tsx` (new), `client/src/components/Mixer.test.tsx` (new), `client/src/components/mixer.css` (new), `client/src/projects/ProjectPage.tsx`, `client/src/projects/ProjectPage.test.tsx`, `client/src/projects/ContributePage.tsx`, `client/src/projects/ContributePage.test.tsx`.
- **Approach:**
  1. `Mixer` takes a list of tracks, each with a label and a loader that returns its audio bytes: presigned-URL fetch for versions and recordings, `File.arrayBuffer()` for a picked file (KTD5). It renders Play/Stop and, per track, a labelled range input and a mute toggle.
  2. States: idle; loading (status text, Play disabled); playing; a load error naming the failed track; back to idle when every track has ended. Any change to the track list stops playback (KTD6).
  3. ProjectPage shows the mixer as a panel below the selected version's card. It passes the selected version (always on, listed first) and the viewer's own ready recordings as opt-in checkboxes.
  4. ContributePage keeps the base version's `recordingId`, which is discarded today (`ContributePage.tsx:84-101`). It shows the mixer under the "Your mix" field with its own "Try a part over v<N>" picker and a line saying the preview uploads nothing. The base version plays alone until a part is picked; the "Your mix" file is never a mixer track.
  5. On ProjectPage, starting either player stops the other (KTD6).
  6. Layout follows the design-system tokens in `client/src/index.css`, and stacks at phone width.
- **Patterns to follow:** `VersionCard.tsx` and the version player in `ProjectPage.tsx` for playback state and labels. `isUnlockClip` from `client/src/recordings/playback.ts` wherever an `<audio>` element is involved.
- **Test scenarios:**
  - Covers AE3. On the contribute page, picking a part in "Try a part" shows the mixer with "v1 · Sam Adeyemi" and the part's file name. Lowering the part's slider sets only its volume.
  - Choosing a "Your mix" file adds no mixer track, and picking a part uploads nothing.
  - Covers AE4. On the project page, a viewer with no recordings sees "You have no recordings to add", and the selected version still plays alone.
  - Covers AE5. On the contribute page for v2, picking "demo part.flac" in "Try a part" shows v2 and the file as tracks, and Play starts both with nothing uploaded.
  - On the project page, a viewer with a recording named "Dm87 5 Bass" can tick it and play it with v1.
  - Every slider and mute button has an accessible name that includes its track's label.
  - Tab reaches Play, each slider and each mute button in order. Space toggles mute.
  - Starting the mixer while the version player plays stops the version player, and the reverse.
  - Picking a different part on the contribute page replaces the track, stops playback, and the picked file's track never calls `fetch`.
  - Ticking another recording while the mixer plays stops it; the earlier slider positions remain when it starts again.
  - A track that fails to load shows an error naming that track, and Play becomes available again.
  - A version without a recording isn't offered as a mixer track.
- **Verification:** component and page tests pass, and both pages import the same `Mixer`, with no second copy.

### U5. Demo-audio script for the live site

- **Goal:** put the Dm87 stems, mixes and project onto any running instance through its public API.
- **Requirements:** R5, R6, R7, R4; KTD1, KTD9; covers AE1, AE2.
- **Dependencies:** U2, because it sends names. U1 isn't needed to run it, but it keeps the result safe from re-seeds.
- **Files:** `server/src/scripts/demoAudio.ts` (new), `server/src/scripts/demoAudio.test.ts` (new), `server/package.json` (a `demo:audio` script), `docs/setup.md`.
- **Approach:**
  1. It takes the base URL and a folder holding the five FLAC files (three stems, two mixes) as arguments. The folder lives outside the repo.
  2. It signs in as Sam, uploads Drums, 303 and the v1 mix, and creates Dm87 (D minor, 87 BPM, needs Bass) with the v1 mix.
  3. It signs in as Kai, uploads Bass and the v2 mix, and posts v2 with `baseVersion: 1`, `skillsAdded: [Bass]` and `needs: [Guitar, Keys, Vocals, Lyrics]`.
  4. Each step checks Dm87's state first (KTD1), so a run that stopped partway is finished by the next run. It prints only step names and counts.
  5. The ffmpeg mixdown commands go in `docs/setup.md` as a recipe; they are not code.
- **Patterns to follow:** the client's `saveTake` sequence in `client/src/recordings/upload.ts` (presign, S3 POST, confirm) and the route contracts in `server/src/projects/routes.ts`.
- **Test scenarios:**
  - Against the in-memory test app with S3 stubbed, a run creates Dm87 with versions 1 and 2. v2's parent is 1, and the project's needs equal Guitar, Keys, Vocals and Lyrics.
  - A second run creates nothing new and says Dm87 already has v2.
  - A run that stopped after v1 is completed by the next run: v2 is posted and no second Dm87 is created.
  - A missing file in the folder stops the run before any request, naming the file.
  - A failed sign-in stops the run with the status, and the password never appears in output.
- **Verification:** script tests pass against the in-process app with storage stubbed. A local run against `npm run dev` needs the dev bucket keys from `docs/setup.md` section 7; without them, AE1 and AE2 are checked in the production check instead.

### U6. README and setup docs

- **Goal:** graders and teammates find the live site, the demo sign-in, the demo part file, and accurate operating steps.
- **Requirements:** R2, R3, R14; KTD7, KTD8.
- **Dependencies:** U1, U5.
- **Files:** `README.md`, `docs/setup.md`.
- **Approach:**
  1. README: replace "not deployed yet" with the live URL (https://exquisite-chorus.onrender.com), the demo sign-in, the wake-up note, and the demo part link when the file exists (KTD7).
  2. `docs/setup.md`: add "Seeding production" (U1's flag and the order from the High-Level Technical Design).
  3. Add the demo-audio steps from U5. Remove the stale Play-together and Recordings-page mentions (`docs/setup.md:262`).
  4. Add a dated results line under section 8 for the budget alert, the wake-up banner, the Firefox/Safari pass (R3), and the production check from the Verification Contract.
- **Test expectation:** none, because this is documentation. Links are checked by hand.
- **Verification:** a teammate who wasn't involved can follow the README to sign in and hear Dm87.

---

## Verification Contract

| Gate | Command or check | Applies to |
|---|---|---|
| Unit and component tests | `npm test` | U1–U5 |
| Lint | `npm run lint` | all |
| Types | `npm run typecheck` | all |
| Build | `npm run build` | all |
| Running-app review | Playwright against `npm run dev` with an in-memory database and seed, S3 stubbed per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`. Covers AE1–AE5 on desktop and at 390px width. | U4, U5 |
| Safari check | The mixer starts, adjusts and stops in Playwright WebKit, with no reset when a track ends | U3, U4 |
| Production check (after deploy and seed) | Signed in as Riley: Dm87 is in the feed, v1 and v2 play, and the contribute-page mixer plays v2 with the demo part file | R1, R5–R7, R14 |

## Definition of Done

- Every gate above passes, and the production check is recorded in `docs/setup.md` section 8.
- The PR is open against `main`, with its description listing the production steps for raburt3. It isn't merged by the agent.
- No production credential appears in the diff, the PR, or the LLM log, and the new LLM-log lines were scanned before pushing.
- The LLM log is caught up from the main checkout after the worktree commits, per `docs/solutions/developer-experience/llm-log-not-updated-from-worktree-commits.md` once that learning merges.
- No dead or experimental code is left from abandoned approaches, and no Play-together code is duplicated outside the mixer module.

## Operational Notes

1. After merge and deploy, raburt3 runs `npm run seed -- --env-file .env.production` from their own terminal, outside any agent session.
2. The agent builds the two mixes with ffmpeg into a folder outside the repo, checks that each is under 20 MB, and waits for raburt3's go-ahead.
3. With approval, the agent runs `npm run demo:audio` against the live URL.
4. raburt3 confirms the $5 budget alert in the AWS console. The agent can check the wake-up banner and the Firefox/Safari behaviour on the live site.
5. Before grading, open the URL a minute early so the free instance wakes.
