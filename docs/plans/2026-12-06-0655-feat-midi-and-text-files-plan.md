---
title: MIDI and text files alongside audio - Plan
type: feat
date: 2026-12-06
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# MIDI and text files alongside audio - Plan

## Goal Capsule

- **Objective:** Musicians can share the parts that aren't audio (a MIDI part, a lyrics sheet) with the version they belong to, and MIDI players and lyricists can contribute in their own medium.
- **Means:** MIDI and text files go through the existing recordings upload pipeline as recordings of a new kind, and a version links them as attachments (KTD1, KTD2).
- **Product authority:** raburt3, 2026-12-06 session staging the next round (issue #41). Builds after #51 (upload hardening), which changes the same upload code. #16 and #56 are not active scope.
- **Open blockers:** #51 must merge first. Work starts from `main` after that merge, on branch `feat/midi-and-text-files`.
- **Execution profile:** one PR for all units. Work on the feature branch and open a PR; merge only when raburt3 asks (`CLAUDE.md`).
- **Stop conditions:** stop and ask if #51 merges without its shared sniffer, its confirm-time head read or its per-account upload count (Assumption A1), or if a teammate's open PR changes the recordings or contributions routes.
- **Who finishes:** `ce-work` builds and verifies; raburt3 reviews and merges.

---

## Product Contract

### Summary

Versions can carry MIDI files and plain-text files (lyrics) alongside their audio mix. A new skill, MIDI, joins the Electronic group: a version whose added part is MIDI may be just a MIDI file, and a version whose added part is Lyrics may be just a text file; every other version still needs audio. MIDI shows as a read-only piano roll, text shows on the version card, and both can be downloaded.

### Problem Frame

Only audio can be uploaded today, so a MIDI part or a lyrics sheet has nowhere to live, and a musician whose contribution is a MIDI line or lyrics has to fake an audio mix or leave a note. Issue #41 also asks that the change leave room for later file types such as sheet music and guitar tab.

### Key Decisions

- **MIDI is shown as a piano roll, not played.** Governs R7. (session-settled: user-directed — chosen over download only and over an in-browser synth)
- **A new "MIDI" skill in Electronic; only a MIDI part may be MIDI without audio.** Governs R1, R4. (session-settled: user-directed — "A solo midi should be a new type of upload -- in the electronic category. Only this should allow a midi file without audio.")
- **A Lyrics part may be text without audio.** Governs R5. (session-settled: user-directed — chosen over text always needing audio)
- **The MIDI icon is the 5-pin MIDI connector** (Noun Project `midi-5620393` by D. Das, credited like the others). Governs R1. (session-settled: user-directed — picked from rendered candidates)

### Requirements

**The MIDI skill**

- R1. "MIDI" is a new skill in the Electronic group (after Samples), with the 5-pin connector icon, usable everywhere skills are (sign-up, Skills page, needs, "What did you add?").

**What a version may carry**

- R2. A version may carry, besides its audio mix, any number of MIDI files (`.mid`/`.midi`) and plain-text files (`.txt`).
- R3. Every version needs an audio mix, except as R4 and R5 allow. Version 1 (starting a project) always needs audio.
- R4. A version whose added parts include MIDI may have MIDI files and no audio.
- R5. A version whose added parts include Lyrics may have text files and no audio.
- R6. Files are checked by their contents as #51 does for audio, and have their own sensible size limits.

**Showing them**

- R7. Each MIDI file on a version is shown as a read-only piano roll (notes over time, readable at phone width) with a Download button and its file name.
- R8. Each text file is shown as readable text on the version card (collapsed when long) with a Download button.
- R9. A version with no audio shows no Play button and is skipped by the mixer, with a short note saying why.

**Uploading them**

- R10. New Project (attachments only, since v1 needs audio) and Contribute let the sender add MIDI and text files, with the same progress, retry and limits as audio uploads.

### Acceptance Examples

- AE1. Covers R2, R7. A contributor sends a mix plus the MIDI of their bass line; the version card shows Play for the mix and a piano roll with Download for the MIDI.
- AE2. Covers R4, R9. A contributor whose added part is MIDI sends only a `.mid` file; the version shows a piano roll, no Play button, and the mixer skips it.
- AE3. Covers R5, R8. A lyricist adding Lyrics sends only a `.txt`; the card shows the lyrics and a Download button.
- AE4. Covers R3. A contributor adding Bass without audio is told a mix is required.
- AE5. Covers R6. A renamed binary file sent as `.txt` or `.mid` is refused.

### Scope Boundaries

- No MIDI playback or synth; no editing of MIDI or text in the app.
- Sheet music and guitar tab formats are later work.
- MIDI-only and text-only versions never earn "Exquisite" (#16).

**Considered and not built**

- A separate attachments collection and upload API: it would duplicate presign, confirm, claim, delete protection and #51's limits (KTD1). Revisit only if attachments need a lifecycle recordings can't express.
- A cap on attachments per version or per request: R2 says any number, and #51's daily upload limit already bounds abuse (KTD5).
- Server-side MIDI parsing on confirm: the header check (KTD4) is enough to refuse renamed files (AE5), and an unparseable but well-headed file still downloads. Revisit if malformed MIDI shows up in practice.
- Text encodings other than UTF-8: modern editors save UTF-8 by default. Revisit if a lyricist's file is refused.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers #41 only; the rest is the current understanding, not a committed roadmap.

- Depends on #51 (upload hardening): extends its content checks and limits.
- #16 badge: these versions have no lossless audio and never qualify.

### Outstanding Questions

- Resolved in planning: storage shape for attachments (KTD1, KTD2), size limits per type (KTD3), and the piano-roll rendering approach (KTD7, KTD8).

---

## Planning Contract

**Product Contract preservation:** Product Contract unchanged. Requirements, Acceptance Examples, Key Decisions and Scope Boundaries are verbatim. Added a Problem Frame and a "Considered and not built" list, and answered the Deferred-to-Planning questions in place.

### Key Technical Decisions

- KTD1. **MIDI and text files are recordings with a `kind`.** The `Recording` model gains `kind` (`audio`, `midi`, `text`; absent means `audio` for existing rows), and `POST /api/recordings` accepts `kind`. Presign, S3 upload, confirm, ownership, the claim that marks a recording as used in a project, delete protection, playback URLs and #51's per-account limits then apply to every file without a second pipeline. A schema default does not apply to queries, so every filter or conditional update by kind treats a missing `kind` as audio (audio matches `audio` or absent). A new model was the alternative; it would duplicate all of that, against the repo's reuse-over-rewrite practice. The choice did not need a bake-off because only one option reuses #51's limits as they land. The kind list leaves room for later file types (issue #41).
- KTD2. **A version links its files through `attachments`, a list of recording ids on `Contribution`, separate from `recording`.** `recording` keeps meaning "the audio mix", so the mixer, Play, Download and the future #16 badge stay correct unchanged. `ContributionDto` gains `attachments: AttachmentDto[]` (id, kind, file name, size), present on the version list and on create responses. Attachment file names are shown to everyone, which differs from audio names (owner-only) because R7 shows the file name.
- KTD3. **Size limits: MIDI up to 1 MiB, text up to 100 KiB; audio stays 100 MiB.** Real MIDI parts are tens of KB and lyrics a few KB, so these are generous while keeping the client's parse and render cheap. Limits live beside `MAX_UPLOAD_BYTES` in `shared/src/recordings.ts`, are signed into the S3 POST policy per kind, and are re-checked on confirm.
- KTD4. **Content checks are two new rows in #51's shared sniffer (`shared/src/fileSniff.ts`), and confirm requires the sniffed kind to equal the recording's kind.** The browser and the server already call that one function on the first 4096 bytes (#51 KTD1), so the rules cannot drift.
  - MIDI row, kind `midi`: an `MThd` chunk of length at least 6, format 0 to 2, at least one track, then an `MTrk` chunk.
  - Text row, kind `text`, tried after every signature row: the head is UTF-8 (a leading BOM allowed, an incomplete character cut off at the end of the head tolerated) with no NUL or control characters other than tab, line feed and carriage return.
  - The server, not the browser, sets each file's content type: `audio/midi` or `text/plain; charset=utf-8`.

  Checking only the head matches #51 and stops renamed binaries (AE5). A file that is text for 4 KB and binary after would pass, but the card renders text through React, so the worst case is unreadable characters.
- KTD5. **The audio rule (R3, R4, R5) is one shared function, enforced by the server and mirrored by the client.** No audio is allowed only when the version has at least one attachment and every attachment's kind is allowed by its added parts (`midi` needs MIDI, `text` needs Lyrics). Otherwise the server answers 400 with one message naming the rule. `POST /api/projects` now requires `recordingId`. Note-only contributions end; existing versions without audio stay valid and viewable because the rule lives in the routes, not the schema. `attachmentIds` has no count limit of its own (R2). Each id must be the caller's own ready, unclaimed MIDI or text file, so the count is already bounded by #51's daily upload limit and its 48-hour sweep.
- KTD6. **Attachments are claimed one by one with the same conditional update as the mix, and only the ones this request claimed are released on failure.** A recording attached to another version of the same project carries the same `project` value, so a blanket release by project would detach it. Kind is checked during the claim: `recordingId` must be audio, `attachmentIds` must be MIDI or text.
- KTD7. **MIDI is parsed in the browser by a small hand-written Standard MIDI File reader, not a dependency.** The piano roll needs only the header's ticks-per-quarter, note on/off pairs and the time signature. The SMF format has been stable since 1991, and the client has no dependencies beyond React and the router. A pure parser is easy to test with byte fixtures built in the test. `midi-file` (MIT, no dependencies) is the fallback if the reader grows past that scope. Format 2 files and SMPTE timing are not drawn; those cards show "can't be drawn here" and keep Download.
- KTD8. **The piano roll is an SVG on a beat grid in a horizontally scrolling region.** x is ticks (fixed pixels per beat, bar lines from the time signature), so tempo changes do not distort notes. y spans only the pitches used. The region is fixed-height, so it stays readable at 390px. Notes and grid use the app's theme color variables, so the roll reads in both the light and dark schemes `client/src/index.css` defines. A visible summary line gives note count, bar count and pitch range, and doubles as the SVG's accessible name. No length in seconds is shown, so tempo is never needed. At most 10,000 notes are drawn; past that a line says so and points to Download, because a 1 MiB file can hold far more notes than a phone can lay out.
- KTD9. **Files are fetched lazily when a version card opens, through the existing playback-URL route.** `GET /api/recordings/:id/playback-url` authorizes attachments the same way as the mix: the owner always, others once a published version links it. Download reuses one save-from-URL helper extracted from the project page's mix download.
- KTD10. **`GET /api/recordings` lists audio only.** MIDI and text files never appear in My recordings or the mixer's "your recordings" list. An uploaded file that never joins a version is removed by #51's sweep 48 hours after confirm (#51 KTD6). The sweep treats every recording with no `project` as unused, whatever its kind, so attachments need no extra cleanup.

### High-Level Technical Design

Sending a contribution with a mix and one MIDI file:

```mermaid
sequenceDiagram
  participant B as Browser (Contribute page)
  participant API as Server
  participant S3 as S3
  B->>B: Check each file by content and size (KTD3, KTD4)
  loop each file: mix first, then attachments
    B->>API: POST /api/recordings {kind, size, name}
    API-->>B: presigned POST (policy pins type and size for that kind)
    B->>S3: upload bytes (progress)
    B->>API: POST /api/recordings/:id/confirm
    API->>S3: read stored bytes (#51), check by kind
    API-->>B: ready, or 422 refused
  end
  B->>API: POST /api/projects/:id/contributions {recordingId?, attachmentIds, skillsAdded}
  API->>API: audio rule (KTD5), claim mix and each attachment (KTD6)
  API-->>B: 201 version with attachments
```

The audio rule (KTD5):

| Audio mix sent | Attachments sent | Added parts | Result |
|---|---|---|---|
| yes | any | any | accepted |
| no | none | any | 400, a mix is required |
| no | MIDI only | include MIDI | accepted (AE2) |
| no | text only | include Lyrics | accepted (AE3) |
| no | MIDI and text | include MIDI and Lyrics | accepted |
| no | MIDI or text | missing the matching part | 400, a mix is required (AE4) |
| version 1 (new project) | any | n/a | audio required always |

### Assumptions

- A1. #51 lands as its plan (`docs/plans/2026-12-06-0654-fix-upload-hardening-plan.md`) describes: the shared sniffer and its head-size constant (KTD1), the ranged head read on confirm with the sniffed `format` stored (U3), the `usage` collection reserved per upload request and per publish (KTD3, KTD4), the async `checkAudioFile` (U2), the `sweepAt` sweep (KTD6), and Contribute's in-flight Send guard (KTD9). If the merged code differs, U2 to U6 extend what merged and keep these decisions' intent.
- A2. Each MIDI or text file counts as one upload toward #51's daily 50, because each is one `POST /api/recordings`. A version counts once toward the daily 20 whatever it carries.
- A3. The Play and mix Download buttons are hidden, not disabled, for every version without audio, including legacy versions. The note explains why (R9).
- A4. Text is shown as typed: whitespace preserved, wrapped, collapsed after about 12 lines with a "Show all" toggle.
- A5. Ending note-only contributions (KTD5) is intended by R3. The note field stays as an optional message on any version.

### Sequencing

U1 and U2 first. U3 needs U2. U4 needs U3. U5 needs U3. U6 needs U4 and U5. U7 is independent. U8 needs U4 and U7.

### System-Wide Impact

- **Data:** two additive fields (`Recording.kind`, `Contribution.attachments`), no migration. Existing rows read as audio with no attachments. The seed's reset already releases any recording whose `project` points at a removed project, so attachments are covered (`server/src/models/seed.ts`).
- **API contract:** `CreateUploadRequest`, `RecordingDto`, `CreateProjectRequest`, `CreateContributionRequest` and `ContributionDto` change in `shared/src`. `recordingId` becomes required on project create, and note-only contributions are refused. `docs/api.md` documents both.
- **Teammates' code:** server tests that create projects or note-only contributions (`server/test/projects.test.ts`, `server/test/collaboration.test.ts`, `server/test/branchNeeds.test.ts`, `server/test/notes.test.ts`, `server/test/recordings.test.ts`) need a ready recording in their fixtures. Change only the fixture lines, through a shared helper.
- **#16 Exquisite badge:** it will key on `recordingId` and the mix's format, so MIDI-only and text-only versions never qualify without extra work here.
- **Infrastructure:** no S3, CORS, IAM or CSP change. New files use the same `pending/` and `audio/` prefixes, the IAM policy covers the whole bucket, and `connectSrc` already allows the bucket for `fetch`.

### Risks

- **#51's merged code differs from its plan (A1).** Mitigation: U2, U3 and U5 start by reading #51's merged sniffer, confirm route and pick check, and extend them in place. The stop condition covers a missing piece.
- **Hand-written MIDI reader mishandles real files** (running status, sysex, meta events). Mitigation: U7 tests each of those with byte fixtures, and the card falls back to "can't be drawn here" with Download on any parse error. The browser check uses real, human-made `.mid` files.
- **Fixture churn in shared tests.** Mitigation: one helper creates a ready recording, and call sites change only where they create a project or a contribution.

### Sources

- #51's plan: `docs/plans/2026-12-06-0654-fix-upload-hardening-plan.md` (sniffer KTD1, limits KTD3 and KTD4, sweep KTD6).
- Upload pipeline: `server/src/recordings/routes.ts`, `server/src/storage/s3.ts`, `client/src/recordings/upload.ts`.
- Claim and release: `claimRecording` and `releaseRecording` in `server/src/projects/routes.ts`.
- Adding a skill with its icon: commit `7a8bc22` (Samples), the pattern for U1.
- Race tests: `docs/solutions/best-practices/force-the-interleaving-in-mongo-race-tests.md` (U4's claim-versus-delete test).
- Browser check without S3: `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`.
- MIDI icon: https://thenounproject.com/icon/midi-5620393/ ("MIDI" by D. Das, collection "PC Hardware", https://thenounproject.com/browse/collection-icon/pc-hardware-185862/), preview https://static.thenounproject.com/png/midi-icon-5620393-512.png.

---

## Implementation Units

### U1. MIDI skill and its icon

- **Goal:** MIDI appears in the Electronic group after Samples, with the 5-pin connector icon and its credit.
- **Requirements:** R1.
- **Dependencies:** none.
- **Files:** `shared/src/vocabulary.ts`, `client/src/components/Icon.tsx`, `client/src/assets/icons/midi.png` (new), `client/src/assets/icons/credits.json`, `server/test/vocabulary.test.ts`, `client/src/components/SkillPicker.test.tsx`, `client/src/components/CreditsFooter.test.tsx`.
- **Approach:**
  1. Add `'MIDI'` to `SKILL_CATEGORIES.Electronic` after `'Samples'`, in no family.
  2. Download the Noun Project preview, resize it to the set's 128x128 RGBA PNG, and add a credits entry: `used_for: ["MIDI"]`, title "MIDI", creator "D. Das", the icon and collection URLs in Sources, license "CC BY 3.0". Confirm on the icon page that the free download is attribution-licensed, as the footer states for every icon.
  3. Map `MIDI` in `SKILL_ICONS`.
- **Patterns to follow:** commit `7a8bc22` (Samples) touched exactly these files.
- **Test scenarios:**
  - `SKILL_CATEGORIES.Electronic` equals Synth, Turntables, Samples, MIDI, and `matchingSkills(['MIDI'])` is only MIDI.
  - The skill picker lists MIDI after Samples in the Electronic group.
  - The existing per-skill icon and credit tests in `Icon.test.tsx` cover MIDI: it draws an icon and is credited exactly once.
  - The credits footer lists "MIDI by D. Das".
- **Verification:** MIDI is selectable on sign-up, the Skills page, needs and "What did you add?" with its icon.

### U2. Shared file kinds, limits, content checks and the audio rule

- **Goal:** one source for what a MIDI or text file is, how big it may be, and when a version may skip audio.
- **Requirements:** R3, R4, R5, R6.
- **Dependencies:** #51 merged.
- **Files:** `shared/src/fileSniff.ts`, `shared/src/recordings.ts`, `server/test/fileSniff.test.ts`, `server/test/fileKinds.test.ts` (new).
- **Approach:**
  1. Add the MIDI and text rows to the sniffer table (KTD4), with the text row tried last.
  2. In `shared/src/recordings.ts`, add the kind list, the per-kind limits (KTD3) and the server-chosen content types (KTD4).
  3. Add the audio-rule function (KTD5), taking added parts and attachment kinds as plain string lists so the file stays a leaf with erasable syntax only.
- **Patterns to follow:** #51's signature rows in `shared/src/fileSniff.ts`; `skillsMatch` and `remainingNeeds` in `shared/src/vocabulary.ts` (plain functions in a leaf, tested from the server suite because `shared` has no test runner).
- **Test scenarios:**
  - A minimal valid format-0 MIDI header with one `MTrk` sniffs as kind `midi`.
  - Covers AE5. A PNG header and a WAV header do not sniff as `midi` or `text`.
  - A truncated MIDI (only `MThd`, no `MTrk`) sniffs as null.
  - UTF-8 lyrics with accents, tabs, CRLF line ends and a leading BOM sniff as `text`.
  - A 4096-byte head that ends in the middle of a multi-byte character still sniffs as `text`.
  - Covers AE5. Bytes containing NUL, invalid UTF-8 sequences, or a UTF-16 file never sniff as `text`. A UTF-16LE file with a BOM (`FF FE`) may match #51's MP3 frame-sync row instead, and is still refused as an attachment because its kind is not `midi` or `text`.
  - Every existing audio row still returns `audio` (#51's tests unchanged).
  - Audio rule: each row of the decision table in High-Level Technical Design gives its result.
- **Verification:** both client and server import these rules; neither restates them.

### U3. Recordings of each kind on the server

- **Goal:** the recordings API accepts, checks and serves MIDI and text files under their own limits.
- **Requirements:** R2, R6.
- **Dependencies:** U2.
- **Files:** `server/src/recordings/recording.model.ts`, `server/src/recordings/routes.ts`, `server/src/storage/s3.ts`, `shared/src/recordings.ts` (DTO and request types), `server/test/recordings.test.ts`, `docs/api.md`.
- **Approach:**
  1. Add `kind` to the model and to `RecordingDto` (KTD1).
  2. On create, parse `kind` (default `audio`). For MIDI and text, ignore the browser's content type and use the server's (KTD4). Size validation and the policy's `content-length-range` take the kind's limit, so `presignUpload` gains a maximum-size input.
  3. On confirm, judge the stored object by its kind: size within the kind's limit, content type as issued, and #51's head sniff returning the same kind (KTD4). A refusal follows the existing reject path (422, `rejected`, pending object deleted), with a message naming the kind.
  4. `GET /recordings` returns audio only (KTD10).
  5. `canPlay` finds a published version whose `recording` is the id or whose `attachments` contain it (KTD9).
  6. Document `kind`, the limits and the refusal messages in `docs/api.md`.
- **Patterns to follow:** existing `parseCreateUpload`, `isAcceptableObject` and the reject path in `server/src/recordings/routes.ts`. S3 is mocked with `aws-sdk-client-mock` as in `server/test/recordings.test.ts`.
- **Test scenarios:**
  - Creating a MIDI upload returns a policy whose content type is `audio/midi` and whose size range ends at 1 MiB, whatever content type the client sent.
  - Creating a text upload of 100 KiB + 1 byte is refused with 400.
  - Confirming a MIDI upload whose stored bytes start with `MThd`…`MTrk` makes it ready with `kind: 'midi'`.
  - Covers AE5. Confirming a "MIDI" upload whose bytes are a PNG rejects it with 422 and deletes the pending object.
  - Covers AE5. Confirming a "text" upload containing NUL bytes rejects it with 422.
  - An audio upload still confirms as before, and a MIDI file sent as kind `audio` is refused because it sniffs as `midi`.
  - `GET /recordings` omits the caller's ready MIDI and text files.
  - Another user gets a playback URL for an attachment once a published version links it, and 404 before.
  - A recording with no stored `kind` is returned as `audio` and still appears in `GET /recordings`.
- **Verification:** uploads of each kind confirm or refuse by content and size, and the list stays audio-only.

### U4. Versions with attachments and the audio rule

- **Goal:** projects and contributions accept attachments, enforce the audio rule, and return each version's files.
- **Requirements:** R2, R3, R4, R5, R10.
- **Dependencies:** U3.
- **Files:** `server/src/models/contribution.model.ts`, `server/src/projects/routes.ts`, `shared/src/projects.ts`, `server/test/projects.test.ts`, `server/test/collaboration.test.ts`, `server/test/branchNeeds.test.ts`, `server/test/notes.test.ts`, `server/test/recordings.test.ts`, `server/test/models.test.ts`, `docs/api.md`, `CONCEPTS.md`.
- **Approach:**
  1. Add `attachments` (recording ids) to `Contribution`, and `AttachmentDto` plus the optional `attachments` field to `ContributionDto` (KTD2).
  2. Parse `attachmentIds` on project create and on contributions: unique valid ids (KTD5). Require `recordingId` on project create. Replace the "recording or note" check with the shared audio rule, judged after the claimed attachments' kinds are known (KTD5).
  3. Claim the mix and each attachment with kind checks, and release only what this request claimed when any later step fails (KTD6). Keep the existing compensation order.
  4. Load attachment metadata in one query per response, for the version list and for create responses.
  5. Update fixtures in the listed tests through one helper that inserts a ready recording directly into the database, because some suites run without storage. Rewrite the "supports note-only contributions" test to expect refusal.
  6. Document the rule and the new fields in `docs/api.md`. In `CONCEPTS.md`, widen Recording to any uploaded file with a kind, and say a version may carry MIDI and text attachments besides its mix.
- **Execution note:** write the claim-versus-delete race test with a forced interleaving, per `docs/solutions/best-practices/force-the-interleaving-in-mongo-race-tests.md`.
- **Patterns to follow:** `claimRecording` / `releaseRecording` and the try/compensate block in `POST /projects/:id/contributions`.
- **Test scenarios:**
  - Covers AE1. A contribution with a mix and one MIDI attachment returns 201 with `recordingId` set and one MIDI attachment carrying its file name.
  - Covers AE2. A contribution adding MIDI with only a MIDI attachment and no mix returns 201 and no `recordingId`.
  - Covers AE3. A contribution adding Lyrics with only a text attachment returns 201.
  - Covers AE4. A contribution adding Bass with only a MIDI attachment returns 400 with the mix-required message, and the attachment stays unclaimed.
  - A note-only contribution returns 400.
  - Creating a project without `recordingId` returns 400; creating one with a mix and a text attachment returns 201 and the version list shows the attachment on v1.
  - Passing an audio recording in `attachmentIds`, or a MIDI recording as `recordingId`, returns 409 and claims nothing.
  - Someone else's attachment id returns 404; an attachment already used by another version returns 409.
  - When the third of three attachments fails to claim, the first two are released, and an attachment of the same project linked to an earlier version keeps its link.
  - Deleting an attachment while a contribution claims it ends with either the version holding the file or the delete succeeding, never both (forced interleaving).
  - A ready recording with no stored `kind` can be claimed as `recordingId` and is refused in `attachmentIds`.
  - An attachment linked to a published version survives #51's sweep after its `sweepAt` passes: its object and document stay.
  - The version list returns attachments in the order sent, each with id, kind, name and size. Legacy versions return an empty list.
- **Verification:** the decision table in High-Level Technical Design holds end to end against the in-memory database.

### U5. Client upload for every kind, and one file picker

- **Goal:** the browser checks, uploads and confirms MIDI and text files with the same progress and retry as audio, through one reusable picker.
- **Requirements:** R6, R10.
- **Dependencies:** U3.
- **Files:** `client/src/recordings/upload.ts`, `client/src/api/client.ts`, `client/src/components/AttachmentPicker.tsx` (new), `client/src/components/attachmentPicker.css` (new), `client/src/recordings/upload.test.ts`, `client/src/components/AttachmentPicker.test.tsx` (new).
- **Approach:**
  1. Give the upload step a `kind` and send it on create. Audio keeps its measured duration; other kinds send none.
  2. Add an attachment check beside #51's async `checkAudioFile`: it sniffs the file's head as #51 does, requires kind `midi` or `text`, and applies that kind's limit. Its messages name the problem ("That isn't a MIDI file", "Text files must be plain UTF-8 text up to 100 KB").
  3. Add a sequential uploader for a list of files that reports which file and what percent, remembers each confirmed id, and resumes from the file that failed.
  4. Build `AttachmentPicker`: a labelled multi-file input accepting `.mid,.midi,.txt`, the picked files listed with kind, name and Remove, and per-file notices. Remove and the input are disabled while sending, as the pages' other controls are. Upload progress is announced through each page's existing status line. Both send pages use it.
  5. When the audio picker's check refuses a file that sniffs as `midi` or `text`, its message points to the MIDI and text picker.
- **Patterns to follow:** `saveTake`, `SaveError` and the resume model in `client/src/recordings/upload.ts`. `client/src/test/fakeApi.ts` for API fakes.
- **Test scenarios:**
  - A valid `.mid` passes the check as kind `midi`; a valid `.txt` passes as `text`.
  - Covers AE5. A PNG renamed `.mid` and a binary file renamed `.txt` are refused with their messages, before any request.
  - A 2 MiB MIDI file is refused as too large.
  - Uploading three files reports "file 2 of 3" progress. When file 2's confirm fails, a retry resumes at file 2's confirm, and file 1 is not uploaded again.
  - A 401 during an attachment upload surfaces as session expired with the resume point kept.
  - The picker adds several files at once, lists them, removes one, and shows a notice for a refused file without dropping the others.
- **Verification:** each kind uploads through the same steps as audio, and a failed run retries without re-uploading confirmed files.

### U6. Sending MIDI and text from Contribute and New Project

- **Goal:** both send pages let musicians attach files, and Contribute lets a MIDI or Lyrics part go without a mix.
- **Requirements:** R3, R4, R5, R10.
- **Dependencies:** U4, U5.
- **Files:** `client/src/projects/ContributePage.tsx`, `client/src/projects/contributePage.css`, `client/src/projects/NewProjectPage.tsx`, `client/src/projects/newProjectPage.css`, `client/src/projects/ContributePage.test.tsx`, `client/src/projects/NewProjectPage.test.tsx`.
- **Approach:**
  1. Contribute: add `AttachmentPicker` below the mix field. The "missing" hint and the Send button follow the shared audio rule (KTD5). The button reads "Send to <owner>" when there is no mix. The send uploads the mix, then each attachment, then creates the version with `attachmentIds`.
  2. Contribute: when the base version has no audio, the mixer area says so (R9).
  3. New Project: add `AttachmentPicker` to step 1 as optional; the track stays required (R3). The review step lists the files, and publish uploads them after the track and sends `attachmentIds`. The re-pick notice and leave prompt also mention files, since files are not kept in the draft.
- **Patterns to follow:** the existing `Send` / `Publish` state machines, the in-flight refs against double clicks (`publishing` in `NewProjectPage.tsx`, and the Send guard #51 adds to `ContributePage.tsx`), and step history in `NewProjectPage.tsx`.
- **Test scenarios:**
  - Covers AE2. With MIDI chosen under "What did you add?" and only a `.mid` attached, Send is enabled, and the request carries `attachmentIds` with no `recordingId`.
  - Covers AE3. With Lyrics chosen and only a `.txt`, Send is enabled.
  - Covers AE4. With Bass chosen and only a `.mid`, Send is disabled and the hint says a mix is required unless the added part is MIDI or Lyrics.
  - Covers AE1. A mix plus a `.mid` uploads both with progress for each and sends both ids.
  - After the version create fails, Retry sends again without re-uploading any confirmed file.
  - New Project: publishing with a track and two attachments uploads three files and sends `recordingId` plus both `attachmentIds`. Without a track, Next stays blocked as today.
  - New Project: after a refresh the draft returns and the notice asks to pick the audio and any files again.
  - Contribute on a base version with no audio shows the no-audio note in the mixer area.
- **Verification:** the AE1 to AE4 sends work against the fake API, and both pages keep progress, retry and double-click protection.

### U7. MIDI reader and piano roll

- **Goal:** a MIDI file's bytes become a read-only piano roll that reads well at 390px.
- **Requirements:** R7.
- **Dependencies:** none (U2's MIDI rule only gates uploads).
- **Files:** `client/src/midi/parseMidi.ts` (new), `client/src/midi/pianoRollLayout.ts` (new), `client/src/midi/PianoRoll.tsx` (new), `client/src/midi/pianoRoll.css` (new), `client/src/midi/parseMidi.test.ts` (new), `client/src/midi/pianoRollLayout.test.ts` (new), `client/src/midi/PianoRoll.test.tsx` (new).
- **Approach:**
  1. `parseMidi` returns ticks-per-quarter, notes (pitch, start tick, length, velocity, track) and the first time signature. It throws a typed error for malformed input, format 2, or SMPTE timing (KTD7).
  2. `pianoRollLayout` turns notes into rectangles, bar lines and a summary (note count, bar count, lowest and highest note name), capped at 10,000 notes (KTD8).
  3. `PianoRoll` renders the SVG inside a focusable, labelled, horizontally scrolling region of fixed height, with the summary as visible text and as the SVG's accessible name.
- **Execution note:** write the parser test-first from hand-built byte fixtures. The browser check uses real, human-made `.mid` files, never generated audio or media.
- **Patterns to follow:** pure logic plus a thin component, as in `client/src/projects/treeLayout.ts` with `VersionTree.tsx`.
- **Test scenarios:**
  - A format-0 file with three notes yields three notes with correct pitches, starts and lengths.
  - Running status (note-ons without repeated status bytes) parses the same as explicit status.
  - A note-on with velocity 0 ends a note like a note-off.
  - Sysex and meta events (tempo included) between notes are skipped without shifting note timing. A time-signature meta event is captured.
  - A format-1 file with a tempo track and two note tracks merges the notes and keeps their track.
  - A note with no note-off is closed at its track's end.
  - A truncated track, format 2 and SMPTE division throw the typed error.
  - Layout: the pitch range spans only the used notes, x positions scale with ticks, and bar lines follow a 3/4 time signature.
  - Layout: 12,000 notes produce 10,000 rectangles and a "showing the first 10,000" flag.
  - Component: renders one rectangle per drawn note, a focusable scroll region labelled with the file name, and the summary text, e.g. "3 notes · 1 bar · C4–E4".
- **Verification:** real MIDI files of a few KB to 1 MiB draw at 390px without horizontal page overflow.

### U8. Showing files on the version card, and versions without audio

- **Goal:** the open version shows each MIDI as a piano roll and each text file as readable lyrics, both downloadable, and a version without audio says why it has no Play.
- **Requirements:** R7, R8, R9.
- **Dependencies:** U4, U7.
- **Files:** `client/src/projects/VersionCard.tsx`, `client/src/projects/VersionAttachments.tsx` (new), `client/src/projects/ProjectPage.tsx`, `client/src/projects/projectPage.css`, `client/src/projects/format.ts`, `client/src/recordings/download.ts` (new), `client/src/projects/ProjectPage.test.tsx`, `client/src/projects/format.test.ts`.
- **Approach:**
  1. Move the project page's fetch-then-save download into `download.ts` and use it for the mix and for each attachment, saving under the attachment's file name (KTD9).
  2. `VersionAttachments` lists each attachment when the card opens. It fetches the bytes through `recordingUrl`, renders `PianoRoll` for MIDI or a collapsible text block for text (A4), and shows the name and a Download button whose accessible name includes the file name. A fetch or parse failure shows a short message and keeps Download.
  3. In `VersionCard`, hide Play and the mix Download when `recordingId` is null, and show a note from a `format.ts` helper: "MIDI only", "Lyrics only", "MIDI and lyrics", or "No recording yet" for legacy versions (A3).
  4. In `ProjectPage`, when the open version has no audio but the viewer's recordings are offered, the mixer says only their recordings will play (R9).
- **Patterns to follow:** the playback and message handling in `ProjectPage.tsx`, and the `ProjectSource` seam (`recordingUrl`) so the demo keeps working.
- **Test scenarios:**
  - Covers AE1. A version with a mix and a MIDI attachment shows Play, a piano roll after loading, the file name and Download.
  - Covers AE2. A MIDI-only version shows the piano roll, no Play button, and the "MIDI only" note. The mixer has no track for it.
  - Covers AE3. A text-only version shows the lyrics, and Download saves under the file's name.
  - Lyrics longer than about 12 lines start collapsed. "Show all" expands them and sets `aria-expanded`.
  - A MIDI file that fails to parse shows "can't be drawn here" and still offers Download.
  - A failed attachment fetch shows a message on that attachment only.
  - With two attachments, each Download button is found by its file name.
  - Downloading the mix still works after the helper moves.
  - `format.ts` gives the right no-audio note for each combination of attachment kinds, and "No recording yet" for none.
- **Verification:** at 390px the card shows the piano roll and lyrics without page overflow, and keyboard users can scroll the roll and toggle the lyrics.

---

## Verification Contract

| Gate | Command or check | Proves |
|---|---|---|
| Lint | `npm run lint` | no new lint errors |
| Types | `npm run typecheck` | shared, server and client agree on the changed DTOs |
| Tests | `npm test` (server and client vitest, in-memory MongoDB, mocked S3) | U1 to U8 test scenarios, AE1 to AE5 |
| Browser | `npm run dev` against a throwaway in-memory database, S3 stubbed or the dev bucket, per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` | AE1 to AE5 by hand, piano roll and lyrics at 390px width in light and dark schemes |

Never run anything against production: no Render, Atlas or production bucket. Browser checks use real, human-made MIDI and text files kept in the gitignored `.playwright-mcp/` folder.

---

## Definition of Done

- Every unit's test scenarios exist and pass, and `npm run lint`, `npm run typecheck` and `npm test` are clean.
- AE1 to AE5 have been seen working in the browser at desktop width and at 390px.
- `docs/api.md` and `CONCEPTS.md` describe kinds, attachments, limits and the audio rule.
- The MIDI icon is credited in `credits.json` and shows in the footer.
- No code, comment or test name mentions plan IDs (R, U, KTD, AE numbers).
- Teammates' tests changed only in fixture lines needed by the audio rule.
- Code from abandoned approaches is removed from the diff.
- One PR from `feat/midi-and-text-files` is open against `main`, built on #51's merge, and not merged until raburt3 asks.
