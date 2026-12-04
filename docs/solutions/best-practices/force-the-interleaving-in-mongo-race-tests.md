---
title: Force the interleaving when testing a Mongo conditional-update race guard
date: 2026-12-04
category: best-practices
module: server tests for routes that guard a race with a conditional update (server/test, Mongoose, mongodb-memory-server)
problem_type: best_practice
component: testing_framework
severity: medium
applies_when:
  - A route reads a document, then makes a conditional updateOne or findOneAndUpdate that another request can race
  - A test for that race fires the competing requests with Promise.all and checks only that the outcome is consistent
tags: [testing, race-condition, concurrency, mongoose, vitest, conditional-update, recordings]
---

# Force the interleaving when testing a Mongo conditional-update race guard

## Context

Deleting a recording (`DELETE /api/recordings/:id`, PR #26) must never take the audio away from a project version.
The route reads the recording, then moves it from `ready` to `deleting` with one conditional update that also requires `project` to be unset (`server/src/recordings/routes.ts:186`).
That works only because the projects API's `claimRecording` claims a recording with the same kind of conditional update, requiring `status: 'ready'` and no `project` (`server/src/projects/routes.ts:122`).
Whichever write lands first wins, and the other matches nothing.

The first test for this race fired an attach and a delete with `Promise.all`, five rounds in a row, and accepted either winner.
Code review showed that this test passes with or without the guard.
In-process with mongodb-memory-server, one request almost always finishes its read and its update before the other starts, so the branch the guard protects (the update matching nothing because the other request got there first) rarely runs.
The test checked that the end state was consistent, but never proved that the race happened.

## Guidance

Make the concurrent write happen deterministically in the window between the route's read and its conditional update.
Spy on the model's update method once, run the competing write, then call the real method:

```ts
/**
 * Runs `between` after the delete route has read the recording and just
 * before its conditional update, the window a concurrent request can hit.
 */
function interleaveBeforeMark(between: () => Promise<unknown>) {
  const original = Recording.updateOne.bind(Recording)
  vi.spyOn(Recording, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof original>) =>
    between().then(() => original(...args))) as unknown as typeof Recording.updateOne)
}
```

Write the competing change through `Recording.collection` (the raw driver), not the model, so it does not hit the spy and acts like a separate request.
Then assert both the response and the side effects:

```ts
interleaveBeforeMark(() =>
  Recording.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { project: new mongoose.Types.ObjectId() } }),
)
const res = await agent.delete(`/api/recordings/${id}`)
expect(res.status).toBe(409)
expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0)
expect(await Recording.findById(id)).toMatchObject({ status: 'ready' })
```

Write one test per thing the other request could have done in that window.
For the delete route that meant three: a project claims the recording (409, nothing deleted), the document disappears (404), and a concurrent delete marks it first (the delete still finishes).
See `server/test/recordings.test.ts`, the tests that call `interleaveBeforeMark`.

Then prove the test can fail: remove the guard's condition (here `project: { $exists: false }`), run the test, and watch it go red before putting the condition back.

## Why This Matters

A race test that passes either way is worse than none, because it reads as proof.
Here the guard protects other musicians' version trees from losing their audio, and a later refactor could have dropped `project: { $exists: false }` without any test noticing.
With the forced interleaving, removing that condition makes the 409 test fail. PR #26's description records this check: the condition was removed, the tests were rerun, and the condition was restored.

The window is the read-then-update gap the guard exists for.
Driving that gap directly also covers the follow-up branch (the re-read after `modifiedCount === 0` that chooses between 409 and 404), which the `Promise.all` loop almost never reached.

## When to Apply

- A route follows a read with a conditional `updateOne`, `findOneAndUpdate` or `deleteOne` whose filter is the concurrency guard.
- Two code paths must never both succeed on the same document. Recordings (claim and delete) and contribution version numbers are this repo's current cases.
- Keep a `Promise.all` test only as a smoke test of the happy path, never as the proof of the guard. `server/test/recordings.test.ts` (two concurrent confirms) and `server/test/projects.test.ts` (concurrent contributions) still use that shape. This session did not check whether either can fail without its guard.

## Examples

Before, the test was satisfied by whichever request won, and the guarded branch rarely ran. That five-round test is still in `server/test/recordings.test.ts` as a smoke test, next to the forced versions:

```ts
const [attach, remove] = await Promise.all([
  agent.post('/api/projects').send({ ...project, recordingId: id }),
  agent.delete(`/api/recordings/${id}`),
])
// accepted either winner
```

After, the claim is forced into the gap, so the conditional update has to reject it:

```ts
interleaveBeforeMark(() => Recording.collection.updateOne({ _id }, { $set: { project: otherProjectId } }))
await agent.delete(`/api/recordings/${id}`).expect(409)
```

## Related

- `docs/solutions/ui-bugs/playtrack-unlock-clip-ended-resets-player.md`: the same lesson on the client side. That race only showed in tests once the test ordered the events itself.
- Issue #25 and PR #26: the delete feature and the review that found the weak test.
