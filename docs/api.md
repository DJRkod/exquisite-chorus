# Exquisite Chorus API integration guide

This is the server contract for the project, feed and contribution screens. All paths are relative to the same-origin application. The frontend's `client/src/api/client.ts` already provides a generic `request<T>(method, path, body?)` helper and recording/auth helpers. The request and response types live in `shared/src/` and can be imported from `@exquisite-chorus/shared`.

## Common conventions

- Use JSON for API request bodies and the `ec.sid` session cookie (the browser handles the cookie; use same-origin credentials). Signup and login establish a session. The server rejects disallowed origins on writes.
- Except for logout, version approval/unapproval and version deletion (204 with no body), responses use `{ "message": "...", "data": ... }`. Errors use the same envelope with `data: null`. The client helper unwraps successful `data` and throws an `ApiError` for failures.
- Text limits (titles, display names, descriptions, notes) count characters as a person sees them, using `@exquisite-chorus/shared/text`: an emoji, a flag or an accented letter is one character, however many UTF-16 units it takes. A limit of N characters also allows at most 16 × N UTF-16 units, so one letter padded out with thousands of combining marks is refused. Text is trimmed, and text with nothing visible (only spaces, zero-width or other format characters such as U+200B or U+FEFF) counts as empty: a required field refuses it and an optional one stores nothing.
- IDs are strings containing 24 hexadecimal characters. A malformed project ID in a path returns 400 `Invalid project id`; the client shows it as a missing project, like a 404. Dates are ISO 8601 strings. Missing optional metadata is returned as `null`; names may be omitted if the related user is unavailable.
- `GET /api/health` and `GET /api/tags` are public. Project and recording routes require login.

## Endpoint reference

