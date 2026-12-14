# Exquisite Chorus

A web app where musicians share unfinished musical ideas (a riff, a beat, a melody) and
invite others with the right skills to add to them. Each project grows as a tree of versions:
every contributor builds on an earlier version by keeping, replacing or adding labelled stems.
Instead of browsing everything, each user gets a feed of projects that need what they play.

CS 409 (Fall 2026) final project, graded and selected for an industry showcase. Full proposal:
[docs/proposal.pdf](docs/proposal.pdf).

## Try it

**Live app: https://exquisitechorus.com** (the old https://exquisite-chorus.onrender.com
address redirects there).

- **Create an account** with an email address you can read: the app emails a confirmation
  link, and the account works once you open it and enter your password. Pick the instruments
  you play; your feed fills with projects that need them.
- **No account?** [/demo/project](https://exquisitechorus.com/demo/project) shows a project
  page with made-up data (no audio, nothing saved).
- **Dm87** is the showcase project: four versions grown from a drum and 303 original, with a
  guitar solo that comes in halfway. Open it, press Play, and watch the waveforms.
- The original clickable prototype is at https://djrkod.github.io/exquisite-chorus/.

## What it does

**Projects and versions**

- Start a project by uploading labelled **stems** (each says what it plays), with optional
  BPM, key, genre and mood, and say what parts it still **needs**.
- Contribute by building on any version: keep, leave out or replace each stem with an edit
  (credited to its original player), and add your own. Every version must upload something.
- Each version shows as a **version tree** that grows as people build on it; the open
  version's card shows who made it, what it adds and what it still needs.
- A version's author can save its **balance** (levels and mutes), attach an optional
  **finished mix** that plays first, and **edit its stems** later (relabel, split a mix into
  separate stems, add stems) without changing versions others built on it.
- Projects made before stems still take new versions: each old version plays its full mix
  as one stem until its author edits it.
- An **Exquisite version** (all-lossless stems, fully described, with a complete project) gets
  a badge. Optional MIDI and text files (such as lyrics) ride along with a version.
- **Download all** saves a version's files as one zip.

**Listening**

- A **mixer** plays a version's stems together, with a volume and mute per stem and a
  waveform lane showing where each part comes in ("quiet until 0:45").
- A **player bar** keeps playing across pages, with a waveform you can click to seek.
- Waveforms glow, pulse on the project's beat, and the tree can **replay its history**
  (a few seconds of each version in order). All motion respects the system's
  "reduce motion" setting.

**People and matching**

- Accounts list the instruments and studio skills you have; "Other" entries can carry up to
  five descriptions (Other strings: viola, contrabass).
- The feed has **For you** (projects needing what you play, marked "Needs you on vN") and
  **All projects**, both filterable by genre. Playing a family name (Strings) matches
  requests for its instruments; playing an instrument (Violin) doesn't match requests for
  the whole family.
- **My projects** lists your projects, the versions you added and **your recordings**: save
  takes outside any project (up to 1 GB) and use them later as stems, edits or finished mixes.
- **Friends**, share links, and email confirmation at sign-up.

## Team

Zachary McKinney · Zed Suarez · Nalin Tiwary · Raymond Burt · Srinath Venkatesh

Team roles and the Nov 17 prototype tasks: [team-roles.md](team-roles.md). Course deadlines
were the prototype and heuristic evaluation on Nov 17 and the final submission on Dec 8;
the heuristic evaluation is in [docs/heuristic-evaluation.md](docs/heuristic-evaluation.md).

## Stack

Decided in [the tech stack plan](docs/plans/2026-11-12-001-feat-tech-stack-plan.md) and
extended since:

- TypeScript npm workspaces: `client/` (React 19 + Vite + React Router 7), `server/`
  (Express 5 + Mongoose 9 on MongoDB), `shared/` (API types and shared rules)
- Auth: team-built, server-side sessions; email confirmation sent through Resend from
  `mail.exquisitechorus.com`
- Audio: private S3 bucket; the browser uploads and plays back through presigned URLs, and
  saves a compact waveform outline with each recording
- Hosting: one Render web service serving the app and the API at `exquisitechorus.com`
  (domain DNS at Squarespace), MongoDB Atlas and S3; a scheduled GitHub Action keeps the free
  instance awake

## Development

Prerequisites: Node 24 (see `.node-version`). `ffmpeg` only for the waveform backfill.

```sh
npm install
cp .env.example .env   # then fill in values
npm run dev            # API on :3000, client on http://localhost:5173 (proxies /api)
npm test               # vitest in client and server
npm run lint           # oxlint
npm run typecheck      # tsc in every workspace
npm run build          # client bundle + server compile
npm run seed -- --in-memory   # demo data in a throwaway database
```

`npm run seed` without `--in-memory` seeds the database in `MONGODB_URI`. The demo data
(prototype people and projects; sign in as `riley@example.com` with `chorus-demo-2026`, see
`server/src/models/seed.ts`) exists only where the seed was run, not on the live site.

One-off maintenance scripts run against a chosen env file and are dry runs unless given
`--apply`: `npm run backfill:outlines` (waveform outlines for older recordings),
`npm run convert:needs`, `npm run convert:dm87` and `npm run demo:audio`. Each script's header
explains it.

## Docs

- [docs/setup.md](docs/setup.md): deployment and cloud setup (AWS S3 and budget alert,
  MongoDB Atlas, Render, Resend email, the custom domain, keep-awake, `TRUST_PROXY`)
- [docs/api.md](docs/api.md) and [docs/friends-api.md](docs/friends-api.md): the HTTP API
- [CONCEPTS.md](CONCEPTS.md): the domain vocabulary (recording, stem, version, need…)
- [docs/plans/](docs/plans/): feature plans; [docs/solutions/](docs/solutions/): solved
  problems worth remembering
- [CLAUDE.md](CLAUDE.md): rules for working in this shared repo

## Repo notes

`llm_logs_raburt3.csv` is Raymond's LLM chat log, required by the course LLM policy. It is
generated by `scripts/export_llm_logs.py`; don't edit it by hand. To stay under GitHub's file
size limits it is split into parts of at most 45 MB, oldest rows first: `llm_logs_raburt3.csv`,
then `llm_logs_raburt3_part2.csv`, `llm_logs_raburt3_part3.csv` and so on. Read them in order
for the whole log.
