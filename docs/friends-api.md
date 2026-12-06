# Friends list (issue #12)

The Friends page (`/friends`) is available from the signed-in header. This is a
one-way saved-collaborator list: adding someone does not add you to their list,
send a request or notify them. This is the deliberately small MVP interpretation
of the heuristic feedback. Mutual friendships and messaging are out of scope.

## API

All four routes use the existing session cookie and CSRF guards. Successful JSON
responses follow the existing `{ message, data }` envelope. The public musician
DTO is `{ id: string, displayName: string, skills: Skill[] }` (shared type
`MusicianDto`). No email address, password hash or private friend list is exposed.

| Method | Path | Success | Behavior |
| --- | --- | --- | --- |
| GET | `/api/users?search=Bob` | 200, `MusicianDto[]` | Case- and accent-insensitive literal display-name substring ("zoe" finds "Zoë" and the reverse), excludes self; first 25 results sorted by name/id. Search must be 1–50 trimmed characters, counted as a person sees them (an emoji is one), with something visible. |
| GET | `/api/friends` | 200, `MusicianDto[]` | Current user's saved musicians, sorted by name/id. |
| POST | `/api/friends/:userId` | 200, `MusicianDto` | Save an existing musician. No body. Repeated adds are idempotent. |
| DELETE | `/api/friends/:userId` | 204, no body | Remove the saved musician; repeat removal is harmless. |

Example: `GET /api/users?search=Bob` returns

```json
{"message":"OK","data":[{"id":"507f1f77bcf86cd799439011","displayName":"Bob","skills":["Drums"]}]}
```

Errors: 401 without a valid session; 400 for malformed IDs, invalid search or
adding yourself; 404 for adding a nonexistent musician; 403 for disallowed
request origins. Errors follow the existing envelope with `data: null`.

## Persistence

`User.friendIds` holds ObjectId references, defaulting to an empty array. Existing
accounts work without a migration. Atomic `$addToSet` and `$pull` updates apply
only to the authenticated account. The list ignores deleted users; the MVP does
not sweep stale references or paginate large friend lists. The normal account DTO
remains unchanged. No project/contribution schema changes are required.

## Verification

Run `npm run typecheck`, `npm test`, `npm run build`, `npm run lint` from the repo
root. Server tests use the in-memory MongoDB test setup and test-only session
storage; client tests use the existing fake API harness.

Manual check: run the app against a development database, create two test users,
open Friends, search for the other display name, add and remove the musician.
Refresh and sign back in to verify persistence; check that the other user's list
is unchanged. Test a narrow phone viewport and keyboard navigation. No S3 setup
is needed for this feature. Do not seed a shared database just for this check.