| Method and path | Input | Success data |
| --- | --- | --- |
| GET `/api/health` | None | 200, `{ db }` |
| POST `/api/auth/signup` | `SignUpRequest` | 201, `SignUpResponse` (`{ email }`), no session |
| POST `/api/auth/confirm-email` | `ConfirmEmailRequest` | 200, `PublicUser`, signed in |
| POST `/api/auth/resend-confirmation` | `ResendConfirmationRequest` | 200, `null` |
| POST `/api/auth/login` | `SignInRequest` | 200, `PublicUser` |
| POST `/api/auth/logout` | No body | 204, empty |
| GET `/api/auth/me` | None | 200, `PublicUser`, or `null` when signed out |
| PATCH `/api/auth/me` | `UpdateSkillsRequest` (signed in) | 200, updated `PublicUser` |
| GET `/api/tags` | None | 200, `TagOptionsDto` |
| POST `/api/recordings` | `CreateUploadRequest` | 201, `CreateUploadResponse` |
| POST `/api/recordings/:id/confirm` | `ConfirmUploadRequest` | 200, `RecordingDto` |
| GET `/api/recordings` | Optional `mine=true` (accepted, no effect) | 200, `RecordingDto[]` (up to 100 of the caller's own ready audio recordings) |
| GET `/api/recordings/:id/playback-url` | None (owner, or a published version's stem, finished mix, full mix or attachment) | 200, `PlaybackUrlResponse` |
| DELETE `/api/recordings/:id` | No body, owner only | 204, empty |
| POST `/api/projects` | `CreateProjectRequest` (version 1's stems) | 201, `ProjectDto` |
| GET `/api/projects` | Optional filters below | 200, `ProjectDto[]` |
| GET `/api/projects/:id` | Project ID | 200, `ProjectDto` |
| PATCH `/api/projects/:id` | `UpdateProjectRequest` (owner only) | 200, `ProjectDto` |
| GET `/api/projects/:id/contributions` | Project ID | 200, `ContributionDto[]`, newest first |
| GET `/api/contributions?mine=true` | `mine=true` is required | 200, `MyContributionDto[]`, newest first |
| POST `/api/projects/:id/contributions` | `CreateContributionRequest` (choices for the base version's stems, new stems) | 201, `ContributionDto` |
| PUT `/api/projects/:id/contributions/:version/needs` | `UpdateVersionNeedsRequest`, the version's author only | 200, `ContributionDto` |
| PUT `/api/projects/:id/contributions/:version/stems` | `EditStemsRequest`, the version's author only | 200, `ContributionDto` |
| PUT `/api/projects/:id/contributions/:version/balance` | `UpdateBalanceRequest`, the version's author only | 200, `ContributionDto` |
| PUT `/api/projects/:id/contributions/:version/finished-mix` | `FinishedMixRequest`, the version's author only | 200, `ContributionDto` |
| DELETE `/api/projects/:id/contributions/:version/finished-mix` | No body, the version's author only | 200, `ContributionDto` |
| PUT `/api/projects/:id/contributions/:version/approval` | No body, owner only | 204, empty |
| DELETE `/api/projects/:id/contributions/:version/approval` | No body, owner only | 204, empty |
| DELETE `/api/projects/:id/contributions/:version` | No body, the version's author only | 204, empty |
| DELETE `/api/projects/:id` | No body, owner only | 204, empty |
| GET `/api/limits/publish` | None (signed in) | 200, `DailyAllowanceDto` |

### Authentication and picker options

Signup accepts `email`, `password` (8–128 characters), `displayName` (1–50 characters) and optional `skills` (array from the vocabulary). Login accepts `email` and `password`. `PublicUser` returns `id`, `email`, `displayName` and `skills`.

An account must confirm its email address before it can be used. The messages below are exported from `@exquisite-chorus/shared/messages`, so the client can tell the answers apart by status and message.

- **Sign-up** creates the account unconfirmed, emails a link to `<APP_URL>/confirm-email?token=<token>`, and answers 201 `CHECK_YOUR_EMAIL` with `{ email }`. It does not sign in. Signing up with the address of an unconfirmed account replaces that account (only the new link works); a confirmed address gets 409 `An account with that email already exists`. If the email can't be sent, the account still exists and the answer is still 201, so the person can ask for a new link. Sign-up is limited to 30 attempts per 15 minutes per IP.
- **Confirm** (`POST /api/auth/confirm-email` with `{ token, password }`): the right password confirms the account and signs in (200, `PublicUser`, new session cookie). A wrong password, an unknown or replaced token, or a malformed body gets 400 `CONFIRM_LINK_INVALID`; a link already used 409 `CONFIRM_LINK_USED`; a link more than 24 hours old 410 `CONFIRM_LINK_EXPIRED`. Opening the link only shows the page; nothing is confirmed until the password is sent. Wrong attempts are limited to 10 per link and 30 per IP in 15 minutes (429).
- **Resend** (`POST /api/auth/resend-confirmation` with `{ email }`, or `{ token }` from an earlier link) sends a new link to the account's own address, and earlier links stop working. It answers 200 `CONFIRMATION_RESENT` whether or not anything was sent, so it never reveals whether an address has an account. An account gets at most one email a minute, whether asked for by sign-up or resend. One IP causes at most 20 confirmation emails per 15 minutes across sign-up and resend together; past that, both still answer as usual but send nothing. It is limited to 5 per 15 minutes per IP and address (or link) and 20 per 15 minutes per IP (429). A body with neither field gets 400.
- **Email allowance**: the app sends at most 100 confirmation emails per UTC day and 3,000 per UTC month (Resend's free plan), counted in the `mailcounts` collection. Once either is used up, sign-up and resend answer 503 `MAIL_QUOTA_REACHED` before changing anything, so no account is created and existing links keep working. The checks never reveal whether an address has an account.
- **Login** to an unconfirmed account answers 403 `EMAIL_NOT_CONFIRMED` whether or not the password was right. An unknown address or a wrong password for a confirmed account still gets 401. A session never belongs to an unconfirmed account, and musician search and saving friends leave unconfirmed accounts out.

Accounts created before email confirmation existed count as confirmed.

`GET /api/auth/me` answers 200 whether or not anyone is signed in: `data` is the signed-in `PublicUser`, or `null` with the message `Not signed in` when there is no session or its account no longer exists. It is asked on every page load, so a signed-out visitor is a normal answer rather than an error. Every data route still answers 401 when signed out.

`PATCH /api/auth/me` replaces the signed-in user's skills with `{ "skills": [...] }`: a nonempty array of vocabulary skills, duplicates removed. An empty list, a non-array or an unknown skill returns 400; signed out returns 401. Other profile fields cannot be changed here.

`GET /api/tags` returns `skills`, `genres`, `moods`, `musicalKeys`, `bpmMin` and `bpmMax`. Use these values in pickers instead of guessing spelling. Alternatively import the runtime vocabulary from `@exquisite-chorus/shared/vocabulary`.

### Audio, MIDI and text upload (before project or contribution submission)

Every uploaded file is a recording with a `kind`: `audio` (a stem, a finished mix, or the full mix of a version made before stems), `midi` (a Standard MIDI File, `.mid`/`.midi`) or `text` (plain UTF-8 text such as lyrics, `.txt`). They all go through the steps below. `RecordingDto.kind` reports it; recordings stored before kinds existed are `audio`.

1. `POST /api/recordings` with `{ "contentType": "audio/mp4", "size": 1000 }` (use the actual file's MIME type and byte count). Accepted types begin with `audio/`, and size must be between one byte and 100 MiB (100 * 1024 * 1024 bytes). For a MIDI or text file send `{ "kind": "midi", "size": 2000 }` or `{ "kind": "text", "size": 2000 }`: the server ignores any `contentType` and signs the upload as `audio/midi` or `text/plain; charset=utf-8`, and the size limit is 1 MiB for MIDI and 100 KiB for text. An unknown `kind` or a size over the kind's limit returns 400. The stored type decides whether a version's audio counts as lossless (see Exquisite versions below). ALAC and AAC files share `audio/mp4` and `audio/x-m4a`, so when an MP4 file holds ALAC, declare it as `audio/mp4;codecs=alac`; the app's upload pages read the file to do this.
2. Read `recordingId`, `url` and `fields` from the response. Build `FormData` with every returned field, then append the file under `file` **last**. Send a direct POST to the provided S3 `url`. Do not send this multipart body through the JSON API helper; do not manually set the multipart Content-Type. The presigned form expires after two minutes, so start the POST as soon as the response arrives. S3 checks the expiry when the POST starts, so an upload that starts in time may take longer to finish.
3. Only after S3 accepts the upload, `POST /api/recordings/:id/confirm` with `{}`, `{ "durationMs": 2000 }` or `{ "durationMs": 2000, "outline": "<344 characters>" }`. Duration is optional (1–1,800,000 milliseconds). `outline` is optional too: the loudness outline a waveform draws, 256 levels (one byte each, 0 for silence at or below -60 dBFS up to 255 at 0 dBFS) sent as exactly 344 base64 characters; the browser measures it when a file is picked. Anything else returns 400 `outline must be 344 base64 characters (256 levels)`. `RecordingDto.outline` returns it, or `null` when none was sent. A successful response has `status: "ready"`. Confirm checks the stored file's first bytes as well as its size and type: anything that isn't WAV, AIFF, FLAC, CAF, Ogg, WebM, MP4/M4A or MP3 audio is rejected with 422, whatever its declared type. A MIDI upload must start with a MIDI header (`MThd`, format 0 to 2, at least one track) followed by a track chunk (`MTrk`); a text upload must be UTF-8 (a leading byte order mark is fine) with no control characters other than tab, line feed and carriage return. Each kind must match what was asked for, so a MIDI file sent as `audio` is refused, and the 422 message names the kind ("Upload must be a MIDI file from 1 byte to 1 MB", "Upload must be plain UTF-8 text from 1 byte to 100 KB"). Duration and outline are kept only for audio, and confirming an already-ready recording again changes neither.
4. Pass that `recordingId` to project creation or contribution submission, as a stem, an edit, a finished mix or an attachment. Each recording may be attached only once and must belong to the submitting user. An unused upload does not last: one never confirmed is removed an hour after the upload request, and a ready recording no version uses is removed 48 hours after confirm (or after a failed project or contribution let it go). The owner's own copy of such a recording carries `deleteAfter`, the ISO 8601 time after which it may be removed. It is absent once a version uses the recording, and on recordings uploaded before this cleanup existed, which are kept.
5. For playback or download, request `GET /api/recordings/:id/playback-url`. Use the returned `url` (expires in one hour; `expiresAt` is included). Request a fresh URL when it expires. Do not store or expose permanent S3 object keys. The owner can always play their own recording. Anyone else can play it only once a published version uses it as one of its stems, its finished mix, its full mix (a version made before stems) or one of its attachments (its version number is at most the project's `currentVersion`; a stem several versions play is judged by the earliest of them); otherwise the answer is 404 "Recording not found", the same as for a recording that does not exist.
6. `GET /api/recordings` lists only the caller's own ready audio recordings, newest first. MIDI and text files never appear here; they show only on the version they were sent with. Recordings that are not yet in a project are private to their owner.
7. To delete a recording, its owner sends `DELETE /api/recordings/:id`. This removes the audio from S3 and the recording from the list, and can't be undone. `RecordingDto.inProject` is `true` while a project version uses the recording; deleting such a recording returns 409 "Used in a project". Someone else's recording, an unfinished upload or an already-deleted recording returns 404. If the S3 delete fails, the server returns 500 and the recording stays hidden; repeating the request finishes the delete.

### Daily limits

Each account may make at most 50 upload requests (`POST /api/recordings`) and publish at most 20 new projects and new versions combined (`POST /api/projects` plus `POST /api/projects/:id/contributions`) in any rolling 24 hours. Going over answers 429 with a message that names the limit and the wait ("You can upload again in about 3 hours."), and a `Retry-After` header in seconds. Nothing already uploaded is lost: a recording uploaded for a refused publish stays ready to send once the wait is over. Every upload request counts, even one whose upload is never finished. A publish that fails for any other reason (400, 404, 409) does not count.

`GET /api/limits/publish` reports what is left of the publish limit without using any: `{ "limit": 20, "remaining": 15, "message": null }`. When `remaining` is 0, `message` is the same text a refused publish would carry. Check it before a long upload, so the user hears about the limit straight away; the publish itself still enforces it.

### Create a project

`POST /api/projects`

```json
{
  "title": "Guitar riff",
  "description": "Looking for a drummer",
  "stems": [
    { "recordingId": "<confirmed audio recording id>", "labels": ["Guitar"], "name": "Rhythm" }
  ],
  "balance": [{ "recordingId": "<the stem's recording id>", "volume": 0.8, "muted": false }],
  "genres": ["Rock", "Indie"],
  "moods": ["Driving"],
  "musicalKey": "G major",
  "bpm": 120,
  "needs": ["Drums"],
  "effects": "Heavy"
}
```

Required: title (1–140 characters), at least one valid skill in `needs`, and `stems`, version 1's tracks: a nonempty list of confirmed audio recordings, each with `labels` (the parts it plays, from the vocabulary but never Production, Mixing or Mastering) and an optional `name` (up to 60 characters). A request without `stems` (a page from before stems sent one `recordingId`) returns 400 `STEMS_OUT_OF_DATE`, and an empty list returns 400 `A new project needs its original track: upload it first`. Every stem is bounced from the song's first beat. Optional: `balance`, the stems' starting levels (see Save a balance; a stem left out plays at full volume), `finishedMix` (see Finished mix), `attachmentIds`, MIDI and text recordings to attach to version 1 (see Submit a contribution for the rules each must meet); description (up to 2000 characters), BPM (integer 20–400), `genres` and `moods` (arrays of vocabulary values, any length; duplicates are removed), `genreNote` and `moodNote` (up to 40 characters, only when the matching list includes `Other`), musicalKey, and the contribution levels `postProcessing`, `effects` and `ai` (see Contribution levels below), which are stored on version 1 rather than on the project. Owner is taken from the session, not the request body. Creation also creates version 1 of the history, and `needs` and `needNotes` become version 1's needs. Version 1's added parts are its stems' labels (plus its finished mix's tags), so it lists its parts like any other version; each stem's credit goes to the owner. The project is marked `stems: true`.

`ProjectDto` includes `id`, `ownerId`, optional `ownerDisplayName`, `title`, `description`, `bpm`, `musicalKey`, `genres`, `genreNote`, `moods`, `moodNote`, `needs`, `needNotes`, `status`, `stems`, `currentVersion`, `createdAt`, `updatedAt`, on the matched feed and the full list of open projects `matchedVersions` (always `[]` on the viewer's own projects; absent with `mine=true`), and on every `GET /api/projects` list `exquisiteVersions`. `stems` is `true` for a project started with stems and absent on one made before stems; it gates nothing, since every project takes new versions and a version made before stems plays its full mix as its one stem (see Open a project). `genres` and `moods` are always arrays, empty when the owner picked none; a project saved before they were lists returns its single genre or mood as a one-item array.

The project's `needs` is a summary the server keeps: everything any published version still needs, in vocabulary order, empty when no version needs anything. `needNotes` describes its Other entries as the lowest-numbered version describes them. No request sets the summary directly; it follows each version's needs (see Version needs below).

### Browse and filter projects

`GET /api/projects` returns up to 50 open projects, most recently updated first. There is no pagination in this implementation. Supported filters (combine using `URLSearchParams`):

| Parameter | Meaning |
| --- | --- |
| `matched=true` | Open projects where any version needs at least one of the session user's skills, excluding their own projects. Each project carries `matchedVersions`: the published version numbers, ascending, whose needs fit the user's skills (instrument families count), or `[]` for a project with no versions |
| `mine=true` | The session user's own projects, including closed ones |
| `genre` | One genre from vocabulary; matches projects whose `genres` include it |
| `mood` | One mood from vocabulary; matches projects whose `moods` include it |
| `musicalKey` | Exact key from vocabulary |
| `bpm` | Exact integer BPM |
| `need` | One requested skill; when matched is true, both conditions must hold |

Every list response gives each project `exquisiteVersions`: the published version numbers, ascending, that are Exquisite right now, or `[]`. `GET /api/projects/:id` leaves it out.

`mine` and `matched` cannot both be true. Boolean values must be `true` or `false`. For example, `/api/projects?matched=true&genre=Rock&need=Drums`.

### Open a project and show version history

`GET /api/contributions?mine=true` lists the signed-in user's own versions on other people's projects: version 2 and up, published versions only, newest first, up to 50. Each entry is a `ContributionDto` plus `projectTitle` and `projectOwnerDisplayName`. Versions on the caller's own projects are left out. Without `mine=true` (or with any other value) it returns 400; signed out it returns 401. `mine` on `GET /api/recordings` accepts `true` or `false` and returns 400 for anything else; either way the list holds only the caller's recordings.

Fetch `GET /api/projects/:id` for the metadata, and `GET /api/projects/:id/contributions` for the versions. `ContributionDto` includes `id`, `projectId`, `contributorId`, optional `contributorDisplayName`, `version`, `note`, `recordingId`, `createdAt`, and optional `parentVersion`, `approved`, `skillsAdded`, `postProcessing`, `effects`, `ai`, `needs`, `needNotes`, `stems`, `finishedMix`, `losslessAudio` and `attachments`. `stems` is every stem the version plays, in order (kept from the version it built on, edited, or new), each a `StemDto`: `recordingId`, `labels`, `name` (or `null`), `playerId` and `playerDisplayName` (who played it; an edit keeps the original player), `addedIn` (the number of the version that uploaded the recording), `edits` (each `{ editorId, editorDisplayName, tags }`, first to latest, empty for an original take), `replaces` (the recording an edit replaced, or `null`), `volume` (0 to 1), `muted`, and on lists `contentType`, `durationMs` and `outline` (the file's loudness outline, or `null`). A version made before stems, until its author changes it, plays its stored full mix (`recordingId`) as its one stem: `fromMix: true` (absent on every other stem, whatever its name; it stays on the stem wherever it is kept, relabelled or stored), `name` `"Full mix"`, `labels` the parts it lists in `skillsAdded` without Production, Mixing or Mastering (or `["Other instrument"]` when none remain), its author as player, `addedIn` its own number, full volume. This is worked out on every read and nothing is stored, so old projects need no conversion. A version made before stems with no mix (only MIDI or text files) plays no stems. The first change its author makes (Edit stems, a balance, a finished mix) stores its stems and drops `recordingId`, which is `null` on every version that stores stems. `finishedMix` is `{ recordingId, tags, contentType, durationMs, outline }` or `null`. Version 1 of a stems project lists its stems like any other version. `attachments` lists the version's MIDI and text files in the order sent, each an `AttachmentDto` with `id` (a recording id: fetch the file through its playback URL), `kind` (`midi` or `text`), `name` (the uploaded file's name, shown to everyone, unlike an audio mix's) and `size`; it is present on this list and on the create response, and empty when there are none. `losslessAudio` is present on this list and on the balance and finished-mix responses: for a stems version `true` when every stem it plays, and its finished mix if it has one, has a lossless declared type; `false` otherwise, including for versions with no audio. `needs` and `needNotes` (the version's own needs, see Version needs below) are present on this list and on the create and needs-edit responses, and left out of `GET /api/contributions?mine=true`. The three levels are `null` when the sender did not state them, including on versions saved before they existed. History is newest numbered version first. Version 1 has a null parent; each later version references an older version of the same project. Legacy entries without metadata may be treated as linear (`version - 1`), unapproved, with no skills recorded. `currentVersion` is the highest version number ever published, not a canonical or approved mix; that version may since have been deleted (see Delete a version), and numbers are never reused. The version tree may open on the newest approved version or the original if none are approved. Play a version by fetching a playback URL for each stem (and its finished mix, which plays first when present, with the stems one switch away) and playing the stems together at their saved `volume` and `muted`. A version that carries only MIDI or text files plays the stems it kept; older note-only versions have no audio.

### Submit a contribution

`POST /api/projects/:id/contributions`

```json
{
  "baseVersion": 1,
  "baseStems": [
    { "recordingId": "<a stem version 1 plays>", "action": "keep" },
    { "recordingId": "<another stem it plays>", "action": "leaveOut" },
    { "recordingId": "<a third stem it plays>", "action": "replace", "with": "<new confirmed recording id>", "tags": ["Mixing"] }
  ],
  "newStems": [
    { "recordingId": "<new confirmed recording id>", "labels": ["Drums"], "name": "Kit" }
  ],
  "balance": [{ "recordingId": "<a stem the new version plays>", "volume": 0.7, "muted": false }],
  "finishedMix": { "recordingId": "<new confirmed recording id>", "tags": ["Mastering"] },
  "attachmentIds": ["<confirmed MIDI or text recording id>"],
  "note": "Added drums",
  "needs": ["Bass"],
  "needNotes": {},
  "postProcessing": "Lightly Corrected",
  "effects": "Light"
}
```

A version is a set of stems, each one track bounced from the song's first beat, and it plays every stem along its line together. A new version is built from the stems its base version plays.

Supply the version the musician actually listened to as `baseVersion` (positive integer). Any existing published version in this project can be the parent, including an older one. A parent above `currentVersion` returns 404 `Base version not found`. A parent that was published but has since been deleted, or is being deleted while this request runs, returns 409 `The version you built on was deleted. Go back and choose another version to build on.` (`BASE_VERSION_DELETED` in `@exquisite-chorus/shared/messages`), and the request's files are let go; this is not worth retrying as is. If omitted, `currentVersion` is used.

`baseStems` must hold exactly one choice for every stem the base version plays, each naming the stem by `recordingId`:

- `keep` plays the stem in the new version as it is, with the base version's level.
- `leaveOut` drops it from the new version only. The base version and its other children keep the stem, and leaving it out does not bring back the need it filled.
- `replace` swaps it for an edit: `with` is a new confirmed audio recording and `tags` says what was done to the stem (one or more parts, such as `Mixing`, `Production` or `Mastering`; never empty). The edit keeps the stem's labels, name and original player, and records the sender as its editor with those tags. An edit of an edit keeps the whole chain of editors, first to latest.

`newStems` (optional) are new tracks: each a new confirmed audio recording with `labels`, one or more parts from the vocabulary, and an optional `name` (up to 60 characters). A stem's labels say what it plays, so they may never be Production, Mixing or Mastering. New stems are credited to the sender and start at full volume. Neither a new stem nor an edit may reuse a recording already in the list. `finishedMix` (optional) is one more confirmed audio recording with `tags` for the work it shows; see Finished mix. `attachmentIds` are optional MIDI and text recordings, in the order sent. A note (up to 500 characters) is optional on any version. Every file must be the caller's own (404 `Recording not found` otherwise), confirmed (409 `Confirm the upload before submitting it`), not used by another version (409 `Recording already attached to a project`), and of the right kind: stems, edits and finished mixes must be audio and attachments MIDI or text (409 otherwise). If any file cannot be claimed, the ones this request already claimed are let go.

`balance` (optional) lists levels, `{ recordingId, volume, muted }` with `volume` from 0 to 1, for any of the stems the new version plays; see Save a balance. A stem it leaves out keeps the level it had in the base version, and a new stem starts at full volume. A finished mix is never carried over from the base version: it belongs to the version that attached it, so a new version has one only if it sends its own.

Every new version must upload at least one file: a new stem, an edit, a finished mix, or a MIDI or text file. A send of only keeps and leave-outs gets 400 `NEEDS_A_FILE`. In-app, a version's author refines its balance afterwards instead (see Save a balance).

What the version adds (`skillsAdded`) is worked out from what it uploads and cannot be sent: the labels of its new stems, the latest tags on each of its edits, and its finished mix's tags, each part once in the order first seen. MIDI and Lyrics count as added parts only when the version uploads no audio, one for each MIDI or text file kind it attaches. Needs are filled from these parts by the existing rule (see Version needs). `needs` (a possibly empty skill list) and `needNotes` set only the new version's needs and never change any other version. Omit `needs` to start from the base version's needs minus the ones the added parts fill; omit `needNotes` to keep the base version's descriptions of the needs that stay. New versions are unapproved, and the server assigns their version number and parent. The contribution levels are optional, as below.

Refusals, each with the shared constant in `@exquisite-chorus/shared/messages` that carries the exact text:

| Status | Message | Constant | When |
| --- | --- | --- | --- |
| 400 | `This page is out of date. Reload it and send again.` | `STEMS_OUT_OF_DATE` | The request has no `baseStems` (a page from before stems), a choice names a stem the base version does not play or names one twice, a base stem has no choice, a recording id repeats, or a `balance` entry names a stem the new version does not play or repeats one |
| 409 | `This page is out of date. Reload it and send again.` | `STEMS_OUT_OF_DATE` | The base version's author changed its stems (Edit stems) while this version was being sent; the version is not created |
| 400 | `A new version needs at least one file: a stem, an edited stem, a finished mix, or a MIDI or text file.` | `NEEDS_A_FILE` | Nothing is uploaded |
| 400 | `Pick what each stem plays.` | `STEM_NEEDS_PART` | A new stem has no labels |
| 400 | `Production, Mixing and Mastering describe work on other stems. Pick what this stem plays.` | `STEM_STUDIO_LABEL` | A new stem is labelled Production, Mixing or Mastering |
| 400 | `Say what you did, for example Mixing or Mastering.` | `EDIT_NEEDS_TAG` | A `replace` has no tags, or a `finishedMix` has none |
| 409 | `The version you built on was deleted. Go back and choose another version to build on.` | `BASE_VERSION_DELETED` | The base version is gone |
| 409 | `Someone sent a version at the same moment. Send again to add yours.` | `SENT_AT_SAME_MOMENT` | Another version took the next number first |

A body that is malformed (a list that is not a list, an unknown part, a `volume` outside 0 to 1, a non-boolean `muted`) returns 400 with a message naming the field. Other refusals are 404 `Project not found` and 409 `This project is closed`.

Successful submission increments `currentVersion`; reload the project and feed. When another version is sent at the same moment and takes the next number first, the later one gets 409 `SENT_AT_SAME_MOMENT` and its recordings are released, so sending the same request again (same recording ids and `baseVersion`) adds it as the next version without a new upload. Only the files a version uploads belong to it: the stems it keeps stay with the version that added them.

### Contribution levels

Both create routes accept three optional fields describing how the version being sent was made. Each takes one step name, exactly as spelled:

| Field | Steps, least to most |
| --- | --- |
| `postProcessing` | `Raw`, `Minimal`, `Lightly Corrected`, `Heavily Corrected`, `Fully Processed` |
| `effects` | `Raw`, `Light`, `Heavy`, `Full` |
| `ai` | `None`, `Minimal`, `Medium`, `Full` |

Omit a field to leave it not stated. An unknown step, a step from another scale, `null` or a non-string returns 400. The levels belong to that version and cannot be changed after it is sent; `PATCH /api/projects/:id` does not accept them. Reads return each one as a step name or `null`.

### Exquisite versions

A version is Exquisite when all of these hold: every stem it plays, and its finished mix if it has one, has a lossless declared type (a version made before stems: its full mix does) (`audio/wav`, `audio/x-wav`, `audio/wave`, `audio/vnd.wave`, `audio/flac`, `audio/x-flac`, `audio/aiff`, `audio/x-aiff`, or `audio/mp4` / `audio/x-m4a` with `codecs=alac`; case and spaces don't matter); its `postProcessing`, `effects` and `ai` are all stated and `ai` is `None`; and its project has a `musicalKey`, a `bpm`, at least one genre and at least one mood. Nothing is stored: the server works it out on every read, so clearing a tag removes the badge at once. Browser recordings (`audio/webm`, `audio/ogg`) never qualify. The rule is `isExquisite` in `@exquisite-chorus/shared/exquisite`; `losslessAudio` is that audio test, so one lossy stem, kept from an earlier version or not, keeps the whole version from being Exquisite. The project page runs the rule with `losslessAudio` and the page's current project.

### Save a balance

`PUT /api/projects/:id/contributions/:version/balance` with `{ "balance": [{ "recordingId": "<a stem the version plays>", "volume": 0.6, "muted": false }] }` saves the levels the version's stems play at for every listener. `volume` is from 0 to 1 and `muted` a boolean; a stem the list leaves out keeps its level. Only the version's author may call it: 403 `Only the author of this version can change its balance` for anyone else, the project owner included, and 404 for a missing project or an unpublished version (`Version not found`). A version made before stems balances its one full-mix stem, and saving stores its stems. If the version's stems changed since the request read them (an Edit stems at the same moment), it answers 409 `STEMS_OUT_OF_DATE` and changes nothing. An entry naming a stem the version does not play, or the same stem twice, returns 400 `STEMS_OUT_OF_DATE`; a malformed list returns 400 `balance must give each stem a volume from 0 to 1 and whether it is muted`. It works on closed projects too and answers 200 `Balance saved` with the updated `ContributionDto`, stems included. A listener's own changes in the mixer are never sent: they are theirs alone. A new version starts from its base version's saved levels and does not change them.

### Finished mix

A finished mix is an optional rendered file on a version, tagged with the work it shows (`Mixing`, `Production`, `Mastering`, or any other parts; at least one). When a version has one, it plays first and the stems are one switch away. It belongs only to the version that attached it, and is never carried to a version built on it.

It is attached by its author in one of three ways: as `finishedMix` in `POST /api/projects` or `POST /api/projects/:id/contributions` (see above); with `PUT /api/projects/:id/contributions/:version/finished-mix` and a body of `{ "recordingId": "<new confirmed audio recording id>", "tags": ["Mastering"] }`, which attaches one or replaces the current one; or removed with `DELETE /api/projects/:id/contributions/:version/finished-mix`, which takes no body. Both routes answer 200 with the updated `ContributionDto` (`Finished mix saved`, `Finished mix removed`), whose `skillsAdded` is worked out again with the new tags, keeping any part the version listed that its stems never explained (such as Mixing on a version made before stems). On a version made before stems, attaching one stores its stems. A replaced or removed mix is deleted for good. Only the version's author may do this: 403 `Only the author of this version can change its finished mix` for anyone else, so mastering someone else's version means sending a new version that keeps every stem and adds a finished mix. A missing project or version returns 404, a version whose stems changed at the same moment 409 `STEMS_OUT_OF_DATE`, a missing or empty `tags` list 400 `EDIT_NEEDS_TAG`, and a version being deleted 404 `Version not found`. The recording must be the caller's confirmed, unused audio recording, as for any file. They work on closed projects too.

### Edit a version's stems

`PUT /api/projects/:id/contributions/:version/stems` lets a version's author change the stems that version uploaded:

```json
{
  "stems": [
    { "recordingId": "<a stem the version uploaded>", "action": "keep", "labels": ["Guitar"], "name": "Riff" },
    {
      "recordingId": "<another>",
      "action": "replace",
      "with": [
        { "recordingId": "<confirmed audio recording>", "labels": ["Guitar"] },
        { "recordingId": "<confirmed audio recording>", "labels": ["Drums"], "name": "Kit" }
      ]
    }
  ],
  "newStems": [{ "recordingId": "<confirmed audio recording>", "labels": ["Percussion"], "name": "Shaker" }]
}
```

`stems` must name every stem the version uploaded (`addedIn` equal to its number; a version made before stems: its full-mix stem) exactly once. `keep` sets its `labels` (and `name`; leave `name` out to clear it), keeping its file, credit and level. `replace` swaps it, in place and at its level, for one or more confirmed, unused audio recordings of the caller's, each with `labels` and an optional `name`; each is the author's own take, except a single file replacing an edit, which keeps the original player and edit chain. `newStems` are added at the end at full volume, credited to the author. Stems the version kept from earlier versions belong to those versions and are not named. Labels follow the same rules as a send (from the vocabulary, never Production, Mixing or Mastering). Uploads count against the daily upload limit like any other.

Only that version changes. Versions already built on it keep playing exactly what they played, including a file the edit replaced; versions built afterwards start from the edited stems. The version's `skillsAdded` is worked out again from its stems (keeping any part it listed that its old stems never explained, such as Mixing), and its needs lose whatever the edit newly adds; a part the edit removes brings no need back. Other versions' needs do not change. A replaced file is deleted once no version plays it (at once when none does; otherwise when the last version playing it is deleted), and a replaced file its owner saved goes back to their saved recordings instead.

It answers 200 `Stems saved` with the updated `ContributionDto`, stems, needs and `losslessAudio` included, and works on closed projects too. 403 `Only the author of this version can change its stems` for anyone else, the project owner included; 404 for a missing project, an unpublished version or one being deleted; 400 `STEMS_OUT_OF_DATE` when `stems` misses one of the version's own stems, names a kept or unknown one, or repeats a recording; 400 `STEM_NEEDS_PART`, `STEM_STUDIO_LABEL`, or `Choose at least one file to replace this stem with.` (`REPLACE_NEEDS_FILE`) for a `replace` with no files; 409 `STEMS_OUT_OF_DATE` when the version's stems changed since the request read them. A failed request lets go of every file it claimed.

### Approve or unapprove a version

Send `PUT /api/projects/:id/contributions/:version/approval` to approve and `DELETE` to unapprove, with no request body. `:version` is the positive integer version number, not a contribution ID. Both return 204 with an empty body and are idempotent. Only the project owner may change approval (403 for other signed-in users). Multiple versions may be approved at once, including the original; approvals can also change on closed projects. All signed-in viewers can read approval flags in history. Approving a version does not change the currently selected version, remove other approvals, or update the highest published version number.

### Delete a version

Send `DELETE /api/projects/:id/contributions/:version` with no request body. Only the version's author may delete it (403 otherwise, the project owner included), and never version 1 (409): deleting the original means deleting the project (see Delete a project). A version above `currentVersion`, or one that no longer exists, returns 404 `Version not found`. While any other version is built on it, including one still being sent, the answer is 409 `Someone has built on this version, so it can’t be deleted.` (`BUILT_ON_VERSION` in `@exquisite-chorus/shared/messages`). Otherwise it returns 204 with an empty body: the version and the files it uploaded (its new stems and edits, its finished mix, its full mix if it is a version made before stems, and its MIDI and text attachments) are deleted for good. A stem it kept from an earlier version is deleted too only when no other version plays it any more (its own version replaced it with Edit stems); otherwise it stays, so no version ever loses a stem it plays. Each file is removed once, even if the version lists it twice, and the project's `needs` and the matched feed no longer count it. Approved versions and versions of closed projects can be deleted too. `currentVersion` does not go down, so a deleted number is never reused. If removing a file from storage fails, the version is still gone and the files stay hidden until the leftover sweep removes them; a delete that stopped partway finishes when it is sent again.

### Delete a project

Send `DELETE /api/projects/:id` with no request body. Only the owner may delete the project (403 otherwise); a project that does not exist returns 404 `Project not found`. It returns 204 with an empty body: the project, its original and every version anyone added, built on or not, approved or not, are deleted for good with every file any of them uploaded or plays (stems, edits, finished mixes, full mixes of versions made before stems, a stem Edit stems replaced that a later version still plays, and MIDI and text attachments), each removed once, though several versions may play the same stem. The project leaves the feed, its owner's list and each contributor's `GET /api/contributions?mine=true`. The project is closed first, so a version still being sent is refused (409 `This project is closed`) and its files are let go. If removing a file from storage fails, the project is still gone and the files stay hidden until the leftover sweep removes them. If the delete stops partway, the project stays closed and sending the delete again finishes it.

### Version needs

Every version has its own needs, set by its author, and the parts already in its mix: what its stems play and the work on its edits and finished mix, and, for a full-mix stem, the `skillsAdded` of every version on the line of the version that added it. Version 1 starts with the needs the owner chose when creating the project. A new version starts from its base version's needs, and each added part fills at most one of them: exact matches first across all parts, then instrument families (Saxophone fills Woodwinds), each time the first unfilled need in list order. The base version keeps its needs.

`PUT /api/projects/:id/contributions/:version/needs` with `{ "needs": ["Vocals", "Keys"], "needNotes": {} }` replaces one published version's needs. Only that version's contributor may call it (version 1's is the owner), so the owner gets 403 on someone else's version and nobody can change another person's version. `needs` may be empty. Omit `needNotes` to keep the descriptions of the needs that stay. It answers 404 for a missing project or an unpublished version and 400 for invalid skills or descriptions, and it works on closed projects too. The response is the updated `ContributionDto`, and the project's summary follows.

Versions saved before versions had needs have none stored. Reads derive them (version 1 takes the project's list, a later version applies the fill rule to its parent), and the first needs change on the project stores them. `npm run convert:needs` stores them for every project at once: it is a dry run by default that prints what each project would get, and writes only with `--apply`. Run it against production only with raburt3's go-ahead.

`npm run convert:dm87` is the same kind of one-off for the Dm87 demo project, made before stems: it converts it in place to stems (every version keeps its number, author, note, approval, parent and needs). It is a dry run by default and writes only with `--apply`; `--release-premixes` afterwards lets the old full mixes go. Run it against production only with raburt3's go-ahead (see `docs/setup.md`, section 7b).

`npm run backfill:outlines` adds a loudness outline to every ready audio recording uploaded before outlines existed, decoding each stored file with ffmpeg. It is a dry run by default that prints counts, writes only with `--apply`, and skips recordings that already have one, so it can be run again. raburt3 runs it against production (see `docs/setup.md`, section 7c).

### Edit, close or reopen

`PATCH /api/projects/:id` accepts one or more of `title`, `description`, `bpm`, `musicalKey`, `genres`, `moods`, `genreNote`, `moodNote`, `status`. Needs belong to each version, so `needs` and `needNotes` are refused with 400 like any other field it does not accept. Omit fields you are not changing. Set optional metadata fields to `null` to clear them. `genres` and `moods` replace the whole list; send `[]` or `null` to clear one. A list that no longer includes `Other` drops its description. Only the owner may edit. Set `status` to `closed` or `open`; closed projects are hidden from the general/matched feed and cannot accept contributions, but remain accessible by ID and in the owner's list. To delete a project, see Delete a project.

## Error handling

| Status | UI action |
| --- | --- |
| 400 | Display the server message and correct invalid fields or query parameters |
| 401 | Prompt for sign-in |
| 403 | Show permission denied (owner-only edits or disallowed origin); at login, `EMAIL_NOT_CONFIRMED` means offer a new confirmation link |
| 404 | Show missing project/recording/version; a recording not owned by the submitter also returns 404 on attachment |
| 409 | At confirm-email, `CONFIRM_LINK_USED`: link to sign-in. Elsewhere, offer to send again after a same-moment version, confirm unfinished uploads, or report a recording already attached/closed project, a version someone has built on (when deleting), a deleted base version (when sending), or stems that changed at the same moment (`STEMS_OUT_OF_DATE`); duplicate records may also return this status |
| 410 | Confirmation link expired: offer a new link for the same token |
| 415 | Send JSON for API writes |
| 422 | Recording upload rejected |
| 429 | Wait before retrying signup, login, confirm-email or resend-confirmation, or show the daily-limit message (see Daily limits) |
| 503 | Sign-up or resend while the day's confirmation emails are used up: show the message and try again tomorrow |
| 500 | Show a generic server error; do not expose internals |
| 503 | Audio storage not configured |

## Integration checks

Run `npm run typecheck`, `npm test`, `npm run build`, and `npm run lint` from the repo root (Node 24). `server/test/collaboration.test.ts` tests the API workflow using in-memory MongoDB, independent cookie sessions, fake S3 credentials and mocked S3 commands. It does not upload or play real audio.

Before the final demo, repeat the workflow in the browser against a configured development deployment: sign up as a guitarist and a drummer, upload a short test audio file, publish a project, discover and listen as the drummer, upload the amended mix, confirm the version history and skill handoff, then close the project as owner. Verify real S3 upload, confirmation, signed playback, CORS and session cookies. Do not use real credentials or production data in the automated tests.

Known MVP limits: baseVersion is optional at the API level; older note-only versions have no audio, and a version made before stems plays its full mix as one stem until its author splits it with Edit stems. Multi-document writes use conditional updates and compensating cleanup, not crash-atomic transactions. Playback URLs for files in published versions are available to every signed-in user; projects are collaborative, not private. A recording outside any published version plays only for its owner.
