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
| POST `/api/auth/signup` | `SignUpRequest` | 201, `PublicUser` |
| POST `/api/auth/login` | `SignInRequest` | 200, `PublicUser` |
| POST `/api/auth/logout` | No body | 204, empty |
| GET `/api/auth/me` | None | 200, `PublicUser`, or `null` when signed out |
| PATCH `/api/auth/me` | `UpdateSkillsRequest` (signed in) | 200, updated `PublicUser` |
| GET `/api/tags` | None | 200, `TagOptionsDto` |
| POST `/api/recordings` | `CreateUploadRequest` | 201, `CreateUploadResponse` |
| POST `/api/recordings/:id/confirm` | `ConfirmUploadRequest` | 200, `RecordingDto` |
| GET `/api/recordings` | Optional `mine=true` (accepted, no effect) | 200, `RecordingDto[]` (up to 100 of the caller's own ready audio recordings) |
| GET `/api/recordings/:id/playback-url` | None (owner, or a published version's mix or attachment) | 200, `PlaybackUrlResponse` |
| DELETE `/api/recordings/:id` | No body, owner only | 204, empty |
| POST `/api/projects` | `CreateProjectRequest` | 201, `ProjectDto` |
| GET `/api/projects` | Optional filters below | 200, `ProjectDto[]` |
| GET `/api/projects/:id` | Project ID | 200, `ProjectDto` |
| PATCH `/api/projects/:id` | `UpdateProjectRequest` (owner only) | 200, `ProjectDto` |
| GET `/api/projects/:id/contributions` | Project ID | 200, `ContributionDto[]`, newest first |
| GET `/api/contributions?mine=true` | `mine=true` is required | 200, `MyContributionDto[]`, newest first |
| POST `/api/projects/:id/contributions` | `CreateContributionRequest` | 201, `ContributionDto` |
| PUT `/api/projects/:id/contributions/:version/needs` | `UpdateVersionNeedsRequest`, the version's author only | 200, `ContributionDto` |
| PUT `/api/projects/:id/contributions/:version/approval` | No body, owner only | 204, empty |
| DELETE `/api/projects/:id/contributions/:version/approval` | No body, owner only | 204, empty |
| DELETE `/api/projects/:id/contributions/:version` | No body, the version's author only | 204, empty |
| DELETE `/api/projects/:id` | No body, owner only | 204, empty |
| GET `/api/limits/publish` | None (signed in) | 200, `DailyAllowanceDto` |

### Authentication and picker options

Signup accepts `email`, `password` (8–128 characters), `displayName` (1–50 characters) and optional `skills` (array from the vocabulary). Login accepts `email` and `password`. `PublicUser` returns `id`, `email`, `displayName` and `skills`.

`GET /api/auth/me` answers 200 whether or not anyone is signed in: `data` is the signed-in `PublicUser`, or `null` with the message `Not signed in` when there is no session or its account no longer exists. It is asked on every page load, so a signed-out visitor is a normal answer rather than an error. Every data route still answers 401 when signed out.

`PATCH /api/auth/me` replaces the signed-in user's skills with `{ "skills": [...] }`: a nonempty array of vocabulary skills, duplicates removed. An empty list, a non-array or an unknown skill returns 400; signed out returns 401. Other profile fields cannot be changed here.

`GET /api/tags` returns `skills`, `genres`, `moods`, `musicalKeys`, `bpmMin` and `bpmMax`. Use these values in pickers instead of guessing spelling. Alternatively import the runtime vocabulary from `@exquisite-chorus/shared/vocabulary`.

### Audio, MIDI and text upload (before project or contribution submission)

Every uploaded file is a recording with a `kind`: `audio` (a mix), `midi` (a Standard MIDI File, `.mid`/`.midi`) or `text` (plain UTF-8 text such as lyrics, `.txt`). They all go through the steps below. `RecordingDto.kind` reports it; recordings stored before kinds existed are `audio`.

1. `POST /api/recordings` with `{ "contentType": "audio/mp4", "size": 1000 }` (use the actual file's MIME type and byte count). Accepted types begin with `audio/`, and size must be between one byte and 100 MiB (100 * 1024 * 1024 bytes). For a MIDI or text file send `{ "kind": "midi", "size": 2000 }` or `{ "kind": "text", "size": 2000 }`: the server ignores any `contentType` and signs the upload as `audio/midi` or `text/plain; charset=utf-8`, and the size limit is 1 MiB for MIDI and 100 KiB for text. An unknown `kind` or a size over the kind's limit returns 400. The stored type decides whether a version's audio counts as lossless (see Exquisite versions below). ALAC and AAC files share `audio/mp4` and `audio/x-m4a`, so when an MP4 file holds ALAC, declare it as `audio/mp4;codecs=alac`; the app's upload pages read the file to do this.
2. Read `recordingId`, `url` and `fields` from the response. Build `FormData` with every returned field, then append the file under `file` **last**. Send a direct POST to the provided S3 `url`. Do not send this multipart body through the JSON API helper; do not manually set the multipart Content-Type. The presigned form expires after two minutes, so start the POST as soon as the response arrives. S3 checks the expiry when the POST starts, so an upload that starts in time may take longer to finish.
3. Only after S3 accepts the upload, `POST /api/recordings/:id/confirm` with `{}` or `{ "durationMs": 2000 }`. Duration is optional (1–1,800,000 milliseconds). A successful response has `status: "ready"`. Confirm checks the stored file's first bytes as well as its size and type: anything that isn't WAV, AIFF, FLAC, CAF, Ogg, WebM, MP4/M4A or MP3 audio is rejected with 422, whatever its declared type. A MIDI upload must start with a MIDI header (`MThd`, format 0 to 2, at least one track) followed by a track chunk (`MTrk`); a text upload must be UTF-8 (a leading byte order mark is fine) with no control characters other than tab, line feed and carriage return. Each kind must match what was asked for, so a MIDI file sent as `audio` is refused, and the 422 message names the kind ("Upload must be a MIDI file from 1 byte to 1 MB", "Upload must be plain UTF-8 text from 1 byte to 100 KB"). Duration is kept only for audio.
4. Pass that `recordingId` to project creation or contribution submission. Each recording may be attached only once and must belong to the submitting user. An unused upload does not last: one never confirmed is removed an hour after the upload request, and a ready recording no version uses is removed 48 hours after confirm (or after a failed project or contribution let it go). The owner's own copy of such a recording carries `deleteAfter`, the ISO 8601 time after which it may be removed. It is absent once a version uses the recording, and on recordings uploaded before this cleanup existed, which are kept.
5. For playback or download, request `GET /api/recordings/:id/playback-url`. Use the returned `url` (expires in one hour; `expiresAt` is included). Request a fresh URL when it expires. Do not store or expose permanent S3 object keys. The owner can always play their own recording. Anyone else can play it only once a published version uses it as its mix or one of its attachments (its version number is at most the project's `currentVersion`); otherwise the answer is 404 "Recording not found", the same as for a recording that does not exist.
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
  "recordingId": "<confirmed recording id>",
  "genres": ["Rock", "Indie"],
  "moods": ["Driving"],
  "musicalKey": "G major",
  "bpm": 120,
  "needs": ["Drums"],
  "effects": "Heavy"
}
```

Required: title (1–140 characters), at least one valid skill in `needs`, and `recordingId`, the original track: a confirmed audio recording (400 without it). Optional: `attachmentIds`, MIDI and text recordings to attach to version 1 (see Submit a contribution for the rules each must meet); description (up to 2000 characters), BPM (integer 20–400), `genres` and `moods` (arrays of vocabulary values, any length; duplicates are removed), `genreNote` and `moodNote` (up to 40 characters, only when the matching list includes `Other`), musicalKey, and the contribution levels `postProcessing`, `effects` and `ai` (see Contribution levels below), which are stored on version 1 rather than on the project. Owner is taken from the session, not the request body. Creation also creates version 1 of the history, and `needs` and `needNotes` become version 1's needs.

`ProjectDto` includes `id`, `ownerId`, optional `ownerDisplayName`, `title`, `description`, `bpm`, `musicalKey`, `genres`, `genreNote`, `moods`, `moodNote`, `needs`, `needNotes`, `status`, `currentVersion`, `createdAt`, `updatedAt`, on the matched feed only `matchedVersions`, and on every `GET /api/projects` list `exquisiteVersions`. `genres` and `moods` are always arrays, empty when the owner picked none; a project saved before they were lists returns its single genre or mood as a one-item array.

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

Fetch `GET /api/projects/:id` for the metadata, and `GET /api/projects/:id/contributions` for the versions. `ContributionDto` includes `id`, `projectId`, `contributorId`, optional `contributorDisplayName`, `version`, `note`, `recordingId`, `createdAt`, and optional `parentVersion`, `approved`, `skillsAdded`, `postProcessing`, `effects`, `ai`, `needs`, `needNotes`, `losslessAudio` and `attachments`. `attachments` lists the version's MIDI and text files in the order sent, each an `AttachmentDto` with `id` (a recording id: fetch the file through its playback URL), `kind` (`midi` or `text`), `name` (the uploaded file's name, shown to everyone, unlike an audio mix's) and `size`; it is present on this list and on the create response, and empty when there are none. `losslessAudio` is present only on this list: `true` when the version's recording has a lossless declared type, `false` otherwise, including for versions with no recording. `needs` and `needNotes` (the version's own needs, see Version needs below) are present on this list and on the create and needs-edit responses, and left out of `GET /api/contributions?mine=true`. The three levels are `null` when the sender did not state them, including on versions saved before they existed. History is newest numbered version first. Version 1 has a null parent; each later version references an older version of the same project. Legacy entries without metadata may be treated as linear (`version - 1`), unapproved, with no skills recorded. `currentVersion` is the highest version number ever published, not a canonical or approved mix; that version may since have been deleted (see Delete a version), and numbers are never reused. The version tree may open on the newest approved version or the original if none are approved. Use each selected version’s non-null `recordingId` for playback or download; versions that carry only MIDI or text files, and older note-only versions, have no audio.

### Submit a contribution

`POST /api/projects/:id/contributions`

```json
{
  "recordingId": "<new confirmed recording id>",
  "attachmentIds": ["<confirmed MIDI or text recording id>"],
  "note": "Added drums",
  "baseVersion": 1,
  "skillsAdded": ["Drums"],
  "needs": ["Bass"],
  "needNotes": {},
  "postProcessing": "Lightly Corrected",
  "effects": "Light"
}
```

Supply the version the musician actually listened to as `baseVersion` (positive integer). Any existing published version in this project can be the parent, including an older one. A parent above `currentVersion` returns 404 `Base version not found`. A parent that was published but has since been deleted, or is being deleted while this request runs, returns 409 `The version you built on was deleted. Go back and choose another version to build on.` (`BASE_VERSION_DELETED` in `@exquisite-chorus/shared/messages`), and the request's files are let go; this is not worth retrying as is. If omitted, `currentVersion` is used. Supply a new confirmed audio recording as `recordingId`, and optionally any number of confirmed MIDI and text recordings as `attachmentIds`, shown in the order sent; a note (up to 500 characters) is optional on any version. A version may leave out `recordingId` only when it has attachments and each one's kind matches a part in `skillsAdded`: MIDI files need `MIDI`, text files need `Lyrics`. Otherwise it gets 400 `A version needs an audio mix, unless the part you added is MIDI or Lyrics and you attach only those files` (`MIX_REQUIRED` in `@exquisite-chorus/shared/recordings`, with the rule itself as `mayOmitMix`); a note alone is no longer enough. Every file must be the caller's own (404 otherwise), confirmed, and not used by another version (409). `recordingId` must be audio and each attachment MIDI or text (409 otherwise). If any file cannot be claimed, the ones this request already claimed are let go. `skillsAdded` is optional and accepts a possibly empty array of vocabulary skills; duplicates are removed. New versions are unapproved, and the server assigns their version number and parent. `needs` (a possibly empty skill list) and `needNotes` set only the new version's needs and never change any other version. Omit `needs` to start from the base version's needs minus the ones `skillsAdded` fills (see Version needs); omit `needNotes` to keep the base version's descriptions of the needs that stay. Successful submission increments `currentVersion`; reload the project and feed. When another version is sent at the same moment and takes the next number first, the later one gets 409 `Someone sent a version at the same moment. Send again to add yours.` and its recording is released, so sending the same request again (same `recordingId` and `baseVersion`) adds it as the next version without a new upload. The contribution levels are optional, as below.

### Contribution levels

Both create routes accept three optional fields describing how the version being sent was made. Each takes one step name, exactly as spelled:

| Field | Steps, least to most |
| --- | --- |
| `postProcessing` | `Raw`, `Minimal`, `Lightly Corrected`, `Heavily Corrected`, `Fully Processed` |
| `effects` | `Raw`, `Light`, `Heavy`, `Full` |
| `ai` | `None`, `Minimal`, `Medium`, `Full` |

Omit a field to leave it not stated. An unknown step, a step from another scale, `null` or a non-string returns 400. The levels belong to that version and cannot be changed after it is sent; `PATCH /api/projects/:id` does not accept them. Reads return each one as a step name or `null`.

### Exquisite versions

A version is Exquisite when all of these hold: its recording's declared type is lossless (`audio/wav`, `audio/x-wav`, `audio/wave`, `audio/vnd.wave`, `audio/flac`, `audio/x-flac`, `audio/aiff`, `audio/x-aiff`, or `audio/mp4` / `audio/x-m4a` with `codecs=alac`; case and spaces don't matter); its `postProcessing`, `effects` and `ai` are all stated and `ai` is `None`; and its project has a `musicalKey`, a `bpm`, at least one genre and at least one mood. Nothing is stored: the server works it out on every read, so clearing a tag removes the badge at once. Browser recordings (`audio/webm`, `audio/ogg`) never qualify. The rule is `isExquisite` in `@exquisite-chorus/shared/exquisite`; the project page runs it with `losslessAudio` and the page's current project.

### Approve or unapprove a version

Send `PUT /api/projects/:id/contributions/:version/approval` to approve and `DELETE` to unapprove, with no request body. `:version` is the positive integer version number, not a contribution ID. Both return 204 with an empty body and are idempotent. Only the project owner may change approval (403 for other signed-in users). Multiple versions may be approved at once, including the original; approvals can also change on closed projects. All signed-in viewers can read approval flags in history. Approving a version does not change the currently selected version, remove other approvals, or update the highest published version number.

### Delete a version

Send `DELETE /api/projects/:id/contributions/:version` with no request body. Only the version's author may delete it (403 otherwise, the project owner included), and never version 1 (409): deleting the original means deleting the project (see Delete a project). A version above `currentVersion`, or one that no longer exists, returns 404 `Version not found`. While any other version is built on it, including one still being sent, the answer is 409 `Someone has built on this version, so it can’t be deleted.` (`BUILT_ON_VERSION` in `@exquisite-chorus/shared/messages`). Otherwise it returns 204 with an empty body: the version, its audio mix and its MIDI and text attachments are deleted for good, and the project's `needs` and the matched feed no longer count it. Approved versions and versions of closed projects can be deleted too. `currentVersion` does not go down, so a deleted number is never reused. If removing a file from storage fails, the version is still gone and the files stay hidden until the leftover sweep removes them; a delete that stopped partway finishes when it is sent again.

### Delete a project

Send `DELETE /api/projects/:id` with no request body. Only the owner may delete the project (403 otherwise); a project that does not exist returns 404 `Project not found`. It returns 204 with an empty body: the project, its original and every version anyone added, built on or not, approved or not, are deleted for good with all their audio mixes and MIDI and text attachments. The project leaves the feed, its owner's list and each contributor's `GET /api/contributions?mine=true`. The project is closed first, so a version still being sent is refused (409 `This project is closed`) and its files are let go. If removing a file from storage fails, the project is still gone and the files stay hidden until the leftover sweep removes them. If the delete stops partway, the project stays closed and sending the delete again finishes it.

### Version needs

Every version has its own needs, set by its author, and the parts already in its mix: the `skillsAdded` of every version on its line except the original, whose parts are not itemised. Version 1 starts with the needs the owner chose when creating the project. A new version starts from its base version's needs, and each added part fills at most one of them: exact matches first across all parts, then instrument families (Saxophone fills Woodwinds), each time the first unfilled need in list order. The base version keeps its needs.

`PUT /api/projects/:id/contributions/:version/needs` with `{ "needs": ["Vocals", "Keys"], "needNotes": {} }` replaces one published version's needs. Only that version's contributor may call it (version 1's is the owner), so the owner gets 403 on someone else's version and nobody can change another person's version. `needs` may be empty. Omit `needNotes` to keep the descriptions of the needs that stay. It answers 404 for a missing project or an unpublished version and 400 for invalid skills or descriptions, and it works on closed projects too. The response is the updated `ContributionDto`, and the project's summary follows.

Versions saved before versions had needs have none stored. Reads derive them (version 1 takes the project's list, a later version applies the fill rule to its parent), and the first needs change on the project stores them. `npm run convert:needs` stores them for every project at once: it is a dry run by default that prints what each project would get, and writes only with `--apply`. Run it against production only with raburt3's go-ahead.

### Edit, close or reopen

`PATCH /api/projects/:id` accepts one or more of `title`, `description`, `bpm`, `musicalKey`, `genres`, `moods`, `genreNote`, `moodNote`, `status`. Needs belong to each version, so `needs` and `needNotes` are refused with 400 like any other field it does not accept. Omit fields you are not changing. Set optional metadata fields to `null` to clear them. `genres` and `moods` replace the whole list; send `[]` or `null` to clear one. A list that no longer includes `Other` drops its description. Only the owner may edit. Set `status` to `closed` or `open`; closed projects are hidden from the general/matched feed and cannot accept contributions, but remain accessible by ID and in the owner's list. To delete a project, see Delete a project.

## Error handling

| Status | UI action |
| --- | --- |
| 400 | Display the server message and correct invalid fields or query parameters |
| 401 | Prompt for sign-in |
| 403 | Show permission denied (owner-only edits or disallowed origin) |
| 404 | Show missing project/recording/version; a recording not owned by the submitter also returns 404 on attachment |
| 409 | Offer to send again after a same-moment version, confirm unfinished uploads, or report a recording already attached/closed project, a version someone has built on (when deleting), or a deleted base version (when sending); duplicate records may also return this status |
| 415 | Send JSON for API writes |
| 422 | Recording upload rejected |
| 429 | Wait before retrying signup or login, or show the daily-limit message (see Daily limits) |
| 500 | Show a generic server error; do not expose internals |
| 503 | Audio storage not configured |

## Integration checks

Run `npm run typecheck`, `npm test`, `npm run build`, and `npm run lint` from the repo root (Node 24). `server/test/collaboration.test.ts` tests the API workflow using in-memory MongoDB, independent cookie sessions, fake S3 credentials and mocked S3 commands. It does not upload or play real audio.

Before the final demo, repeat the workflow in the browser against a configured development deployment: sign up as a guitarist and a drummer, upload a short test audio file, publish a project, discover and listen as the drummer, upload the amended mix, confirm the version history and skill handoff, then close the project as owner. Verify real S3 upload, confirmation, signed playback, CORS and session cookies. Do not use real credentials or production data in the automated tests.

Known MVP limits: baseVersion is optional at the API level; older note-only versions, and versions that carry only MIDI or text files, have no audio. Multi-document writes use conditional updates and compensating cleanup, not crash-atomic transactions. Playback URLs for files in published versions are available to every signed-in user; projects are collaborative, not private. A recording outside any published version plays only for its owner.
