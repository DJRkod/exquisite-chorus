---
title: Hosted App Launch - Plan
type: feat
date: 2026-12-02
topic: hosted-app-launch
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Hosted App Launch - Plan

## Goal Capsule

- **Objective:** Before the Dec 8 submission, anyone with the link (graders, teammates, the video) can open Exquisite Chorus at a public URL, sign in, and hear real multitrack audio straight away.
- **Product authority:** Raymond Burt (`DJRkod`), in the Floater role (auth, S3, Render deploy, AWS keys). The other Floater areas are not active scope here: PR #17 review, CI, teammate keys, video and write-up.
- **Means:** console setup in the Render, Atlas and AWS dashboards, plus one fix to the seed script. The stems go up through the live app (KTD1, KTD2).
- **Open blockers:** none for launch. R8 is deferred to follow-up work because PR #17 doesn't yet store the version fields it needs (see Scope Boundaries).
- **Execution profile:** two PRs. PR1 is the seed fix (U1). PR2 publishes the live URL (U4) and needs the service to exist. U2 and U3 are console work done by the product owner, because only they hold the AWS, Atlas and Render logins. An agent can build U1 and U4 and can help verify, but never handles a production key.
- **Stop conditions:** stop and ask if the production URL can't be made to match `APP_ORIGIN` and the bucket's CORS rule. Also stop if anything requires a production AWS key outside Render, or if the seed would run against a database whose host isn't the production Atlas cluster.
- **Who finishes:** Raymond Burt runs U2 and U3, then merges PR2. Teammates review PR1 and PR2 per `CLAUDE.md`.

---

## Product Contract

### Summary

Deploy the app from `main` to Render with its own production database and S3 bucket, keeping the keys only in Render and gitignored files. Seed production with the demo users and projects, plus the Dm87 multitrack stems as real recordings, so a visitor can sign in as a demo user and hear a track. Once the project API and project page merge, Dm87 also becomes a demo project whose versions build up part by part.

### Problem Frame

Nothing is hosted yet. The Dec 8 submission requires a hosted app, the 3-minute video has to show it working, and graders will open it cold. Today only the dev S3 bucket works, on one laptop. An app that opens to an empty feed, or to tracks with nothing to play, fails at the exact moment someone first looks at it.

### Requirements

**Hosting**

- R1. The app is reachable at a public HTTPS URL on Render. It is deployed from `main` and redeploys automatically when `main` changes.
- R2. Production uses its own database and its own S3 bucket, separate from development, so dev keys can never read or change production audio.
- R3. Production credentials exist only in Render's environment settings and gitignored local files. None appear in the repo, in PRs, in issues or in `llm_logs_raburt3.csv`.
- R4. Before the URL is shared, the post-deploy smoke checklist in `docs/setup.md` section 8 passes on it, and the results are recorded where the team can see them.
- R5. The live URL and a demo sign-in are published where teammates and graders will find them.

**Demo content**

- R6. Production is seeded with the demo users and projects from the seed script, and a visitor can sign in with a demo account.
- R7. The three Dm87 stems (Drums, 303, Bass) are in production as recordings by demo users, and each plays on its own and with "Play together".
- R8. Once the project API and project page are on `main`, Dm87 also exists as a demo project. Its version chain starts with the drums as the original, then adds the 303, then the bass. Each version has its own mixed-down recording, and the project is tagged D minor, 87 BPM.
- R9. Demo content can be applied again without touching data that belongs to non-demo users.

### Key Decisions

