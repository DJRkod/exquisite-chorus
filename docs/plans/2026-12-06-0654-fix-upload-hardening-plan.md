---
title: Upload hardening - Plan
type: fix
date: 2026-12-06
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Upload hardening - Plan

## Goal Capsule

- **Objective:** Only real audio can be published, one account can't run up storage costs or flood the site, and failed or abandoned uploads leave nothing behind.
- **Means:** a shared header sniffer checks file contents in the browser and again on confirm (KTD1, KTD2), per-account daily counts live in a small database collection (KTD3), the upload link lasts 2 minutes (KTD5), and a recording cleanup pass removes leftovers (KTD6).
- **Product authority:** raburt3, 2026-12-06 session staging the next round (issue #51). The other lanes (#16 badge, #56 input edge cases, #41 MIDI and text files) are not active scope.
- **Execution profile:** one pull request from a feature branch off `main`, per `CLAUDE.md`. Server, client and shared code. Adds one MongoDB collection and two optional fields on recordings (`format`, `sweepAt`). No bucket, IAM or CORS change.
- **Stop conditions:** stop and ask if real audio a browser can record or a user commonly picks (WAV, MP3, M4A, FLAC, Ogg, WebM, AIFF) fails the sniffer, or if any requirement turns out to need a bucket, IAM or CORS change.
- **Who finishes:** the implementing agent builds, tests and opens the PR. raburt3 runs the dev-bucket checks in the Verification Contract and merges. Nothing runs against production.
- **Open blockers:** none.

---

## Product Contract

Product Contract preservation: Product Contract unchanged. A Problem Frame was added from issue #51; no requirement, example or decision was edited.

### Summary

Uploads are checked by their actual contents, not their name, before upload and again on the server. Each account may upload at most 50 files and publish at most 20 projects or versions per 24 hours. Upload links are short-lived and single-use, and attempts that fail leave no orphaned recordings.

### Problem Frame

The 2026-12-06 live-site review (issue #51) found four gaps. A text file renamed `notaudio.wav` was published as a version that then could not be played, because the browser checks only the extension-derived type and the server checks only the declared type. Upload slots, projects and versions are unlimited per account, so S3 cost and any project's version tree can be inflated. An upload form can be posted again after confirm, writing a new object under `pending/`. A double click or a failed contribution can leave a recording behind that no version uses.

### Key Decisions

- **Daily counts per account: 50 uploads, 20 projects or versions combined.** Governs R4, R5. (session-settled: user-approved — chosen over a storage quota and over both)

### Requirements

**Real audio only**

- R1. Picking a file that isn't audio by its contents (for example a text file renamed `.wav`) is refused before upload with the existing "That isn't an audio file" message.
- R2. The server checks the stored file's contents on confirm and rejects non-audio the same way it rejects other unacceptable uploads, so the API can't be used to skip the client check.

**Per-account limits**

- R3. Limits count per signed-in account over a rolling 24 hours.
- R4. At most 50 file uploads (upload requests) per account per 24 hours.
- R5. At most 20 new projects and new versions combined per account per 24 hours.
- R6. Going over a limit gives a clear message saying when uploading or posting is possible again; nothing already uploaded is lost.

**Upload links and leftovers**

- R7. An upload link expires soon after it is issued and can't be used again once its upload has been confirmed.
- R8. A failed or abandoned contribution or project creation leaves no orphaned ready recording behind (for example from a double click or a lost race).

### Acceptance Examples

- AE1. Covers R1, R2. A text file renamed `notaudio.wav` is refused in the browser; sent through the API anyway, it is rejected on confirm and never becomes a version.
- AE2. Covers R4, R6. A 51st upload request within 24 hours is refused with a message naming when it's allowed again.
- AE3. Covers R7. Posting the same upload form again after confirm fails.
- AE4. Covers R8. Two near-simultaneous sends of the same contribution leave one version and no orphaned recording.

### Scope Boundaries

- No storage quota.
- No admin tools for raising limits.
- MIDI and text file types are #41's; this lane's content checks should be easy to extend to them.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers #51 only; the rest is the current understanding, not a committed roadmap.

- #41 MIDI and text files: builds after this, on the same upload code; it extends the content checks to MIDI and text.
- #16 badge: can proceed in parallel.

### Outstanding Questions

- Deferred to Planning: where limits are counted (database counts versus the existing rate limiter keyed by user), and the exact upload-link lifetime. Resolved by KTD3 and KTD5.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One shared header sniffer, a table of signatures.** A pure function in `shared/src/fileSniff.ts` reads the first bytes of a file and returns a kind (`audio` today) and a format id, or null. The browser and the server both call it, so they can never disagree. Each format is one table row with its byte signature, so #41 adds MIDI (`MThd`) and text rows without touching callers, and #16 can read the format id to tell lossless from lossy. A shared constant names how many head bytes to read (4096, room for #41's text check; audio needs under 64).
- KTD2. **Accepted audio formats, by signature.** The sniffer accepts these and nothing else. The declared MIME type must still start with `audio/`, but the sniffed format does not have to match it, because browsers and operating systems label the same file differently (`audio/x-m4a`, `audio/mp4`, `audio/aac`).

  | Format id | Signature | Notes |
  |---|---|---|
  | `wav` | `RIFF`, `RF64` or `BW64` at 0, `WAVE` at 8 | lossless |
  | `aiff` | `FORM` at 0, `AIFF` or `AIFC` at 8 | lossless |
  | `flac` | `fLaC` at 0 | lossless |
  | `caf` | `caff` at 0 | Apple Core Audio |
  | `ogg` | `OggS` at 0 | Opus or Vorbis takes |
  | `webm` | EBML magic `1A 45 DF A3` at 0 | Chrome and Firefox MediaRecorder takes |
  | `mp4` | `ftyp` at 4, unless the brand at 8 is an image brand (`heic`, `heix`, `heim`, `heis`, `hevc`, `hevx`, `mif1`, `msf1`, `avif`, `avis`) | M4A, AAC, Safari MediaRecorder takes; HEIC and AVIF photos share the box |
  | `mp3` | `ID3` at 0, or an MPEG frame sync at 0: `FF`, then a byte with the top three bits set and layer bits (bits 2-1) of `01`, `10` or `00` | Layer III, Layer II and ADTS AAC pass; Layer I (`11`) is refused, which also refuses the UTF-16LE text mark `FF FE` |

  This proves the container, not that the audio decodes; a WebM or MP4 with video still passes. That is enough to stop renamed text, images and documents, which is the reported harm.
- KTD3. **Limits are counted in a MongoDB collection, not by `express-rate-limit`.** Each upload request and each publish attempt reserves one small usage record (KTD4; a failed publish releases it) (account, kind, time) with a TTL index that drops it after 24 hours. The in-memory limiter used for login resets on every Render deploy or restart, so R3's rolling 24 hours would not hold. Counting existing recordings, projects and versions instead fails too: deleting a recording would refund an upload. The record also gives the exact moment the oldest counted action leaves the window, which R6's message needs.
- KTD4. **Reserve first, then count; release on failure.** A request writes its usage record, then counts records for that account and kind in the last 24 hours. Over the limit, it deletes its own record and answers 429. Two simultaneous requests at the limit can both be refused, never both allowed, so the limit is never exceeded. A publish that fails after reserving deletes its record in the route's existing compensation path, so failed attempts don't use up R5's allowance. Upload requests are not released: R4 counts requests.
- KTD5. **Upload links last 2 minutes, down from 5.** The browser presigns and starts the POST at once, so 2 minutes leaves margin for a slow start and clock skew. S3 documents that a presigned GET already in progress may finish after expiry but does not document POST, so a dev-bucket check (Verification Contract) confirms that an upload started inside the link's lifetime still completes after it expires. If it does not, every upload longer than the lifetime already fails today, so going back to 5 minutes would not fix it: stop and ask raburt3 to choose between R7's short link and uploads near 100 MB.
- KTD6. **Leftovers are cleaned by a bounded sweep keyed on one new `sweepAt` field.** S3 presigned POST has no documented single-use or conditional-write option, and the bucket's CORS allows only GET, HEAD and POST, so the link itself can't refuse a second post (see Assumptions). Instead, every new recording gets a `sweepAt` time, and a sweep removes whatever is left at that time.
  - A `pending` or `rejected` recording is swept 1 hour after presign: the client's longest upload timeout is about 52 minutes for 100 MB. Its pending object and its document are deleted.
  - A `ready` recording is revisited 48 hours after confirm. Its pending key is deleted, which removes any object posted again after confirm. If no version uses it, it is removed the same way an owner's delete removes it. If a version uses it, only `sweepAt` is cleared.
  - Releasing a recording after a failed publish resets `sweepAt` to 48 hours ahead, so a retry still finds it.
  - 48 hours is longer than the 24-hour window, so a recording kept after an over-limit publish survives until the user can publish again (R6).
  - Recordings created before this change have no `sweepAt` and are never touched.

  The sweep runs after `POST /api/recordings` responds, handles at most 20 recordings per run, and logs failures without failing the request. There is no scheduler on Render's web service, and uploads are when leftovers accumulate.
- KTD7. **The sweep and the owner's delete share one removal helper.** The delete route's mark-`deleting`-then-delete sequence moves into one function in `server/src/recordings/`. The route and the sweep both call it, so the guard against a concurrent `claimRecording` (a conditional update requiring `ready` and no `project`) stays in one place.
- KTD8. **Over-limit answers say how long to wait, in the server's message.** The 429 message names the limit and a relative wait ("You can upload again in about 3 hours."), and the response carries a `Retry-After` header in seconds. The client already shows server messages through `errorMessage`, so neither `ApiError` nor the shared types change, and a relative time needs no time zone.
- KTD9. **Contribute's Send gets a synchronous in-flight guard.** `busy` is derived from React state, so two clicks in the same frame both pass it and each uploads its own recording. A ref set before the first `await` stops the second call. New Project's Publish already has this guard on `main` (the `publishing` ref in `NewProjectPage.tsx`); this plan does not touch `NewProjectPage.tsx` beyond the one-line pick check in U2.

### High-Level Technical Design

Recording lifecycle with the new sweep. The owner's delete and the sweep's removal of an unused ready recording are the same helper (KTD7).

```mermaid
stateDiagram-v2
  [*] --> pending: POST /recordings (usage reserved, sweepAt = now + 1h)
  pending --> ready: confirm, size, type and sniff pass (sweepAt = now + 48h)
  pending --> rejected: confirm fails a check
  pending --> [*]: sweep after sweepAt (pending object and document deleted)
  rejected --> [*]: sweep after sweepAt
  ready --> attached: claimRecording by a project or contribution
  attached --> ready: releaseRecording after a failed publish (sweepAt = now + 48h)
  ready --> deleting: owner delete, or sweep after sweepAt
  attached --> attached: sweep after sweepAt deletes the pending key only
  deleting --> [*]: S3 object deleted, document deleted
```

Publish with a daily-limit reservation (KTD4). Uploads follow the same path without the release step.

```mermaid
flowchart TB
  A[Insert usage record] --> B{Records in last 24h over the limit?}
  B -->|yes| C[Delete own record, 429 with wait and Retry-After]
  B -->|no| D[Claim recording, create project or version]
  D -->|fails| E[Existing compensation, release recording, delete own usage record]
  D -->|succeeds| F[201]
```

### Assumptions

- AE3 is met at the product level, not by S3 refusing the second post. Inside the 2-minute window S3 still accepts a re-post of the same form, but the bytes land at a pending key nothing reads again, confirm on a ready recording never re-reads S3, and the sweep deletes that key. Making S3 itself refuse needs presigned PUT with a signed `If-None-Match: *`, a bucket CORS change to allow PUT, and keeping the pending object until the link expires. That is infrastructure only raburt3 can change; see Open Questions.
- "Orphaned" means a recording no version uses that outlives its grace. For up to 48 hours after a failed or abandoned send, the leftover still shows in "Your recordings", where its owner can play or delete it.
- The bucket's `expire-pending` lifecycle rule (1 day, `docs/setup.md`) stays as a backstop. The sweep does not depend on it, since #51 notes it is unverified in production.
- Counting a project creation as one publish, not as a project plus its version 1, follows R5's "new projects and new versions combined".

### System-Wide Impact

- **API contract:** `POST /api/recordings`, `POST /api/projects` and `POST /api/projects/:id/contributions` can now answer 429 with `Retry-After`. The demo seed and `server/src/scripts/demoAudio.ts` write to the database directly, so they don't count.
- **Stored data:** a new `usage` collection with a TTL index, and two optional recording fields (`format`, `sweepAt`). No migration; existing documents lack both fields and behave as before.
- **Data deletion:** the sweep deletes S3 objects and recording documents without a user action. It only touches recordings with `sweepAt`, and a recording a version uses keeps its audio (KTD6, KTD7).
- **Parallel lanes:** #41 adds rows to the sniffer table and reuses U4's upload limit. The new-project robustness lane edits `NewProjectPage.tsx` heavily; U2's one-line change there is the only overlap.

### Implementation Constraints

- No plan IDs (R-, U-, KTD-, AE-numbers) in code or comments.
- Do not open `.env`, `.env.production`, `.render_api_key`, `.aws_credentials` or `.llm_log_redact.txt`. Tests use the existing mocked S3 client and in-memory MongoDB.
- The S3 IAM user has `PutObject`, `GetObject` and `DeleteObject` only. The server reads the head with a ranged `GetObject`, never `ListBucket`.

---

## Implementation Units

### U1. Shared file sniffer

- **Goal:** one pure function that names a file's kind and format from its first bytes.
- **Requirements:** R1, R2; extension point for #41 and #16 per Scope Boundaries.
- **Dependencies:** none.
- **Files:** `shared/src/fileSniff.ts` (new), `shared/package.json` (add a `./fileSniff` export like `./recordings`), `server/test/fileSniff.test.ts` (new).
- **Approach:** a signature table per KTD2, plus the head-size constant from KTD1. Returns null for anything unmatched, including fewer bytes than a signature needs.
- **Patterns to follow:** `shared/src/recordings.ts` and its package export, which both client and server already import at runtime.
- **Test scenarios:**
  - Each KTD2 format, given a minimal valid header, returns kind `audio` and its format id.
  - A WAV header with `RIFF` but `AVI ` at offset 8 returns null.
  - Plain ASCII text such as `hello, this is not audio` returns null.
  - A PNG header and a PDF header (`%PDF`) return null.
  - An empty buffer and a 3-byte buffer return null.
  - An MP3 file starting with `ID3` and one starting with frame sync `FF FB` both return `mp3`.
  - `FF 00` (no frame sync) returns null.
  - `FF FE 68 00 65 00` (UTF-16LE text) and `FF FF` (Layer I) return null; ADTS `FF F1` returns `mp3`.
  - An `ftyp` header with brand `heic` or `avif` returns null; brands `M4A ` and `isom` return `mp4`.
- **Verification:** the test file passes, and `npm run typecheck` passes in all workspaces with the new export.
- The test seam sits in the server suite because `shared` has no test runner. It catches signature mistakes; it can't catch a real-world file whose header the table doesn't list, which the dev-bucket check covers.

### U2. Refuse non-audio on pick

- **Goal:** the browser refuses a file whose contents aren't audio before any upload.
- **Requirements:** R1; AE1.
- **Dependencies:** U1.
- **Files:** `client/src/recordings/upload.ts`, `client/src/projects/ContributePage.tsx`, `client/src/projects/NewProjectPage.tsx`, `client/src/recordings/upload.test.ts`, `client/src/projects/ContributePage.test.tsx`.
- **Approach:**
  1. `checkAudioFile` becomes async, takes the picked `File`, keeps its type, size and empty checks, and then sniffs the head (`file.slice` for the KTD1 byte count). Null from the sniffer returns `NOT_AUDIO`.
  2. Both pick handlers `await` it. In `NewProjectPage.tsx` this is the only change.
  3. The app has no in-browser recorder (`recorder.ts` holds only the `Take` type), so every client upload starts from a picked file and passes this check. Browser-recorded WebM, Ogg and MP4 files are in KTD2's table.
- **Patterns to follow:** the existing `checkAudioFile` message order and `NOT_AUDIO`.
- **Test scenarios:**
  - Covers AE1. A `File` named `notaudio.wav` with type `audio/wav` and text contents resolves to `NOT_AUDIO`.
  - A `File` with a real WAV header and type `audio/wav` resolves to null.
  - A `File` with type `text/plain` still resolves to `NOT_AUDIO` without reading bytes.
  - An empty `audio/wav` file still resolves to `EMPTY_FILE`, and an oversize one to `TOO_LARGE`.
  - On the Contribute page, picking a renamed text file shows the "That isn't an audio file" notice and sets no mix.
- **Verification:** client tests pass; picking a renamed text file in the running app shows the notice.

### U3. Sniff on confirm

- **Goal:** confirm rejects a stored object whose contents aren't audio, so the API can't skip U2.
- **Requirements:** R2; AE1.
- **Dependencies:** U1.
- **Files:** `server/src/storage/s3.ts`, `server/src/recordings/routes.ts`, `server/src/recordings/recording.model.ts`, `server/test/recordings.test.ts`, `server/test/collaboration.test.ts`.
- **Approach:**
  1. `Storage` gains a head read: a ranged `GetObject` for the KTD1 byte count on the pending key, returning bytes. A missing object raises the same error `isMissingObject` already recognizes.
  2. Confirm reads the head after the size and type check and before `promote`. A null sniff takes the existing rejected path: status `rejected`, pending object deleted, the same 422 message.
  3. The sniffed format id is stored in a new optional `format` field on the recording (server-only, not in `RecordingDto`) for #16.
- **Patterns to follow:** `headObject` and `isAcceptableObject` in the confirm route; `mockStoredObject` in `server/test/recordings.test.ts`, which must now also mock `GetObjectCommand` with a valid audio header so existing confirm tests keep passing.
- **Test scenarios:**
  - Covers AE1. A pending object with type `audio/wav` whose head is plain text is rejected with 422, the recording becomes `rejected`, the pending object is deleted, and it is never copied to `audio/`.
  - Covers AE1. Submitting that rejected recording as a contribution answers 409 and creates no version.
  - A valid WebM head confirms to `ready` with format `webm` stored, and `RecordingDto` has no `format` property.
  - The ranged `GetObject` asks for bytes 0 to 4095 of the pending key.
  - A head read that finds no object follows the existing "not reached storage yet" 409 path.
  - Confirming an already-ready recording returns it without any S3 call.
- **Verification:** server tests pass, including the collaboration workflow with its updated mock.

### U4. Daily per-account limits

- **Goal:** each account can make 50 upload requests and 20 publishes per rolling 24 hours, with a message saying when it can try again.
- **Requirements:** R3, R4, R5, R6; AE2; Key Decision governing R4, R5.
- **Dependencies:** none.
- **Files:** `server/src/limits/usage.model.ts` (new), `server/src/limits/dailyLimit.ts` (new), `server/src/recordings/routes.ts`, `server/src/projects/routes.ts`, `server/test/limits.test.ts` (new), `docs/api.md`.
- **Approach:**
  1. Usage model per KTD3: account, kind (`upload` or `publish`), `createdAt`, an index on account, kind and time, and a TTL index of 24 hours.
  2. A reserve function per KTD4 returns the record id or throws a 429 carrying the KTD8 message and wait. The route sets `Retry-After` from it.
  3. `POST /api/recordings` reserves `upload` before creating the recording.
  4. `POST /api/projects` and `POST /api/projects/:id/contributions` reserve `publish` immediately before each route's existing compensating `try` block, after all parsing, project, base-version and needs checks. Each route's catch block deletes the reservation alongside its existing compensation.
  5. Document the limits, the 429 and `Retry-After` in `docs/api.md`.
- **Patterns to follow:** the compensation blocks already in both project routes; `HttpError` and `respond` in `server/src/http.ts`; `Model.init()` in test `beforeAll` for the new index.
- **Test scenarios:**
  - Covers AE2. With 50 upload records for an account in the last 24 hours, a 51st `POST /api/recordings` answers 429, creates no recording and no extra usage record, and its message names a wait.
  - The wait counts from the oldest record: with the oldest made 23 hours ago, the message says about 1 hour and `Retry-After` is about 3600.
  - Records older than 24 hours don't count: 50 records made 25 hours ago, then one upload, answers 201.
  - Limits are per account: Alice at her limit doesn't stop Bob.
  - With 19 publishes, one project creation and one contribution: the project answers 201, the contribution answers 429.
  - A contribution that fails with 409 "Project changed" leaves the account's publish count unchanged.
  - A contribution that answers 404 "Base version not found" or 409 for a closed project leaves the publish count unchanged.
  - A rejected over-limit contribution leaves its uploaded recording `ready` and unclaimed.
  - Two simultaneous upload requests at 49 records: at most one answers 201.
- **Verification:** server tests pass; `docs/api.md` lists both limits and the 429.

### U5. Short upload links and leftover sweep

- **Goal:** upload links last 2 minutes, and leftovers from failed, abandoned or re-posted uploads are removed.
- **Requirements:** R7, R8; AE3, AE4.
- **Dependencies:** U3 (both edit the confirm route and recording model).
- **Files:** `server/src/storage/s3.ts`, `shared/src/recordings.ts`, `server/src/recordings/recording.model.ts`, `server/src/recordings/routes.ts`, `server/src/recordings/sweep.ts` (new), `server/src/projects/routes.ts`, `server/test/recordings.test.ts`, `server/test/projects.test.ts`, `docs/api.md`, `CONCEPTS.md`.
- **Approach:**
  1. `UPLOAD_POLICY_SECONDS` becomes 120 (KTD5); the `CreateUploadResponse` comment says 2 minutes.
  2. Add an optional indexed `sweepAt` to recordings, set by presign, confirm and `releaseRecording` per KTD6.
  3. Move the delete route's mark-and-delete sequence into one helper (KTD7) and call it from the route.
  4. The sweep (KTD6) finds up to 20 recordings past `sweepAt` and handles each by status. It runs after `POST /api/recordings` responds, without awaiting, and logs errors.
  5. Note in `docs/api.md` that an unused upload is removed after 48 hours, and update the Recording entry in `CONCEPTS.md`.
- **Execution note:** test the sweep-versus-claim race by forcing the interleaving, per `docs/solutions/best-practices/force-the-interleaving-in-mongo-race-tests.md`.
- **Patterns to follow:** the delete route's conditional `ready` to `deleting` update and its logging; `deleteQuietly` for best-effort pending deletes.
- **Test scenarios:**
  - The presign policy's `expiration` is about 120 seconds after the request.
  - Covers AE3. After confirm, a second confirm of the same recording returns the same ready recording and makes no S3 call.
  - Covers AE3. When a confirmed, attached recording passes `sweepAt`, the sweep deletes its pending key, keeps its audio and document, and clears `sweepAt`.
  - A pending recording past `sweepAt` loses its pending object and its document.
  - A rejected recording past `sweepAt` loses its document.
  - Covers AE4. A ready recording no version uses, past `sweepAt`, loses its audio object and document.
  - A ready recording not yet at `sweepAt` is untouched.
  - A recording with no `sweepAt` (created before this change) is never touched.
  - A failed contribution releases its recording with `sweepAt` 48 hours ahead.
  - Covers AE4. Two contributions sent at once with the same recording create one version, and the recording is attached to it.
  - If a project claims the recording between the sweep's read and its mark, the sweep leaves it `ready` and attached and deletes no audio.
  - An S3 failure during the sweep is logged, the upload request still answers 201, and the recording is retried on a later sweep.
  - The owner's delete still answers 204, 404 and 409 exactly as before.
- **Verification:** server tests pass; existing delete-route tests pass unchanged against the shared helper.

### U6. One send per click on Contribute

- **Goal:** clicking Send twice quickly makes one upload and one contribution.
- **Requirements:** R8; AE4.
- **Dependencies:** none.
- **Files:** `client/src/projects/ContributePage.tsx`, `client/src/projects/ContributePage.test.tsx`.
- **Approach:** add the KTD9 ref guard to `handleSend`, set before the first `await` and cleared on every exit path, alongside the existing `busy` check.
- **Patterns to follow:** the existing `recordingId` and `resumeFrom` refs in the same component.
- **Test scenarios:**
  - Covers AE4. Two Send clicks in the same tick call `createUpload` once and `createContribution` once.
  - After a failed send, Send works again and reuses the confirmed recording without a new upload.
  - After a successful send, the page shows the sent version as before.
- **Verification:** client tests pass.

---

## Verification Contract

| Gate | Command or check | Proves |
|---|---|---|
| Types | `npm run typecheck` from the repo root | the new shared export and async `checkAudioFile` compile everywhere |
| Tests | `npm test` from the repo root | U1 to U6 scenarios, plus existing recordings, projects and collaboration suites |
| Lint | `npm run lint` | no new oxlint findings |
| Build | `npm run build` | client and server build with the shared sniffer |
| Dev bucket, by raburt3 | upload a WAV, an MP3, an M4A, a FLAC, an Ogg and a WebM/Opus file recorded by a browser through the running app against the dev bucket | real files pass the sniffer end to end |
| Dev bucket, by raburt3 | throttle the browser so a 100 MB upload runs past 5 minutes | an upload that outlives its link still completes; if it fails, stop and ask per KTD5 |
| Dev bucket, by raburt3 | a renamed text file is refused on pick, and `pending/` holds nothing for it | AE1 end to end |

Nothing in this contract runs against production or reads secret files.

---

## Definition of Done

- U1 to U6 are built, and each unit's test scenarios exist and pass.
- All four Verification Contract command gates pass on the branch.
- raburt3 has run the three dev-bucket checks, and the slow-upload check passed with the 2-minute link (a failure stops the work per KTD5).
- `docs/api.md` and `CONCEPTS.md` describe the limits, the 429, the 2-minute link and the 48-hour removal of unused uploads.
- No plan IDs appear in code or comments.
- No dead-end or experimental code from abandoned attempts is left in the diff.
- One PR is open against `main` from a feature branch; raburt3 merges it.

---

## Scope Boundaries (planning)

Considered and not built:

- **Client delete of an unsent recording when the user clears the mix or leaves.** The sweep removes it within 48 hours; a best-effort delete on unload adds little. Revisit if users report clutter in "Your recordings".
- **Matching the sniffed format to the declared MIME type.** It would reject real files that operating systems label inconsistently, with no harm prevented beyond what the sniffer already stops.
- **Full decode on the server.** It would need an audio library and a full download of up to 100 MB per confirm. Header sniffing stops the reported harm.
- **Sweeping recordings created before this change.** They have no `sweepAt`, and deleting existing user data was not asked for.

### Deferred to Follow-Up Work

- If raburt3 wants AE3 enforced by S3 itself: presigned PUT with a signed `If-None-Match: *`, a CORS rule allowing PUT on both buckets, and keeping the pending object until its link expires.

---

## Open Questions

- Non-blocking, for raburt3: is the product-level reading of AE3 (a re-post inside 2 minutes is accepted by S3 but can't change anything and is swept) acceptable, or should the infrastructure follow-up above be scheduled?


---

## Deferred / Open Questions

These entries are review items left for the author. They do not block implementation.

### From 2026-12-06 review

- **Re-posting an upload form after confirm still succeeds at S3** — Assumptions and Open Questions, against AE3 (re-posting the form after confirm fails) (P2, scope-guardian and coherence, confidence 75)

  The PR would be reviewed against an acceptance example it does not literally meet: S3 accepts a re-post inside the 2-minute window, and the plan meets AE3 only at the product level (nothing changes, the stray object is swept). The Goal Capsule's stop condition says to ask when a requirement needs a CORS change, and literal enforcement needs one. raburt3 should accept the product-level reading before merge, or schedule the presigned-PUT follow-up.

- **A user at the publish limit uploads the whole file before being refused** — Daily per-account limits unit and its reserve order (P2, adversarial, confidence 75)

  Contribute and New Project upload first and publish second, so a user already at 20 publishes spends an upload slot and up to about 50 minutes before the 429 arrives. The kept recording can't be attached from another page later, so in practice it is reachable only while the tab stays open.

  Change: add a read-only publish-allowance check (counts publish records, reserves nothing) that Send and Publish call before uploading, showing the wait message without uploading; the reservation at publish time stays the enforcement.

---

## Sources & Research

- `server/src/recordings/routes.ts` confirm and delete routes; `server/src/storage/s3.ts` presign policy and `UPLOAD_POLICY_SECONDS`; `server/src/projects/routes.ts` `claimRecording`, `releaseRecording` and both compensation blocks; `client/src/recordings/upload.ts` `checkAudioFile`, `postToS3` timeout (120 s plus 30 s per MB); `client/src/projects/ContributePage.tsx` `busy`.
- `docs/setup.md`: the `expire-pending` lifecycle rule (1 day) and bucket CORS allowing GET, HEAD and POST only.
- `docs/solutions/best-practices/force-the-interleaving-in-mongo-race-tests.md`: forcing the race between a read and a conditional update.
- AWS conditional writes cover PutObject and CompleteMultipartUpload, not POST Object: [How to prevent object overwrites with conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html).
- AWS presigned URLs: a transfer started before expiry may finish after it (documented for downloads): [Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).
- `client/src/projects/NewProjectPage.tsx` `publishing` ref: the Publish in-flight guard, already on `main`, that KTD9 copies for Contribute.
- Issue #51 (2026-12-06 live-site review): the four findings in the Problem Frame.
