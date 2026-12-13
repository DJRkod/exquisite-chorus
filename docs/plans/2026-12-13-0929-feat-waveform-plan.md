---
title: Waveform - Plan
type: feat
date: 2026-12-13
topic: waveform
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Waveform - Plan

## Goal Capsule

- **Objective:** Every recording can be drawn as an attractive waveform that shows where its sound is and lets a listener click or key to any point.
- **Means:** The browser measures a small loudness outline when a file is uploaded and saves it with the recording. A one-off script adds outlines to recordings already on the site. A reusable waveform component draws the outline in the "night glow" style, with a light-mode version.
- **Product authority:** raburt3 (issue #97). Track B of Stage 2 in `docs/plans/2026-12-13-0813-feat-showcase-staging-plan.md` (R4). Email confirmation (#89) and the persistent player (#96) run in parallel and are out of scope here.
- **Open blockers:** none.
- **Execution profile:** one PR from a feature branch in a scratch worktree, built test-first (CLAUDE.md: branch and PR, never push to `main`). No merge without raburt3 asking.
- **Stop conditions:** stop and ask if the work would need to edit a page, `Mixer`, `Layout`, `playback.ts` or `mixer.ts` (R11, owned by #96), or if the backfill would need anything beyond S3 read and recording writes.
- **Who finishes:** the implementing agent ends at an open PR. raburt3 reviews and merges it, then runs the backfill (U6) against production himself.

---

## Product Contract

### Summary

A reusable waveform component draws a recording's saved loudness outline. Played bars glow orange-to-pink; unplayed bars are dim; silence is a dotted line, so a stem that starts late visibly starts late. Clicking, or using the keyboard, asks to move to that point. New uploads save their outline automatically, and a script fills in recordings already on the site. This track puts the component on no page; Stage 3 places it in the mixer, the persistent player and version cards.

### Problem Frame

Stems that are silent for long stretches, like the Dm87 guitar solo that only starts 45 seconds in, make people think playback is broken when they press play and hear nothing. A waveform shows at a glance where the sound is. It also makes the showcase look polished, and it gives a direct way to jump through a track.

### Key Decisions

- **Night glow style.** Played bars carry an orange-to-pink gradient with a soft glow; unplayed bars are dim; the playhead is a thin line. Governs R1, R2. (session-settled: user-directed — chosen from four mockups over classic bars, a smooth envelope and capsules.)
- **Light mode uses a sunken lane, not a dark panel.** In light mode each waveform sits in a pale grey lane in the app's existing "sunken" colour, with a deeper pink and softer glow. Dark mode keeps the glow on the dark theme as mocked. Governs R2. (session-settled: user-directed — raburt3 asked to avoid a "dark island" in light mode, then chose the lane over the same glow on white and a warm wash.)
- **Outlines are saved at upload, and a script backfills existing recordings.** Governs R8, R9, R10. (session-settled: user-approved — chosen over leaving old recordings blank and over measuring whole files live every time, which would download 30+ MB lossless stems just to draw version cards.)
- **The component touches no page.** Governs R11. (session-settled: user-approved — the seam from the staging plan.)

### Requirements

**Drawing**

- R1. The waveform draws a recording's outline as mirrored bars across its full length: bars before the current position are played, after it unplayed, with a playhead at the position. Silence draws as a dotted centre line.
- R2. Colours come from the app's theme: in dark mode, glowing orange-to-pink played bars and dim unplayed bars; in light mode, the same idea inside a pale sunken lane, with a deeper pink and softer glow. There is no animation beyond the playhead moving.
- R3. When a recording's first sound comes more than a few seconds in, the waveform can show a small "quiet until m:ss" label.
- R4. A recording without an outline draws as a plain, still-seekable lane rather than a broken or empty box.
- R5. The waveform fits any width, from a phone version card to the full mixer, without horizontal scrolling.

**Seeking**

- R6. Clicking or tapping a point on the waveform asks to move playback there. The component reports the chosen time; it does not play audio itself.
- R7. The waveform is a keyboard-focusable slider: arrow keys step backward and forward a few seconds, Home and End jump to the start and end, and screen readers hear the position as "0:44 of 1:51" with the recording's name.

**Outlines**

- R8. Uploading an audio file saves a small loudness outline with the recording, measured in the browser alongside the length it already measures. A file the browser cannot measure still uploads, just without an outline.
- R9. The server accepts an outline only in the expected shape and range, since the uploader supplies it, and returns it with the recording.
- R10. A one-off script adds outlines to recordings already on the live site. raburt3 runs it: a dry run first, printing only counts; nothing is changed until it is run with apply; and running it again skips recordings that already have one.

**Scope seam**

- R11. No page shows the waveform yet; that happens in the Stage 3 integration pull request. Playback wiring belongs to the player track (#96).

### Acceptance Examples

- AE1. **Covers R1, R3.** Given the Dm87 v4 guitar solo stem, when its waveform is drawn, then the first 45 seconds show a dotted line and the label says "quiet until 0:45".
- AE2. **Covers R6, R7.** Given a 1:51 recording paused at 0:44, when the listener clicks three-quarters of the way along, or presses End, then the component reports about 1:23, or 1:51.
- AE3. **Covers R2.** Given the same waveform, when the system switches between light and dark mode, then light mode shows a pale lane and dark mode shows the glow on the dark surface, with no dark block in light mode.
- AE4. **Covers R8, R4.** Given a file the browser cannot decode, when it is uploaded, then it uploads without an outline and later draws as a plain seekable lane.
- AE5. **Covers R10.** Given the live site before the script runs, when raburt3 runs it without apply, then it prints how many recordings it would fill in and changes nothing.

### Scope Boundaries

- Placing the waveform on any page (Stage 3).
- Playback, the persistent player, and syncing the playhead to audio (#96, Stage 3).
- Zooming, selecting a range, editing or trimming audio.
- Waveforms for video recordings.

### Dependencies / Assumptions

- raburt3 runs the backfill script against production; the agent has no cloud credentials.
- The outline is cosmetic, so trusting the uploader's measurement once its shape is checked is acceptable.

### Sources / Research

- Mockups built from the real Dm87 v4 stems: `.playwright-mcp/004-waveforms.html` (styles) and `.playwright-mcp/005-waveform-glow-light.html` (light mode), local only.
- Upload already decodes audio for its length: `client/src/recordings/upload.ts` (`measureDuration`), confirmed through `POST /recordings/:id/confirm` in `server/src/recordings/routes.ts`; recordings store `durationMs` in `server/src/recordings/recording.model.ts`.
- Theme tokens, including `--sunken` and the dark-mode set: `client/src/index.css`.

---

## Planning Contract

**Product Contract preservation:** Product Contract unchanged.

### Key Technical Decisions

- KTD1. **An outline is 256 levels, one byte each, stored and sent as a 344-character base64 string.** Each byte is the peak level of its slice of the recording on a fixed scale from -60 dBFS (0, drawn as silence) to 0 dBFS (255). Version lists repeat a kept stem's outline in every version that plays it, so the compact string keeps those responses small: about a third of the size of a 256-number JSON array. A fixed dB scale, not per-file normalization, gives silence an absolute meaning (byte 0) and keeps quiet passages visible. The fixed length is also the format's version: a later change of point count is told apart by length. Governs the shape check of R9 and the drawing of R1, R3.
- KTD2. **One outline algorithm in `shared/src/outline.ts`, used by the browser and the backfill.** It takes a mono downmix in chunks, keeps peaks per small fixed block as samples stream in, and at the end reduces the blocks to 256 points, so the backfill never holds a whole decoded file. The same module encodes, decodes and validates the base64 string. It is a leaf with erasable syntax only, like `shared/src/recordings.ts`, because the server runs shared `.ts` files directly; it gets its own `./outline` entry in `shared/package.json` exports. Both sides average channels the same way, so an upload and a backfill of the same file agree to within resampling differences.
- KTD3. **The browser measures the outline when the file is picked, in `pickAudio`, with one full decode per file, one file at a time.** The decode also supplies the length when the metadata has none, so a file is decoded at most once (R8). Decodes run through a single-slot queue in `upload.ts`, because `AudioPicker` measures several picked stems at once and parallel decodes of large lossless stems can exhaust a phone's memory. The slot is taken before the file's bytes are read and released after the outline is built, so only one file's bytes and decoded audio are in memory at a time. A failed, unavailable or timed-out decode leaves `outline` absent and the pick succeeds (AE4). The timeout matters because a decode that never settles would otherwise hold the slot and leave the picker stuck. Implements the "saved at upload" Key Decision (R8). Conflict call-out: today the length usually comes from metadata without any decode, so this adds a full decode, about a second on desktop for a 30 MB FLAC, at pick time. That is workable, and it is still far cheaper than the rejected live measurement.
- KTD4. **The confirm route takes an optional `outline`, checks it, and stores it on audio recordings only, the same way it treats `durationMs`.** A value that is not a string of exactly 344 base64 characters decoding to 256 bytes gets a 400 naming the expected shape (R9). Any byte value is in range by construction. The recording DTO carries `outline: string | null`. Version lists add `outline` to each `StemDto` and `FinishedMixDto` by widening the projection of the query `stemsByVersion` already runs in `server/src/projects/routes.ts`, so Stage 3 can draw version cards and the mixer without another request. A 400 rather than dropping the bad value keeps confirm consistent with `durationMs`, and a client bug shows up in tests instead of silently leaving recordings blank.
- KTD5. **The backfill decodes with the ffmpeg command-line tool, from a temporary copy fetched through a presigned playback URL.** Production holds browser takes (WebM/Opus, MP4/AAC) alongside WAV, FLAC, MP3, M4A and OGG uploads. Pure-JS decoders cover Opus-in-WebM and AAC/ALAC poorly, and one would be a new server dependency used only once. ffmpeg is installed on raburt3's machine and never needed on Render. A temporary file, not a pipe, lets ffmpeg seek, because MP4 files may keep their index at the end. Fetching through `Storage.presignPlayback` keeps the `Storage` interface and its test fakes unchanged and needs only S3 read (R10). ffmpeg writes mono 32-bit float PCM at the file's own rate to stdout, streamed into the KTD2 accumulator. Its stderr is never printed, because it would include the temporary path. Each write is conditional on the outline still being absent, so a rerun or an overlapping run never writes twice.
- KTD6. **The component is controlled and stateless about playback.** It takes the outline string, `durationMs`, `positionMs`, the recording's name, an `onSeek(ms)` callback and an optional `showQuietLabel` (default on), and holds no audio (R6, R11). It draws one SVG whose width is measured with a `ResizeObserver` (the `VersionTree.tsx` pattern, guarded for jsdom). Bars sit at a 4 px pitch, 2.4 px wide with rounded ends, and each bar takes the maximum of the points it covers, so it fits any width (R5). Below 256 bars the points are reduced; above that the bars spread out.
- KTD7. **Colours come from new `--wave-*` tokens in `client/src/index.css`, and the glow strength comes from a colour-scheme hook.** SVG filter attributes such as `stdDeviation` cannot read CSS variables, so a small `prefers-color-scheme: dark` listener picks the mockup's glow settings, and switches them live when the system theme changes (AE3). Gradient, bar, centre-line and playhead colours, and the lane background, are tokens, so the theme owns them. Filter and gradient ids come from `useId` with anything but letters and digits stripped, so several waveforms on one page never share ids. Implements the night-glow and sunken-lane Key Decisions (R1, R2).
- KTD8. **Silence and the quiet label follow from KTD1.** A point at 0 draws no bar, and the dotted centre line (the mockup's 1 px stroke with a 2-3 dash pattern; "dashed" elsewhere in this plan means this same line) always runs the full width beneath the bars (R1). The label shows when the first point above 0 starts at least 3 s in (`QUIET_LABEL_MIN_MS`, a named constant). Its time is that point's start, formatted by `formatDuration` in `client/src/projects/format.ts`, which rounds to the nearest second (R3, AE1). At 256 points a slice of a 1:51 stem is about 0.43 s, so the label can differ from the true start by under half a second either way.
- KTD9. **Seeking uses the slider pattern.** A click or tap reports its fraction of the width times the duration, clamped to the recording. Arrow keys step 5 s, and Home and End report 0 and the duration (R6, R7, AE2). The element has `role="slider"`, the recording's name as its label, `aria-valuemin` 0, `aria-valuemax` the duration and `aria-valuenow` the clamped position (whole seconds; ARIA requires `aria-valuenow` on a slider), `aria-valuetext` such as "0:44 of 1:51", and the app's existing `:focus-visible` ring. With no usable duration (null or not positive) it draws the plain lane, is `aria-disabled`, and reports nothing, since no seek target can be computed. Stage 3 can pass the player's duration for such recordings.

### High-Level Technical Design

Outline data flow, from either source to the component:

```mermaid
flowchart TB
  subgraph Browser upload
    P[pickAudio: decode once, one file at a time] --> A1[shared outline accumulator]
    A1 --> C[confirm body: durationMs, outline]
  end
  subgraph Backfill script on raburt3's machine
    Q[ready audio without outline] --> U[presigned URL to temp file]
    U --> F[ffmpeg: mono f32 PCM to stdout]
    F --> A2[shared outline accumulator]
    A2 --> W[conditional write: outline still absent]
  end
  C --> V{server: 344-char base64, 256 bytes?}
  V -->|no| E[400]
  V -->|yes, audio only| R[(Recording.outline)]
  W --> R
  R --> D1[RecordingDto.outline]
  R --> D2[StemDto / FinishedMixDto outline in version lists]
  D1 --> WF[Waveform component, Stage 3 places it]
  D2 --> WF
```

How the component draws one frame. This sketch is directional:

```text
width   = measured lane width (fallback 640)
bars    = min(256, floor(width / 4))
level_i = max(points covering bar i) / 255          # 0 means silence
draw dashed centre line across the full width
for each bar with level_i > 0:
    height = max(2px, level_i * (laneHeight - padding))   # mirrored about centre
    fill   = played-gradient + glow if bar centre < playheadX else unplayed
draw 2px playhead at positionMs / durationMs * width
```

### Assumptions

- 256 points is enough detail for the widest Stage 3 placement (the mixer at about 1,000 px gives 250 bars). This assumes no placement will want more than one point per bar.
- The quiet label defaults to on. Stage 3 can turn it off where it crowds a small card.
- Pre-stems versions keep only `recordingId` in their DTO. Drawing their full mix needs `RecordingDto.outline` or a later DTO addition (see Deferred to Follow-Up Work).
- The backfill covers every ready audio recording, attached to a version or not. Recordings mid-delete (`deleting`), pending or rejected are skipped.

### Shared-file overlap with parallel tracks

- `docs/api.md`: email confirmation (#89) adds auth routes. This track edits only the recordings section, the version-list paragraph and the one-off scripts paragraph. Expect a text merge, not a conflict in intent.
- `client/src/index.css`: the persistent player (#96) may add bar styles. This track adds only `--wave-*` tokens inside the two existing `:root` blocks.
- `client/src/recordings/`: #96 owns `playback.ts` and `mixer.ts`. This track edits only `upload.ts` and keeps importing `audioContextClass` from `playback.ts` unchanged. If #96 merges first and moves that export, re-point the import.
- `server/src/config.ts` (touched by #89) is not edited here. The script uses `loadConfig` as it is.
- `shared/src/projects.ts` gains `outline` on `StemDto` and `FinishedMixDto`. No other open track lists it.

---

## Implementation Units

### U1. Shared outline module

**Goal:** One algorithm and one codec for outlines, shared by browser, server and script.

**Requirements:** R1, R3, R8, R9, R10 (KTD1, KTD2)

**Dependencies:** none

**Files:**
- Create: `shared/src/outline.ts`
- Modify: `shared/package.json` (add a `./outline` export like `./recordings`)
- Test: `server/test/outline.test.ts` (the repo tests shared modules from `server/test`, e.g. `fileSniff.test.ts`). It catches algorithm and codec errors; it misses browser decode behaviour, which U3 covers with a fake decoder.

**Approach:**
1. Constants: `OUTLINE_POINTS` (256), the -60 dBFS floor, `OUTLINE_LENGTH` (344, the encoded length).
2. A streaming accumulator: push mono `Float32Array` chunks, then finish with the total frame count to get 256 bytes (KTD2). A convenience wrapper builds an outline from a set of channel arrays, averaging them.
3. `encodeOutline` / `decodeOutline` with `btoa`/`atob`, which are global in browsers and Node 24. `isOutline(value)` is the R9 shape check.

**Execution note:** Implement test-first.

**Patterns to follow:** `shared/src/recordings.ts` (leaf module, erasable syntax, header comment), `shared/src/fileSniff.ts` export entry.

**Test scenarios:**
- A full-scale sine yields bytes at or near 255, and digital silence yields all 0.
- A signal at -30 dBFS maps to about 128, and anything at or below -60 dBFS maps to 0.
- Covers AE1. Silence for the first 45 s of 111 s, then a tone, gives a first nonzero point whose start time is 45 s to within one slice.
- Pushing the same samples in one chunk or in uneven chunks gives identical outlines.
- A recording shorter than 256 frames still gives 256 points, with no NaN and no throw.
- Averaging two channels: a left-only tone gives the same outline as a mono tone at half amplitude.
- `encodeOutline` then `decodeOutline` round-trips every byte value from 0 to 255.
- `isOutline` accepts a valid 344-character string. It rejects a number, an array, a 343- or 345-character string, invalid base64 characters, and a string that decodes to the wrong byte count.

**Verification:** Tests pass. Client and server both import `@exquisite-chorus/shared/outline` with typecheck clean.

---

### U2. Store, validate and return outlines on the server

**Goal:** Confirm accepts and checks an outline, the recording keeps it, and recordings and version lists return it.

**Requirements:** R8, R9 (KTD1, KTD4)

**Dependencies:** U1

**Files:**
- Modify: `shared/src/recordings.ts` (`RecordingDto.outline: string | null`, `ConfirmUploadRequest.outline?: string`)
- Modify: `shared/src/projects.ts` (`outline?: string | null` on `StemDto` and `FinishedMixDto`)
- Modify: `server/src/recordings/recording.model.ts` (an `outline` string field, plus `toRecordingDto` and its `Pick`)
- Modify: `server/src/recordings/routes.ts` (a parse helper beside `parseDurationMs`, and the conditional `findOneAndUpdate` in confirm stores it for audio only)
- Modify: `server/src/projects/routes.ts` (`stemsByVersion` projection and the `file()` default gain `outline`)
- Modify: `docs/api.md` (confirm body and DTO fields in the recordings section, `StemDto`/`finishedMix` in the version-list paragraph)
- Test: `server/test/recordings.test.ts`, `server/test/stemsVersion.test.ts`. Route tests against mongodb-memory-server and the mocked S3 catch the HTTP contract and persistence. They miss what a real browser sends, which U3 covers.

**Approach:**
1. Mirror `parseDurationMs`: absent means undefined, and a present value failing `isOutline` gets a 400 naming "344 base64 characters (256 levels)".
2. Store it in the same `findOneAndUpdate` as `durationMs`, under the same `kind !== 'audio'` exclusion, so no extra write or race is added.
3. An already-ready recording returns as today and ignores a new outline. Confirm is not an update path.

**Execution note:** Start with failing route tests for the confirm contract.

**Patterns to follow:** `parseDurationMs` and its tests in `server/test/recordings.test.ts`, and how `durationMs` flows through `stemsByVersion`.

**Test scenarios:**
- Confirm with a valid outline returns 200 with `outline` equal to the sent string, and `GET /api/recordings` lists it.
- Confirm without an outline returns `outline: null`.
- Confirm with an outline of the wrong length, a number, or bad characters returns 400, and the recording stays pending (a retry can still succeed).
- A MIDI or text confirm that sends an outline returns 200 with `outline: null`, as `durationMs` is dropped for non-audio kinds.
- A repeated confirm on a ready recording with a different outline returns the stored one unchanged.
- Integration: a stems project whose stem and finished-mix recordings have outlines lists each `StemDto.outline` and `finishedMix.outline` from `GET /api/projects/:id/contributions`. A stem without one lists `null`.

**Verification:** Server tests, typecheck and lint pass. `docs/api.md` describes the new field on confirm, `RecordingDto`, `StemDto` and `finishedMix`.

---

### U3. Measure the outline when an audio file is picked

**Goal:** Picked audio carries an outline that uploads with confirm, and a file that cannot be decoded still uploads.

**Requirements:** R8, AE4 (KTD2, KTD3)

**Dependencies:** U1, U2 (request type)

**Files:**
- Modify: `client/src/recordings/upload.ts`
- Test: `client/src/recordings/upload.test.ts`. Fakes for metadata and decode catch the wiring, ordering and fallbacks. They miss real codec support, which the manual check in the Verification Contract covers.

**Approach:**
1. Add a measurement that, given the picked blob, returns `{ durationMs?, outline? }`. Metadata still gives the length first, as `measureDuration` does today. One decode then builds the outline, and also gives the length if metadata had none. Decoder and timeout stay injectable through the existing `MeasureDeps` style.
2. Decodes pass through a module-level single-slot queue (KTD3). The slot covers reading the bytes as well as decoding them. A failure or the decode's own injectable timeout releases the slot and counts as no outline.
3. `PickedAudio` gains `outline?: string`. `pickAudio` fills it. `uploadAttachments` passes it to `uploadRecording`, which sends it to `confirmUpload` beside `durationMs`. `JSON.stringify` drops an undefined value, as it already does for `durationMs`.
4. Keep `measureDuration` exported with its current behaviour and tests, so nothing else changes.

**Execution note:** Implement test-first against the existing fakes in `upload.test.ts`.

**Patterns to follow:** `measureDuration` and `MeasureDeps`, and the `durationMs` thread through `uploadAttachments` and `uploadRecording`.

**Test scenarios:**
- Picking a file whose fake decode returns a known buffer yields a `PickedAudio` whose `outline` equals `encodeOutline` of that buffer's outline.
- Covers AE4. When decode throws, the pick still succeeds with `durationMs` from metadata and no `outline`, and the confirm body has no `outline` key.
- When metadata has no finite length, the single decode supplies both length and outline, and decode is called once.
- Two files picked at once: the second file's bytes are not read until the first decode finishes, and a failure in the first does not block the second.
- A fake decoder that never settles: after the timeout the pick resolves with no `outline`, and the next queued file still decodes.
- `uploadAttachments` sends `{ durationMs, outline }` to confirm for audio, and neither for MIDI or text.
- A confirm resumed after a failure resends the same outline.

**Verification:** Client tests, typecheck and lint pass. No page file is in the diff.

---

### U4. Waveform component: drawing

**Goal:** A standalone `Waveform` that draws the outline in the approved style in both themes, at any width, and degrades to a plain lane.

**Requirements:** R1, R2, R3, R4, R5, AE1, AE3 (KTD6, KTD7, KTD8)

**Dependencies:** U1

**Files:**
- Create: `client/src/components/Waveform.tsx`, `client/src/components/waveform.css`, `client/src/components/waveform.ts` (pure helpers: bars for a width, quiet-until time, playhead x, seek time)
- Modify: `client/src/index.css` (`--wave-from`, `--wave-to`, `--wave-unplayed`, `--wave-silence`, `--wave-playhead`, `--wave-lane` in the light `:root` and the dark media block)
- Test: `client/src/components/waveform.test.ts`, `client/src/components/Waveform.test.tsx`. Unit and jsdom tests catch geometry, states and attributes. They cannot judge the glow's look, which the manual check covers.

**Approach:**
1. Token values from the mockups. Light: from `#ff5f05` to `#e0287a`, unplayed ink at 20 %, silence line ink at 18 %, playhead `#13294b`, lane `var(--sunken)`. Dark: from `#ff7a33` to `#ff3d8b`, unplayed white at 18 %, silence line white at 15 %, playhead `#ffffff`, lane transparent.
2. Glow settings from the colour-scheme hook (KTD7): dark uses blur 3 and alpha 0.75, light blur 2.5 and alpha 0.5. The hook guards a missing `matchMedia` the way `ProjectPage.tsx` does.
3. Lane 56 px tall with an 8 px radius in CSS. The gradient runs from the start to the playhead, as in the mockup. The playhead is 2 px with round caps.
4. A missing or invalid outline (decoded with `isOutline`) draws the plain lane: the centre line, the played part of it in the gradient, and the playhead (R4).
5. The quiet label is a small pill on its own row above the lane, right-aligned as in the mockup's `.wlabel` row, using the mockup's `.quiet` look with theme tokens (KTD8). It never narrows the lane, so the lane keeps the full measured width at 360 px (R5).

**Patterns to follow:** `client/src/components/LevelSliders.tsx` with `levelSliders.css` (component plus its own stylesheet), the `ResizeObserver` guard in `client/src/projects/VersionTree.tsx`, and `formatDuration`.

**Test scenarios:**
- Bars for width 640 from 256 points give 160 bars, each the max of its points. Width 300 gives 75 bars. Width 2,000 gives 256 bars.
- Points of 0 give no bar, the dashed centre line is always present, and a nonzero point gives at least the minimum height.
- Covers AE1. An outline silent for the first 45 s of a 111 s recording renders "quiet until 0:45". One starting 2 s in renders no label. `showQuietLabel={false}` renders none.
- At `positionMs` 44,000 of 111,000, bars whose centre is left of the playhead use the played gradient fill and the rest the unplayed fill, and the playhead sits at about 40 % of the width.
- Covers AE4. A null outline renders the plain lane, not an empty element, and still renders the slider.
- An invalid outline string, such as truncated base64, renders the plain lane without throwing.
- Two waveforms on one page reference different gradient and filter ids.
- Covers AE3. With a fake `matchMedia` reporting dark, then firing a change to light, the glow filter switches from blur 3 and alpha 0.75 to blur 2.5 and alpha 0.5.

**Verification:** Tests pass. In a local dev page (not committed) the component matches the mockups in both system themes at phone and desktop widths.

---

### U5. Waveform component: seeking and accessibility

**Goal:** Click, tap and keyboard report seek times, and screen readers announce position and name.

**Requirements:** R6, R7, AE2 (KTD9)

**Dependencies:** U4

**Files:**
- Modify: `client/src/components/Waveform.tsx`, `client/src/components/waveform.ts`
- Test: `client/src/components/Waveform.test.tsx`, `client/src/components/waveform.test.ts`

**Approach:** A pointer handler converts `clientX` against the element's bounding box to a time. A key handler covers ArrowLeft/ArrowDown and ArrowRight/ArrowUp (±5 s, clamped), Home and End, and prevents the default scroll. The component calls `onSeek` only and never changes its own position. The parent's next `positionMs` moves the playhead.

**Execution note:** Implement test-first with Testing Library and `user-event`.

**Patterns to follow:** the `aria-valuetext` wording in `client/src/components/LevelSliders.tsx` (a native range input, so the custom `role="slider"` key handling here is new; follow the WAI-ARIA slider pattern).

**Test scenarios:**
- Covers AE2. A 111,000 ms recording at 44,000: a click at 75 % of a mocked 400 px box reports about 83,250, and End reports 111,000.
- Home reports 0. ArrowRight reports 49,000 and ArrowLeft 39,000. ArrowRight at 109,000 reports 111,000, not more.
- A click left of the box start reports 0.
- The slider has `aria-valuenow` 44, `aria-valuemin` 0, `aria-valuemax` 111, `aria-valuetext` "0:44 of 1:51", an accessible name of the recording's name, and `tabIndex` 0.
- With `durationMs` null, the lane is `aria-disabled`, and clicks and keys call nothing.
- The component never creates or touches an audio element (no `Audio` constructor call during render or seek).

**Verification:** Tests pass. Keyboard-only use in the local dev page moves focus to the slider and reports seeks.

---

### U6. Backfill script for existing recordings

**Goal:** raburt3 can fill in outlines for every ready audio recording on the live site, safely and repeatably.

**Requirements:** R10, AE5 (KTD2, KTD5)

**Dependencies:** U1, U2

**Files:**
- Create: `server/src/scripts/backfillOutlines.ts`
- Modify: `server/package.json` and root `package.json` (a `backfill:outlines` script, beside `convert:dm87`)
- Modify: `docs/setup.md` (a short runbook section after 7b, with the dry run, `--apply`, `--env-file .env.production` and the ffmpeg prerequisite) and the one-off scripts paragraph in `docs/api.md`
- Test: `server/test/backfillOutlines.test.ts`. The test uses mongodb-memory-server, a local HTTP server standing in for the presigned URL (as `convertDm87Stems.test.ts` does), and an injected decoder. That catches selection, idempotence, counts and error handling. It misses real ffmpeg decoding, which raburt3's dry run and apply exercise.

**Approach:**
1. Structure as `convertDm87Stems.ts`: an exported function taking `{ mode, storage, decode, log }`, plus a `main()` that loads `--env-file` through `loadSeedEnvFile`, checks the required settings by name only, connects, and prints link-free errors.
2. Selection: `status: 'ready'`, audio (`AUDIO_KIND`), `key` present, `outline` absent.
3. Dry run: check that ffmpeg runs (`ffmpeg -version`), so a missing ffmpeg shows before `--apply`. Print the count to fill and the count that already has one. Write nothing (AE5).
4. Apply: one recording at a time. Presign, download to an `mkdtemp` file, decode, then `updateOne` conditional on the outline still being absent and the recording still ready. The temp directory is removed in `finally`. A recording that fails to download or decode is counted and skipped and stays a plain lane. Print counts of filled, skipped (already had one, or changed meanwhile) and failed, and exit non-zero when any failed.
5. The default decoder spawns ffmpeg with mono 32-bit float output at the native rate to stdout and streams the chunks into the U1 accumulator. stderr is discarded.

**Execution note:** Implement test-first with an injected decoder, then add the ffmpeg adapter last.

**Patterns to follow:** `server/src/scripts/convertDm87Stems.ts` (modes, `missingSettings`, `withoutLinks`, run-as-script guard) and its test's local S3 stand-in.

**Test scenarios:**
- Covers AE5. A dry run over 3 ready audio recordings without outlines, 1 with one, 1 MIDI, 1 pending and 1 `deleting` reports "3 to fill, 1 already have one", calls no decoder, and changes no document.
- Apply over the same data sets outlines on exactly the 3, each passing `isOutline`, and reports 3 filled.
- A second apply reports 0 to fill and changes nothing.
- A decoder that throws for one of the 3 leaves that recording without an outline, fills the other 2, reports 1 failed, and sets a non-zero exit code.
- A recording given an outline between selection and write is left untouched and counted as skipped.
- Output lines contain only counts: no ids, keys, file names, temp paths or URLs, even on errors.
- Missing settings are reported by name, with no values printed.
- The ffmpeg adapter, given a fake spawn that emits float32 chunks, feeds them to the accumulator. A non-zero exit rejects.

**Verification:** Tests pass. `npm run backfill:outlines` with no `--env-file` and no local database fails with a clear settings message rather than a stack trace.

---

## Verification Contract

| Gate | Command (repo root) | Proves |
|---|---|---|
| Unit and route tests | `npm test` | U1-U6 scenarios, plus no regressions in upload, recordings and version-list tests |
| Lint | `npm run lint` | oxlint clean |
| Types | `npm run typecheck` | shared, server and client agree on the new fields |
| Build | `npm run build` | client bundle and server `dist` build with the new shared export |
| Seam check | review the PR diff | no change under `client/src/projects/*Page.tsx`, `client/src/my/`, `Layout.tsx`, `Mixer.tsx`, `playback.ts` or `mixer.ts` (R11) |
| Manual look | local dev page, not committed | U4 matches `.playwright-mcp/004-waveforms.html` (dark) and `005-waveform-glow-light.html` (light, L2) at 360 px and 1,000 px. AE3 by switching the OS theme. AE1 using an outline built from the local `Dm87 4 Guitar solo.flac` |
| Manual upload | local dev with the S3 stand-in from `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md` | picking a FLAC, a WAV and an MP3 sends an outline on confirm. A file the browser cannot decode still uploads without one |

The production backfill is not part of this PR's verification. raburt3 runs the dry run and then `--apply` after merge and deploy (R10).

---

## Definition of Done

- U1-U6 are complete with their test scenarios passing, and every gate above is green.
- R1-R11 are traceable to a unit, and AE1-AE5 are covered by a named test or manual check.
- `docs/api.md` and `docs/setup.md` describe the outline field and the backfill runbook.
- No page renders the waveform, and the diff touches none of #96's files (R11).
- Dead-end or experimental code from abandoned attempts is removed, and the local dev page used for the manual look is not committed.
- One PR is open against `main` with the session-settled decisions named in its description. It is not merged until raburt3 asks.

---

## Scope Boundaries (planning)

### Deferred to Follow-Up Work

- Placing the component in the mixer, the persistent player and version cards, and syncing `positionMs` to playback (Stage 3 integration PR).
- `outline` for a pre-stems version's full mix on `ContributionDto`. Stage 3 adds it with the same projection if version cards need it.

### Considered and not built

- Drag-to-scrub. R6 asks for click or tap, and nothing needs drag before Stage 3 wires real playback. Revisit if Stage 3 testing shows people trying to drag.
- Backfilling missing `durationMs` from the same ffmpeg pass. It is not requested, and the waveform already falls back to a plain, disabled lane. Revisit if Stage 3 finds many stems without a length.
- A size cap that skips outline measurement for very large files. The single-slot queue already bounds memory to one decode. Revisit if phone testing shows a crash on one 100 MB file.
- Server-side re-measurement of uploaded outlines. The outline is cosmetic (Dependencies / Assumptions), and the shape check is the agreed bound.

---

## Risks & Dependencies

| Risk | Mitigation |
|---|---|
| A browser cannot decode a format the server accepts (e.g. FLAC on older Safari, ALAC) | The pick still succeeds without an outline (KTD3), the recording draws as a plain lane (R4), and the backfill can fill it later |
| A full decode at pick time is slow or memory-heavy on phones. `AudioPicker` shows "Reading the files…" until every picked file is measured, so several large stems can take noticeably longer than on desktop | One file at a time with a timeout (KTD3), and decode failure is non-fatal. Measure on a phone in the manual upload check, and raise it with raburt3 if the wait is long |
| ffmpeg missing or an old build on raburt3's machine | The dry run checks it first. Failures are counted per recording, never fatal to the rest |
| Merge overlap with #96 and #89 | Edits stay inside the sections named under Shared-file overlap. Rebase onto `main` before opening the PR, never force-push a shared branch |
| Browser and backfill outlines differ slightly for the same file | Same algorithm and downmix (KTD2). The leftover differences come from resampling and are invisible at bar resolution |

---

## Open Questions