- **Ship demo content, not an empty app** (session-settled: user-directed, chosen over an empty app and over demo data with team-recorded audio: the user supplied the Dm87 multitracks as the demo audio). Governs R6, R7, R8.
- **The Dm87 stems are human-made and cleared for public use** (session-settled: user-directed, confirmed by the user against the project's no-AI-media rule). Governs R7, R8.
- **Launch with what `main` has; the version-tree demo follows the merges.** Deploy day doesn't wait for PR #17 and PR #15 (session-settled: user-approved, chosen over holding the launch until both merge: the hosted app is the gating deliverable). Governs R1, R8.
- **Mixdowns are made from the stems with ordinary audio tools.** Each project version holds one recording, so the cumulative mixes are prepared rather than generated (session-settled: user-approved, chosen over uploading single stems as versions: a version should sound like the song so far). Governs R8.
- **Demo accounts share the public seed password.** Anyone can sign in as a demo user, which is acceptable for a class demo (session-settled: user-approved, chosen over private demo credentials: graders need to sign in without asking). Governs R6.

### Scope Boundaries

- Reviewing and merging PR #17 and PR #15. R8 depends on them, but that work is owned elsewhere.
- Per-teammate AWS keys, CI on pull requests, a custom domain, and monitoring beyond the existing $5 budget alert.
- The on-site mixer (issue #20).
- The video and the design write-up.
- Keeping the free Render instance awake. Someone opens the URL a minute before grading or recording.

**Considered and not built**

- A way to delete recordings, or to pin the Dm87 stems to the top of the list. Anyone signed in as a demo user can upload and push the stems down the 100-newest list, but that's unlikely before Dec 8, and the pre-grading check (Operational Notes) would catch it. Build it if the stems get buried in practice.
- A guard stopping the seed from running against the wrong database. The seed only ever touches the demo accounts and their projects, so a mistaken run seeds dev or prod twice without harming real users. The U3 checklist confirms the target host instead.
- A scripted audio seed. Uploading through the app was chosen instead (KTD1).

#### Deferred to Follow-Up Work

- **R8, the Dm87 version chain.** It's blocked until PR #17 adds `parentVersion`, `approved` and `skillsAdded` to `server/src/models/contribution.model.ts`. Its routes write those fields, but the model on the PR head doesn't declare them, so Mongoose drops them. After #17 and #15 merge, plan this as its own small piece of work: three cumulative mixdowns (drums, drums + 303, full) made with an ordinary audio tool, uploaded as contributions v1 to v3 on a Dm87 project owned by Sam Adeyemi.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers the hosted app only. The breakdown below is the current understanding of the Floater areas, not a committed roadmap.

- Hosted app (this plan)
  - Enables the video and design write-up, which need a live app to record and describe.
  - Depends on PR #17 (project API) and PR #15 (project page) for R8 only.
- PR #17 review: can proceed independently of the launch, and enables R8.
- CI on pull requests: can proceed independently. It speeds up reviews during the last week.
- Teammate AWS access: still to decide whether anyone needs it before Dec 8.
- Mixer (issue #20): can proceed independently. It would let the Dm87 demo be balanced live.

### Dependencies / Assumptions

- The production AWS account already has the $5 budget alert, and its dev bucket and IAM user are verified working, set up Dec 2 per `docs/setup.md` sections 2 to 4.
- Dm87 is D minor at 87 BPM, inferred from the file name `Dm87.zip`.
- Each stem is under the 20 MB upload limit (largest is 10.9 MB), and FLAC is accepted as audio.
- The seed script only touches its own demo accounts and the projects and contributions they own (`server/src/models/seed.ts`), which is the basis for R9. Today it deletes and recreates those accounts, which U1 changes.
- MongoDB Atlas M0 and Render's free instance are enough for demo traffic.

### Outstanding Questions

**Deferred to Planning**

- Which parts Dm87 lists as "needs". Stems 3 and 4 are missing from the zip, so the user names them. This only matters for R8, which is deferred.

### Sources / Research

- `docs/setup.md`: the Atlas, Render and S3 runbook, the post-deploy smoke checklist (section 8) and troubleshooting.
- `server/src/models/seed.ts`: demo users, projects and contributions, and what a re-seed deletes.
- `team-roles.md`: Floater responsibilities and the Dec 8 deliverables.
- `Dm87.zip` (repo root, untracked): `Dm87 1 Drums.flac`, `Dm87 2 303.flac`, `Dm87 5 Bass.flac`.
- `server/src/recordings/routes.ts` and `client/src/recordings/upload.ts`: any `audio/*` file up to 20 MiB is accepted, so FLAC uploads through the normal page. The client measures the duration.
- `server/test/models.test.ts`: the existing seed tests and the per-file in-memory MongoDB from `server/test/setup.ts`.

---

## Planning Contract

**Product Contract preservation:** Product Contract unchanged. R8 moves to Deferred to Follow-Up Work, and that's sequencing, not a scope change.

### Key Technical Decisions

- KTD1. **The stems go into production by uploading them through the live app as demo users, not from a seed script.** No new code is needed to write to S3, production AWS keys never sit on a laptop, and the upload doubles as the smoke test of the real recording flow. Governs R7. (session-settled: user-directed, chosen over a scripted seed step: a script would need an S3 write helper, FLAC duration parsing and production AWS keys in a local `.env.production`.)
- KTD2. **The Render service is created and configured in the dashboard, not with `scripts/deploy_render.py`.** The script reads production AWS keys from a local `.env.production`, while the dashboard keeps them inside Render only (R3). The script stays available for later redeploys if the team wants it. (session-settled: user-approved, chosen over the deploy script after the trade-off was shown in the plan synthesis.)
- KTD3. **The seed upserts demo users by email instead of deleting and recreating them.** Existing accounts keep their `_id` and get their display name, skills and password hash reset to seed values; missing ones are created. Projects and contributions owned by demo users are still replaced as today. Recordings are never touched, so uploaded stems keep a valid owner across re-runs (R9).
- KTD4. **Stem owners match their instruments:** Drums by Sam Adeyemi (`sam@example.com`), 303 by Ana Ruiz (`ana@example.com`, Synth), Bass by Kai Mendes (`kai@example.com`, Bass).
- KTD5. **Production is configured from the service's real URL.** Create the Render service first, read its assigned `https://<service>.onrender.com`, and only then set `APP_ORIGIN` and the production bucket's CORS `AllowedOrigins` to exactly that origin. The planned name may already be taken.

### Sequencing

```mermaid
flowchart TB
  U1[U1 Seed keeps demo accounts stable - PR1] --> U3
  U2[U2 Production infrastructure - console] --> U3[U3 Seed production and upload stems]
  U3 --> U4[U4 Smoke check and publish URL - PR2]
```

U1 and U2 can proceed in parallel. U3 needs both: PR1 merged, so the seed that runs is the stable-id version, and the service live with its URL configured.

### Operational Notes

- **Rollback:** Render keeps earlier deploys. If a merge to `main` breaks the live site, use the service's rollback to the last good deploy, then fix forward.
- **Before grading and before recording the video:** open the URL a minute early so the service wakes, sign in as `riley@example.com`, and confirm the three Dm87 stems still play.
- **Team note:** auto-deploy means any merge to `main` goes live. Whether to hold merges during grading week is the team's call; raise it in the team channel.

---

## Implementation Units

### PR1: Stable demo accounts in the seed

### U1. Seed keeps demo accounts stable

**Goal:** Re-running the seed resets demo content without changing demo users' ids, so recordings they own keep working.

**Requirements:** R6, R9; KTD3.

**Dependencies:** none.

**Files:**
- `server/src/models/seed.ts`
- `server/test/models.test.ts`

**Approach:**
1. Find existing demo users by the seed emails. Update each one's display name, skills and password hash in place, and create any that are missing.
2. Keep the existing deletion of demo-owned projects and contributions, keyed on the now-stable ids, then insert projects and contributions as today.
3. Leave Recordings and every non-demo document alone.
4. Update the `seedDatabase` doc comment to say accounts are reset in place.

**Patterns to follow:** the existing `seedDatabase(now)` split from `main()` for tests, and the vocabulary validation at the top of `seedDatabase`.

**Test scenarios** (`server/test/models.test.ts`, running against the per-file in-memory MongoDB; this catches the id and ownership behavior in the database but not anything S3-side):
- Seeding twice leaves every demo user with the same `_id` as after the first run.
- A ready Recording owned by Sam Adeyemi before a re-seed still exists afterwards, and its owner resolves to Sam's account.
- A non-demo user, their project and their recording are unchanged after a re-seed.
- A demo user whose display name and skills were edited is restored to the seed values, and `chorus-demo-2026` still signs them in.
- After two seeds, the counts of demo projects and contributions equal the counts after one seed.
- With only some demo users present beforehand, the missing ones are created and the existing ones keep their ids.

**Verification:** server tests, typecheck and lint pass, and the scenarios above are in the suite.

### PR2: Publish the live app

**Waits on:** PR1 (merge order only), and on U2 and U3 being done, because the README needs the real URL and a passing smoke check. This is a separate PR because its content can't exist until the service is deployed.

### U2. Production infrastructure

**Goal:** A running production service with its own database, bucket and keys, configured to its real URL.

**Requirements:** R1, R2, R3; KTD2, KTD5.

**Dependencies:** none. It can run alongside U1.

**Files:** none. This is console work, following `docs/setup.md` sections 3 to 6.

**Approach:**
1. **Atlas** (§5): an M0 cluster, an `app` user with readWrite on `exquisite-chorus` only, network access `0.0.0.0/0`, and the connection string with the database name.
2. **Production bucket** (§3): its own name, Ohio, all public access blocked, and both lifecycle rules. Leave CORS until step 5.
3. **IAM** (§4): a user `exquisite-chorus-app` whose inline policy covers only the production bucket. Create its access key with the Render Environment page already open, and paste it straight there. It never goes into a local file.
4. **Render** (§6, dashboard): a Web Service from `DJRkod/exquisite-chorus` on branch `main`, region Ohio, free plan, auto-deploy on. Build command `npm ci --include=dev && npm run build`, start command `npm start`, health check `/api/health`. Set the §6.3 variables. Generate the session secret in a terminal window outside any Claude Code session, and paste it straight into Render.
5. Read the assigned URL. Set `APP_ORIGIN` to it exactly and the bucket's CORS `AllowedOrigins` to the same origin (KTD5), then redeploy.
6. If any production secret was typed or printed inside a Claude Code session, rotate it before the LLM log is next exported, and update Render. That means a new session secret, a new IAM access key, or a new Atlas user password. `scripts/protect_secrets.py` can't catch these, because it only reads secrets from gitignored files and these are never written to one.

**Execution note:** this is infrastructure; prove it with the runtime checks below, not unit tests.

**Test expectation:** none. This is console configuration, verified by the checks below and in U4.

**Verification:** `/api/health` on the live URL returns 200 with the database connected; sign-up, reload and sign-in work over HTTPS; the Render logs show no missing-variable error.

### U3. Seed production and upload the stems

**Goal:** The demo accounts exist in production and the three Dm87 stems play there.

**Requirements:** R6, R7, R9; KTD1, KTD4.

**Dependencies:** U1 merged to `main`, and U2.

**Files:** none. This is an operational run.

**Approach:**
1. From a checkout of `main` that includes U1, run the seed with `MONGODB_URI` set to the Atlas string for that command only. Don't save it to `.env`. Use a terminal window outside any Claude Code session, and close it afterwards, so the variable can't leak into a later `npm run dev`. Before running, check that the host in the string is the production cluster.
2. On the live site, sign in as each owner from KTD4 and upload their stem from the unzipped `Dm87.zip`, using a folder outside the repo. Keep the stem file names so the list reads clearly.
3. On the Recordings page, play each stem, then select all three and use "Play together".
4. In the S3 console, check that three objects sit under `audio/<userId>/` and nothing remains under `pending/`.
5. Run the seed a second time the same way as step 1. This is the production check for R9 (demo content can be re-applied safely).

**Test expectation:** none. This is an operational run whose checks are listed below.

**Verification:** after signing in as `riley@example.com`, a visitor sees the three stems with the right owner names, and each one plays on its own and all three play together. After the second seed run in step 5, all three are still listed with their owners.

### U4. Smoke check and publish the URL

**Goal:** The live app has passed the smoke checklist, and the URL and demo sign-in are published.

**Requirements:** R4, R5.

**Dependencies:** U2, U3.

**Files:**
- `README.md`

**Approach:**
1. Run `docs/setup.md` §8 on the live URL, adding FLAC playback of the stems to the browser matrix. Paste the results into the PR2 description.
2. In `README.md`, replace "not deployed yet" with the live URL. Next to the existing demo sign-in, add that the first load can take about a minute while the server wakes.

**Test expectation:** none. This is a documentation change; the evidence is the smoke results in the PR.

**Verification:** a teammate who wasn't involved opens the README link, signs in with the demo account, and plays a Dm87 stem.

---

## Verification Contract

| Gate | Applies to | Command or check |
| --- | --- | --- |
| Server tests | U1 | `npm run test -w server` |
| Typecheck | U1 | `npm run typecheck` |
| Lint | U1 | `npm run lint` |
| Health | U2 | `GET https://<service>.onrender.com/api/health` returns 200 with the database connected |
| Recording flow | U3 | upload, play and "Play together" on the live Recordings page, plus the S3 console check |
| Smoke checklist | U4 | `docs/setup.md` §8, with results in the PR2 description |
| Secret scan | U2, U4 | §8's `git grep` and `git log -S` checks find no production secret; values are typed locally, never pasted into an LLM chat |

---

## Definition of Done

- R1 to R7 and R9 hold on the live URL. R8 is recorded under Deferred to Follow-Up Work.
- PR1 is merged with the U1 test scenarios passing; PR2 is merged with the smoke results in its description.
- No production AWS key exists outside Render. The Atlas string was used only for the two U3 seed runs and was never saved to a file. Any production secret that appeared in a Claude Code session has been rotated.
- The README shows the live URL and the demo sign-in.
- No leftover experimental code or files: no stems or zip in the repo, and no `.env.production` created for this work.
