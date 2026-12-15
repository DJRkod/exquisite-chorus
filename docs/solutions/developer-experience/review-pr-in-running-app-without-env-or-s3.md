---
title: Reviewing a PR in the running app without .env, S3 or the unmerged API
date: 2026-12-02
last_updated: 2026-12-14
category: developer-experience
module: local review of client PRs (server dev boot, recordings upload, Playwright)
problem_type: developer_experience
component: development_workflow
severity: medium
applies_when:
  - "Reviewing a PR by clicking through it, on a machine with no .env, no MongoDB and no S3 bucket"
  - "A flow uploads audio (presign, S3, confirm) or calls an endpoint that only exists in another open PR"
  - "Checking a flow end to end against the real server (sends, claims, deletes) without the dev bucket's keys"
retire_when: "A shared dev database and dev S3 bucket exist and the project API is on main; check docs/setup.md and server/src/projects/"
tags: [code-review, local-dev, mongodb-memory-server, playwright, s3, windows]
---

# Reviewing a PR in the running app without .env, S3 or the unmerged API

## Context

Reviewers here usually have no `.env`, no local MongoDB and no S3 bucket, and features land in parallel PRs (the client in one, its endpoints in another). Booted as-is, the app looks broken. Uploads fail with "Audio storage is not configured" (`STORAGE_NOT_CONFIGURED` in `server/src/recordings/routes.ts`), and screens that call an unmerged endpoint get 404s (as the project pages did until the project API merged in PR #17). It is tempting to conclude that the flow cannot be checked until deploy. It can.

## Guidance

1. **Check the PR out in a separate worktree**, not the shared checkout, which may hold someone's uncommitted files: `git fetch origin pull/<n>/head:pr-<n>`, then `git worktree add <dir> pr-<n>`, then `npm ci` there.
2. **Boot a throwaway database** from `server/` (which has `mongodb-memory-server` as a dev dependency), then seed it and run the dev servers with the URI in the environment. No `.env` is needed, because `loadConfig` has development defaults.

   ```sh
   node --input-type=module -e "import { MongoMemoryServer } from 'mongodb-memory-server'; const m = await MongoMemoryServer.create({ instance: { port: 27018, dbName: 'exquisite-chorus' } }); console.log('mongo ready'); setInterval(() => {}, 1 << 30)"   # background
   MONGODB_URI=mongodb://127.0.0.1:27018/exquisite-chorus npm run seed      # demo users: password chorus-demo-2026
   MONGODB_URI=mongodb://127.0.0.1:27018/exquisite-chorus npm run dev       # background; client on :5173
   ```

3. **If you hold the dev bucket's keys, skip the S3 stubs.** With `S3_BUCKET=exquisite-chorus-audio-dev` and the `exquisite-chorus-dev` user's keys in your local `.env` (`docs/setup.md` §7), uploads go to a real bucket whose CORS rule allows `http://localhost:5173` (`docs/setup.md` §3). Reviewers without those keys stub as below.
4. **To get past S3 or an unmerged endpoint, stub only those requests in the browser** with Playwright's `page.route`. Leave everything else (sign-in, the page, validation) real. For an upload, stub the three steps of the recordings flow plus the target call, and read the request body the page actually sent:

   ```js
   await page.route('**/api/recordings', (r) => r.request().method() !== 'POST' ? r.continue()
     : r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ message: 'Upload URL created',
         data: { recordingId: 'rec1', url: 'https://fake-s3.test/', fields: { key: 'pending/x/abc' } } }) }))
   await page.route('https://fake-s3.test/**', (r) => r.fulfill({ status: 204, body: '',
     headers: { 'access-control-allow-origin': 'http://localhost:5173' } }))   // cross-origin XHR needs CORS
   await page.route('**/api/recordings/rec1/confirm', (r) => r.fulfill({ /* a RecordingDto with status 'ready' */ }))
   await page.route('**/api/projects', (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ status: 201 /* ProjectDto */ }) })
   ```

   That stub is right only while the target endpoint is unmerged. Once it is on `main`, let the real call through: the server claims the recording ids it is sent, so ids invented by the stubs get "Recording not found" (404). Insert ready audio recordings for the demo users straight into the in-memory database, the way `readyFile` in `server/test/fixtures.ts` does, and have the presign and confirm stubs return those ids. Stub `GET /api/recordings/:id/playback-url` and the signed GET it returns to serve a real clip, so Play, the mixer and downloads work. On 2026-12-13 this ran a whole stems flow (new project, sends, balance, finished mix, deletes) against the real server. **The seed carries no audio at all:** `npm run seed` makes projects and versions with neither a `recording` nor `stems`, so the project page shows no stems, mixer or Download. To look at stems UI without uploading, insert `ready` audio recordings straight into the in-memory database, then set `stems: true` on the project and a `stems` array on a version (each entry: `recording`, `labels`, `player`, `addedIn`, `edits: []`, `volume: 1`, `muted: false`, optional `name`), plus `finishedMix: { recording, tags }` and `attachments: [recordingId]` as needed. Nothing needs to answer the fake bucket for the page to render; only Play and Download need the playback-URL stub.
5. **Pick a bucket name nobody can own when the server must have one.** Without `S3_BUCKET` the recordings routes answer 503 ("Audio storage is not configured"), so a run that exercises them sets fake values. Any server-side delete (replacing a finished mix, deleting a version or project, the leftover sweep) then sends real `DeleteObject` requests to AWS for that bucket name. On 2026-12-13 `S3_BUCKET=placeholder-bucket` reached a real bucket of that name in someone else's account (in us-west-2), which refused with `PermanentRedirect`. Use a random name such as `ec-local-review-<random hex>` with fake keys, so every request fails closed against a bucket that does not exist.
6. **Use an audio file inside the workspace.** The Playwright MCP only reads files under the project folder. On 2026-12-02 `setInputFiles` silently did nothing with a path outside it (`C:/Windows/Media/...`). By 2026-12-04 `browser_file_upload` refused outright with "File access denied … is outside allowed roots". Either way, a copy in the gitignored `.playwright-mcp/` works. Use a human-made file (a system sound), never a generated one.
7. **Clean up fully on Windows.** Stopping the background shell left the `tsx` API, `vite` and `mongod` processes running. Find them by port (`netstat -ano` for 3000, 5173 and 27018) and stop them by PID. Deleting a worktree whose `node_modules` sits under the deep scratchpad path fails with "Filename too long". Use `cmd /c rd /s /q "\\?\<path>"`, then `git worktree prune`.

## Why This Matters

Without this, a reviewer either approves an upload flow nobody has seen work, or waits for deploy. In the PR #18 review, stubbing the four requests let the browser publish three projects and confirmed the exact bodies sent. Blank tags were omitted, BPM went as a number, the key went as `"G minor"`, and the title was trimmed. That was evidence the unit tests' fake server could not give: it was the real page in a real browser.

## When to Apply

- A PR's flow depends on S3 or on endpoints from another open PR.
- Stubs prove what the client sends, not what the server stores. Once the endpoint merges, recheck against the real server, with real recordings inserted as in step 4.

## Related

- `docs/setup.md`: the real S3, Atlas and Render setup that retires the S3 stub.
- PR #17 (project API, merged 2026-12-04) and PR #18 (Start a project), the case this came from.
- PR #98 (stems), where inserted recordings and the bucket-name problem came up.
