---
title: Stems - Plan
type: feat
date: 2026-12-13
topic: stems
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Stems - Plan

## Goal Capsule

- **Objective:** Whoever finishes a song on Exquisite Chorus can rebalance, fix or replace any one part without undoing everyone else's work, and contributors still hear "the song so far" when they build on a version.
- **Means:** Every new version carries its parts as separate labelled stems instead of one baked-in mix; a finished mix becomes an optional extra.
- **Product authority:** raburt3 (GitHub issue #91). The persistent player (#96), waveforms (#97) and keeping recordings outside a project (#95) are related but not active scope.
- **Open blockers:** none.
- **Execution profile:** one pull request covering U1–U10 (see Implementation Units); the Dm87 conversion script ships in it, and raburt3 runs it against production after the deploy.
- **Stop conditions:** stop and ask if the offline Dm87 check (U9, residual below −60 dB) fails for v1, v2 or v4 and keeping that version's old mix as its finished mix (R20) would not be acceptable, if the Mastering icon's licence is not CC BY, or if a settled Key Decision proves unbuildable.
- **Who finishes:** the implementing agent builds, verifies and opens the PR; raburt3 reviews, merges, and runs the Dm87 conversion.

---

## Product Contract

### Summary

A version becomes a set of labelled stems, each bounced from the song's first beat, and it plays every stem along its line together.
Contributors can add stems, leave earlier ones out, or upload edited copies that keep the original player's credit.
Each version can save a level balance and carry an optional finished mix, anyone can download the stems for their own DAW, and the Dm87 demo is converted in place to stems.

### Problem Frame

Everything uploaded to Exquisite Chorus is unfinished by definition, and finishing a song means production, mixing and mastering.
Today every version is one file with every part baked in ("Upload the whole song with your part added"), so a mix engineer who wants the bass quieter has to resort to EQ tricks on the full mix or dig back through older versions for a cleaner copy.
That makes the app's own goal, getting songs finished, harder than it should be.

Contributors already work around the rule in the other direction: the grader's Dm87 v5 is a 12-second bass part on its own, sent where a full mix was asked for.
The launch plan rejected "single stems as versions" because a version should sound like the song so far; this plan keeps that property by playing every stem along a version's line together.

### Actors

- A1. Contributor: builds on a version by adding stems, leaving some out, or uploading edited copies.
- A2. Finisher: a contributor whose part is Production, Mixing or Mastering; works mostly by editing earlier stems or adding a finished mix.
- A3. Project owner: starts a project with version 1's stems.
- A4. Listener: anyone viewing a version, who plays it, adjusts the mixer, or downloads the stems.

### Key Decisions

- **Stems are the default; a finished mix is an optional extra.** Baked-in mixes block finishing. Governs R1, R13. (session-settled: user-directed — chosen over keeping full mixes as the default: mixing and mastering are nearly impossible on baked-in tracks.)
- **Finishing happens both in the app and in a DAW.** The app saves a level balance per version, and stems download for real production work. Governs R11, R12, R15. (session-settled: user-directed — chosen over DAW-only and app-mixer-only.)
- **Building on a version may add, leave out, or replace earlier stems with edited copies.** Production and Mixing are almost by definition re-uploads of other people's parts. Governs R4, R5, R6. (session-settled: user-directed — chosen over add-only and add-or-leave-out.)
- **Every stem is bounced from the song's first beat.** No per-stem offsets. Governs R2, R3. (session-settled: user-approved — chosen over per-stem offsets and offsets as a fix-up.)
- **Stem labels replace "What did you add?".** A version's added parts come from its stems, which also removes the pre-selection confusion in #93. Governs R7, R8. (session-settled: user-approved — chosen over keeping both pickers and free-text names only.)
- **An edited stem keeps its label and original credit, and is tagged with what the editor did.** Option A of the sketch: "Bass — Kai, mixed by Jo". Governs R6, R7, R16. (session-settled: user-approved — chosen over a version-level process picker and treating edits as new stems, which lost the player's credit.)
- **A finished mix, when present, is what plays first.** Governs R14. (session-settled: user-directed — chosen over always playing stems and letting the author pick.)
- **Old full-mix projects stay mix-only.** *Superseded 2026-12-14 by `docs/plans/2026-12-14-1530-feat-open-mix-only-projects-plan.md`: old projects now take new versions, each old version playing its full mix as one stem.* Governs R18. (session-settled: user-directed — chosen over converting every old mix into one stem and over starting fresh.)
- **Dm87 is converted in place, keeping its versions and history, including the guitar solo and the grader's branch.** Governs R19, R20. (session-settled: user-directed — chosen over rebuilding Dm87 as a new project and over leaving it mix-only.)
- **Every new version uploads at least one file.** A version that only rebalances or leaves stems out cannot be sent; in-app balance refines your own version. Governs R21. (session-settled: user-directed — chosen over allowing file-less versions tagged with a studio part.)
- **Only a version's author sets its balance and its finished mix.** Mastering someone else's version means sending a new version of that project that keeps every stem and adds a finished mix. Governs R11, R13. (session-settled: user-approved — confirmed in the scoping summary after raburt3 checked the mastering case.)

### Requirements

**Stems in a version**

- R1. Every new version carries its audio as one or more stems; a version that adds only MIDI or Lyrics may still carry no audio, as today.
- R2. Every stem must start at the song's first beat, and the upload screen says so before the first file is picked.
- R3. A stem whose length differs markedly from the version's other stems gets a warning that the sender can dismiss; it is never refused for its length.
- R4. A version plays every stem along its line together: its own stems plus every earlier stem it kept, so it sounds like the song so far.
- R5. When building on a version, the contributor can leave out any stem the base version plays; the base version and its other children keep that stem, and leaving a stem out does not bring back the need it filled.
- R6. The contributor can replace any stem the base version plays with an edited copy; the edit keeps the stem's labels and its original player's credit, and records who edited it and what they did; an edit of an edit keeps the whole chain of editors.

**Labels, parts and needs**

- R7. Every stem the sender uploads is labelled with one or more parts from the shared vocabulary, plus an optional name, never with a studio part (Production, Mixing, Mastering); every edit, and every finished mix, is tagged with one or more parts describing the work done (such as Mixing, Production or Mastering).
- R8. A version's added parts are its new stems' labels plus the tags on its edits and its finished mix; MIDI and Lyrics count as added parts only when the version uploads no audio, and needs are filled from these parts by the existing rule.
- R9. Version 1's parts come from its stem labels, so version 1 lists its parts like any other version.
- R10. "Mastering" is added to the Studio group of the parts vocabulary, with the Noun Project VU-meter glyph icon (2375524, ing.mixa) credited like the others.

**Balance, finished mix and playback**

- R11. A version's author can save a level balance (volume and mute) for every stem the version plays; a new version starts from its base version's balance.
- R12. Whenever a version's stems play, they play at its saved balance, and a listener can change levels in the mixer for themselves without saving anything.
- R13. A version's author can attach one optional finished mix to their own version when sending it, and later replace or remove it; nobody can attach one to someone else's version.
- R14. When a version has a finished mix, playing the version plays the finished mix first, and the listener can switch to the stems.
- R15. Anyone who can view a version can download all the stems it plays in one action, named by part and player, together with its finished mix and its MIDI and text files.

**Credit and Exquisite**

- R16. Each stem shows its labels, its original player and, for an edit, who edited it and what they did, wherever the version's stems are listed.
- R17. A stems version is Exquisite only when every stem it plays, and its finished mix if it has one, is a lossless upload; the other Exquisite conditions are unchanged.

**Sending**

- R21. Every new version uploads at least one file: a new stem, an edit, a finished mix, or a MIDI or text file.

**Old projects and the demo**

- R18. *Superseded 2026-12-14 by `docs/plans/2026-12-14-1530-feat-open-mix-only-projects-plan.md`, which opens old projects (each old version plays its full mix as one stem).* Projects created before stems keep their full-mix versions viewable, playable, downloadable, closable and deletable, but take no new versions.
- R19. Dm87 is converted in place into a stems project: v1 (CS) becomes separate Drums and 303 stems, v2 (409) the Bass stem, v4 (RAB) the isolated guitar solo stem built on v2, and v5 (UIUC Web) its 12-second bass as a stem over v1's kept Drums and 303, with its MIDI file unchanged.
- R20. After the Dm87 conversion, every version keeps its number, author, note, approval and parent; v1, v2 and v4 played as stems at their saved balance keep the same balance between parts as their old mixes (overall loudness may differ), and any of them that fails that check keeps its old mix as its finished mix. v5 is exempt, because it now plays over v1's stems.

### Key Flows

- F1. Building on a version with stems
  - **Trigger:** A contributor chooses "Add to this version" on version N.
  - **Actors:** A1, A2
  - **Steps:** The page lists every stem version N plays, each with its credit and a choice of keep, leave out, or replace with an edit; the contributor adds new stems and labels them, tags each edit with what they did, previews everything in the mixer, optionally saves a balance and a finished mix, and sends.
  - **Outcome:** The new version plays its kept, edited and new stems together; version N is unchanged.
  - **Covered by:** R4, R5, R6, R7, R8, R11, R13, R21

- F2. Listening to and taking a version away
  - **Trigger:** A listener opens a version.
  - **Actors:** A4
  - **Steps:** Play starts the finished mix if there is one, otherwise the stems at the saved balance; the listener can switch to the stems, change levels for themselves, and download everything.
  - **Outcome:** The listener hears the version as its author intended and can take the stems to a DAW.
  - **Covered by:** R12, R14, R15, R16

- F3. Starting a project
  - **Trigger:** An owner starts a project.
  - **Actors:** A3
  - **Steps:** The owner uploads one or more stems bounced from the first beat, labels each, and optionally adds a finished mix.
  - **Outcome:** Version 1 lists its parts from its stem labels.
  - **Covered by:** R1, R2, R7, R9, R13

### Acceptance Examples

- AE1. **Covers R5, R6, R7, R8, R16.** Given Copper Wire v3 plays Ana's Guitar and Vocals, Kai's Bass and Maya's Drums, when Jo builds v4 by keeping Ana's stems, replacing Kai's bass and Maya's drums with edits tagged Mixing, and adding a new Shaker stem labelled Percussion, then v4 lists "added Percussion, Mixing", its stem list shows "Bass — Kai, mixed by Jo" and "Drums — Maya, mixed by Jo", and v3 still plays Kai's and Maya's original stems.
- AE2. **Covers R5.** Given v2 plays a Bass stem, when someone builds v3 on v2 and leaves the bass out, then v3 plays without it, and v2 and any other version built on v2 still play it.
- AE3. **Covers R3.** Given a version's stems are 1:51 long, when a sender adds a 12-second stem, then they see a warning about the length mismatch and can still send it.
- AE4. **Covers R8, R13, R14.** Given Jo's v4 has no finished mix, when Lee masters it, Lee sends v5 on v4 keeping every stem and attaches a finished mix tagged Mastering; v5 lists "added Mastering", v4 still has no finished mix, and playing v5 starts the finished mix.
- AE5. **Covers R17.** Given every stem a version plays is FLAC but its finished mix is an MP3, when the Exquisite conditions are checked, then the version is not Exquisite.
- AE6. *Superseded with R18.* **Covers R18.** Given a project created before stems, when a contributor opens it, then they can play and download its versions but cannot send a new one.
- AE7. **Covers R19, R20.** Given Dm87 after conversion, when a listener plays v4, then they hear Drums, 303, Bass and the guitar solo together, sounding as the old v4 mix did, and v4 still shows RAB, "Added a little guitar solo." and parent v2.
- AE8. **Covers R21.** Given Jo opens the contribute page on v3, when Jo leaves out the Vocals stem and changes levels but uploads nothing, then Send is unavailable with a message that a version needs at least one file.

### Success Criteria

- A finisher can turn down one part of a version, or replace it, without touching anyone else's stems and without leaving the app or their DAW workflow.
- The converted Dm87 demonstrates stems building up across versions, a branch, a solo that is silent for its first 45 seconds, and a MIDI file beside the stems; building on v5 shows the length warning for its 12-second bass.

### Scope Boundaries

**Deferred for later**

- Persistent player across pages (#96); it should play a stems version.
- Waveforms with click-to-seek (#97); they matter most for stems that are silent for long stretches, such as the Dm87 solo.
- Keeping recordings outside a project and previewing them over a version (#95).
- Pan, solo and effects in the saved balance; this plan saves volume and mute only.
- Per-stem start offsets and nudging.
- Rendering a mixdown on the server; the finished mix is always an upload.
- A per-project storage cap; current per-file and daily limits stay.

**Outside this work**

- Converting projects other than Dm87 to stems.
- Attaching a finished mix to someone else's version.
- Bringing back a stem an earlier version left out; build on a version that still has it instead.

**Considered and not built**

- A cap on stems per version for phones. Decoding is about 92 MB per 4-minute stereo stem, so ten long stems can exhaust a phone; Dm87 needs about 170 MB. No limit is built because real projects are small and the finished mix plays without decoding stems. Reports of crashes on phones, or projects passing ten stems, would change this.
- Restoring a need when its stem is left out (see R5). Needs stay under each author's control, as today.

### Dependencies / Assumptions

- The Dm87 conversion runs against production, so raburt3 runs it from a dry-run-first script; the agent has no cloud credentials.
- The isolated guitar solo was recovered from the live v4 mix: v4 equals v2's mix at 69.5% plus the solo, and subtracting the two leaves digital silence outside the solo. The recovered file must be kept somewhere durable before the conversion runs.
- The Drums, 303 and Bass stems are the originals in `Dm87.zip`; v5's 12-second bass is already a stem.
- The existing per-file limit (100 MB audio) and daily limits (50 uploads, 20 publishes) are enough for multi-stem versions; a version with many stems counts each stem as an upload.

### Sources / Research

- `docs/plans/2026-12-02-1541-feat-hosted-app-launch-plan.md` (the earlier "a version should sound like the song so far" decision) and `docs/plans/2026-11-12-001-feat-tech-stack-plan.md` ("separate tracks played together in the browser").
- `CONCEPTS.md` (Recording, Version, Need, Element, Mixer, Exquisite version), which this work changes.
- Single-mix today: `server/src/models/contribution.model.ts`, `client/src/projects/ContributePage.tsx` ("Upload your mix"), `shared/src/recordings.ts` (`mayOmitMix`, limits), `shared/src/exquisite.ts`.
- Mixer: `client/src/recordings/mixer.ts` starts every track at the same time with per-track volume and mute, no offsets, pan or solo, and saves nothing.
- Parts vocabulary: `shared/src/vocabulary.ts` (Studio has Production and Mixing, no Mastering).
- Demo: `server/src/scripts/demoAudio.ts`, and the live Dm87 project (v1 CS, v2 409, v4 RAB built on v2, v5 UIUC Web built on v1; v3 deleted).
- Sketch of the three edit-credit options: machine-local scratch, `C:/Users/User/AppData/Local/Temp/compound-engineering-197609/ce-brainstorm-visual/stems-1213/screens/001-edit-credit.html`; best effort, not a blocker if missing, and this document's requirements govern.

---

## Planning Contract

Product Contract preservation: changed R5, R6, R7, R8, R10, R13, R19, R20 (clarified with decisions raburt3 confirmed in the plan scoping summary: left-out stems don't restore needs, credit chains, no studio labels on stems, MIDI/Lyrics parts only without audio, the chosen icon, replace/remove a finished mix, v5 over v1's stems, the meaning of "sounds the same"); added R21 and AE8 (every version uploads a file); Outstanding Questions resolved by KTD1, KTD5, KTD8, KTD4 and KTD10.

### Key Technical Decisions

- KTD1. **Each version stores the full list of stems it plays.** Every entry records the recording, its labels and optional name, the original player, the version that added it, the chain of edits (editor and tags), the stem it replaced, and its saved volume and mute. A new version copies the base version's entries it keeps, so reading what a version plays is one document read. Chosen over storing only the changes against the base version, which would make the feed, Exquisite and download walk every ancestor on each read. Governs R4, R5, R6, R11, R16.
- KTD2. **A stem belongs to the version that added it.** `Recording.project` stays the project-level claim; kept stems are referenced, never re-claimed. Deleting a version releases only the stems it added (plus its finished mix and attachments); deleting a project releases each recording once. The existing "nothing built on it" rule already stops a version whose stems are kept from being deleted. Governs R4, R5, R6.
- KTD3. **The server works out a version's added parts.** A shared rule turns new stems' labels, edit tags and finished-mix tags into `skillsAdded`, adding MIDI or Lyrics from attachments only when the version uploads no audio (R8). The client shows the same result from the same shared module and no longer sends `skillsAdded` for stems projects. Needs, `mayOmitMix`-style checks and old-version needs keep reading `skillsAdded` unchanged. Governs R7, R8, R9, R21.
- KTD4. **`Project.stems` marks stems projects; absent means mix-only.** New projects set it; the Dm87 conversion sets it. Sending a version to a project without it is refused with a shared message, and the project page explains why there is no Add button. Follows the repo's "absent field means saved before this feature" idiom. Governs R18.
- KTD5. **A send names every base stem explicitly.** The request lists each stem the base version plays as kept, left out, or replaced (with the new recording and tags), plus new stems with labels. The server refuses a request that omits a base stem or names one the base does not play, so a stale or buggy client can't drop parts silently; an old page that still sends a single mix gets a "reload the page" message. Governs R4, R5, R6, R21.
- KTD6. **Balance lives on the stem entries and the mixer starts from it.** A new version inherits each kept stem's level, an edit inherits the level of the stem it replaces, and new stems start at full volume. The author saves the balance with an author-only route modelled on the version-needs route. The Mixer takes an initial balance, keys tracks by stem recording, reports changes to authors, and computes headroom from the current levels rather than from every track at full volume. Governs R11, R12.
- KTD7. **The finished mix is a separate optional field with its own tags.** It is claimed like a stem, attached when sending or through an author-only route that also replaces or removes it, and played first through the existing single-track `playTrack` path with its Safari unlock-clip guard. A new version never inherits its base's finished mix, because every new version changes the stems (R21) and the old render would no longer match them; the contribute page says so when the base has one. Attaching later claims the recording, then sets it with a conditional update on the version, releasing the claim if the version is gone. Governs R13, R14.
- KTD8. **Download all builds one uncompressed zip in the browser.** A small store-only zip writer (no new dependency) fetches each file through its signed URL, which the CSP already allows, and names entries by order, part and player. Audio formats are already compressed, so storing costs nothing. Governs R15.
- KTD9. **Stem uploads reuse the attachment upload loop.** `uploadAttachments` and `useAttachmentUploads` are generalised to carry audio files with labels, so stems get the same resumable presign → S3 → confirm sequence and daily-limit handling. A stem whose length differs from the longest other stem by more than 2 seconds shows a dismissable warning. Governs R2, R3, R7.
- KTD10. **Dm87 is converted by a dry-run-first script that works directly on the database and S3.** It finds Dm87 by title and owner, refuses unless its versions are exactly 1, 2, 4 and 5 with the expected authors and parents, uploads the stems through the existing presign → POST → promote storage calls, creates recordings owned by each version's author, rewrites each version's stem list and balance, reuses v5's recording as its stem, and marks the project. `--apply` keeps the old premixes claimed; a separate `--release-premixes` run, made only after raburt3 has listened to the converted versions in production, releases them for the sweep, except any premix kept as a finished mix under R20. Balances come from an offline subtraction check run while building the script. It prints counts only. Chosen over going through the public API, which would need the four authors' passwords. Governs R19, R20.
- KTD11. **Exquisite reads every stem the version plays.** `losslessAudio` becomes true only when every stem and the finished mix (if any) is a lossless upload, in both server paths that compute it; the shared Exquisite rule itself is unchanged. Governs R17.

### High-Level Technical Design

How a version's stem list is built from its base (Copper Wire, AE1 and AE4):

```mermaid
flowchart TB
  V3["v3 plays: Guitar·Ana (v1) · Vocals·Ana (v1) · Bass·Kai (v2) · Drums·Maya (v3)"]
  V4["v4 by Jo: keep Guitar, Vocals · replace Bass→Bass·Kai+Jo Mixing · replace Drums→Drums·Maya+Jo Mixing · new Shaker·Jo"]
  V5["v5 by Lee: keep all five · finished mix tagged Mastering"]
  V3 -->|"copy kept entries, swap replaced ones, append new"| V4
  V4 -->|"copy all entries"| V5
  V4 -. "skillsAdded = Percussion + Mixing" .-> P4((parts))
  V5 -. "skillsAdded = Mastering" .-> P5((parts))
```

Sending a version (server side):

```mermaid
sequenceDiagram
  participant C as Contribute page
  participant S as Server
  participant DB as MongoDB
  C->>S: upload each new stem, edit, finished mix, file (presign, S3, confirm)
  C->>S: POST version (base, every base stem kept/left out/replaced, new stems, balance, finished mix)
  S->>DB: load project (must be open and a stems project) and base version
  S->>S: validate every base stem is named once; at least one file (R21)
  S->>S: build the stem list; derive skillsAdded and needs
  S->>DB: claim each new recording for the project (conditional update)
  S->>DB: save version, then compare-and-set currentVersion
  alt any step fails
    S->>DB: release only what this request claimed
  end
```

Dm87 conversion:

```mermaid
flowchart TB
  A[find Dm87 by title and owner] --> B{versions exactly 1,2,4,5 with expected authors and parents?}
  B -- no --> X[stop, print what differs]
  B -- yes --> C{--apply?}
  C -- no --> D[print planned counts only]
  C -- yes --> E[upload Drums, 303, Bass, solo; create ready recordings owned by each author]
  E --> F[rewrite each version's stem list and balance; v5 reuses its recording]
  F --> G[mark project as stems; keep old premixes]
  G --> H[raburt3 listens in production]
  H --> I[--release-premixes: release premixes not kept as finished mixes]
```

### Assumptions

- raburt3's production env file can carry the S3 credentials the conversion needs; the script names any missing variable without printing values.
- The ing.mixa VU-meter icon is licensed CC BY 3.0 like the other credited icons; U1 checks the page before committing it.
- Real projects stay at a handful of stems, so decoding every stem in the browser fits in memory (see Scope Boundaries).

### Risks

| Risk | Mitigation |
|---|---|
| Dm87's old mixes can't be matched by volume-only stems | Offline subtraction check in U9 before the script is final; a failing version keeps its old mix as its finished mix (R20) |
| A delete releases a stem that a later version still plays | KTD2's "added by this version" rule, with a test that deletes a leaf whose parent's stems it kept |
| Two sends claim the same new recording | The existing conditional claim, with a race test that forces the interleaving per `docs/solutions/best-practices/force-the-interleaving-in-mongo-race-tests.md` |
| New players reset on Safari's unlock clip | Route the finished mix through `playTrack` and keep the `isUnlockClip` guard (`docs/solutions/ui-bugs/playtrack-unlock-clip-ended-resets-player.md`) |
| The conversion leaks a connection string or signed URL into the public LLM log | Counts-only output; raburt3 runs it on their own machine (`docs/solutions/developer-experience/agent-cloud-setup-without-leaking-secrets-to-llm-log.md`) |

---

## Implementation Units

| U-ID | Title | Key files | Depends on |
|---|---|---|---|
| U1 | Mastering part and icon | `shared/src/vocabulary.ts`, `client/src/components/Icon.tsx`, `client/src/assets/icons/credits.json` | — |
| U2 | Shared stems contract | `shared/src/projects.ts`, `shared/src/stems.ts`, `shared/src/messages.ts` | U1 |
| U3 | Server models and sending | `server/src/models/*.ts`, `server/src/projects/routes.ts`, `server/src/recordings/routes.ts` | U2 |
| U4 | Server balance, finished mix, deletes, Exquisite | `server/src/projects/routes.ts` | U3 |
| U5 | Client audio plumbing | `client/src/recordings/upload.ts`, `mixer.ts`, `zip.ts`, `client/src/components/Mixer.tsx` | U2 |
| U6 | Contribute page with stems | `client/src/projects/ContributePage.tsx` | U3, U5 |
| U7 | New project with stems | `client/src/projects/NewProjectPage.tsx` | U3, U5 |
| U8 | Project page with stems | `client/src/projects/ProjectPage.tsx`, `VersionCard.tsx`, `format.ts` | U4, U5 |
| U9 | Dm87 conversion script | `server/src/scripts/convertDm87Stems.ts` | U3, U4 |
| U10 | Docs | `docs/api.md`, `CONCEPTS.md` | U3–U9 |

### U1. Mastering part and icon

- **Goal:** "Mastering" is a Studio part with the VU-meter icon and credit.
- **Requirements:** R10.
- **Dependencies:** none.
- **Files:** `shared/src/vocabulary.ts`, `client/src/components/Icon.tsx`, `client/src/assets/icons/mastering.png` (new), `client/src/assets/icons/credits.json`, `client/src/components/CreditsFooter.test.tsx`, `client/src/components/Icon.test.tsx`, `server/test/vocabulary.test.ts`.
- **Approach:**
  1. Confirm on the Noun Project page for icon 2375524 that the licence is CC BY 3.0; stop and ask if not.
  2. Take the free 200px preview, resize to 128×128 RGBA like the other icons.
  3. Add `Mastering` to the Studio group, the icon import and the credit entry; add ing.mixa to the footer test's creator allow-list.
- **Patterns to follow:** the Mixing entry in `credits.json` and `Icon.tsx`; memory note on solid glyph icons.
- **Test scenarios:**
  - The vocabulary lists 51 skills and Studio contains Mastering.
  - Every skill has an icon and exactly one credit, Mastering included.
  - The credits footer lists 55 icons and accepts ing.mixa as a creator.
- **Verification:** Mastering appears as a tile in the skill picker and as a need chip with the VU meter.

### U2. Shared stems contract

- **Goal:** One shared definition of stem entries, requests and rules that server and client both use.
- **Requirements:** R3, R7, R8, R17, R21; KTD1, KTD3, KTD5, KTD9.
- **Dependencies:** U1.
- **Files:** `shared/src/projects.ts`, `shared/src/stems.ts` (new runtime module), `shared/src/index.ts`, `shared/package.json`, `shared/src/messages.ts`, `shared/src/recordings.ts`, `server/test/stems.test.ts` (new; the shared rules run under the server's vitest like `vocabulary.test.ts`).
- **Approach:**
  1. DTO types: a stem entry (recording id, labels, name, player id and name, added-in version, edit chain, replaces, volume, muted, content type, duration), `stems`, `finishedMix` and `stems` project flag on the existing DTOs, documented field by field like `ContributionDto`.
  2. Request types: the explicit keep / leave out / replace list (KTD5), new stems with labels, balance, finished mix with tags.
  3. `stems.ts` rules: added parts from labels and tags (R8), no studio parts as stem labels (R7), the at-least-one-file check (R21), the 2-second length rule (KTD9), and "every stem lossless" (R17). It imports types only, because the server loads shared modules without rewriting import paths: callers pass already-resolved inputs (each file's lossless flag from `isLosslessType`, attachment parts mapped with `PART_FOR_KIND`), and it declares its own studio-work list (Production, Mixing, Mastering) typed against `Skill`.
  4. Shared messages for the new refusals; reword `MIX_REQUIRED` for stems projects while keeping the old text for mix-only paths.
  5. Register `stems.ts` in the package exports with types and default, keeping it a leaf module.
- **Patterns to follow:** `shared/src/recordings.ts` (`mayOmitMix`), `shared/src/exquisite.ts`, the export rule in `shared/package.json`.
- **Test scenarios:**
  - Covers AE1. New Percussion stem plus two edits tagged Mixing gives added parts Percussion and Mixing.
  - Covers AE4. A finished mix tagged Mastering with every stem kept gives Mastering.
  - A MIDI attachment adds MIDI only when the version uploads no audio; with a bass stem it adds only Bass.
  - A stem labelled Mixing is refused; Bass plus Other studio skill is allowed.
  - Covers AE8. Keeping and leaving out stems with no upload fails the at-least-one-file check.
  - Covers AE3. Stems of 111 s and 12 s trigger the length warning; 111 s and 110 s do not.
  - Covers AE5. All FLAC stems with an MP3 finished mix is not lossless.
  - Every entry of the studio-work list is in the vocabulary's Studio group.
- **Verification:** server and client typecheck against the new types.

### U3. Server models and sending

- **Goal:** Projects and versions are created with stems, validated against the base version, and refused on old projects.
- **Requirements:** R1, R2, R4–R9, R18, R21; F1, F3; KTD1–KTD5.
- **Dependencies:** U2.
- **Files:** `server/src/models/contribution.model.ts`, `server/src/models/project.model.ts`, `server/src/projects/routes.ts`, `server/src/recordings/routes.ts`, `server/src/versionNeeds.ts`, `server/test/fixtures.ts`, `server/test/stemsSend.test.ts` (new), and the suites that build versions through `withMix` (`projects`, `branchNeeds`, `versionNeeds`, `attachments`, `collaboration`, `exquisiteBadge`, `limits`, `notes`, `inputEdgeCases`, `recordings`).
- **Approach:**
  1. Models: stem entries and finished mix on `Contribution` (with a sparse index on stem and finished-mix recordings), `stems` on `Project`, all in fields, schema and DTO.
  2. `POST /projects`: accept labelled stems for v1, claim each, set `stems: true`, derive v1's `skillsAdded` from its labels.
  3. `POST /projects/:id/contributions`: refuse mix-only projects; resolve the base version's stem list; validate KTD5; build the new list (KTD1, KTD6 inheritance); derive `skillsAdded` and needs (KTD3); claim new recordings through `claimFiles`; keep the existing save, re-check and compare-and-set; release only what this request claimed on failure.
  4. `canPlay`: also match stem and finished-mix recordings.
  5. Migrate the existing suites: turn `withMix` in `server/test/fixtures.ts` into a stems helper that sends one labelled audio stem for `POST /projects` and, for contributions, keeps every base stem and adds one labelled stem (labels from the old `skillsAdded`). Mix-only behaviour is tested only on projects inserted without the stems flag.
- **Execution note:** write the send contract test first (AE1, AE2, AE8), then the race test with a forced interleaving.
- **Patterns to follow:** `claimFiles` / `releaseClaimed` and the compare-and-set in `server/src/projects/routes.ts`; `attachmentsByVersion` for DTO enrichment; `server/test/attachments.test.ts` app setup with mocked S3.
- **Test scenarios:**
  - Covers AE1. Building v4 on v3 with keeps, two edits and a new stem stores five entries with credits and edit chains, and v3 is unchanged.
  - Covers AE2. Leaving the bass out of v3 removes it from v3's list only; v2 and its other children still play it.
  - A request that omits one of the base's stems is refused with the reload message.
  - A request that names a stem the base does not play is refused.
  - Covers AE8. A send with no upload is refused with the at-least-one-file message.
  - Covers AE6. Sending to a project without the stems flag is refused, and its versions still play.
  - A new project with Drums and 303 stems lists both as v1's parts.
  - A stem labelled with a studio part is refused.
  - Each new stem counts against the daily upload limit; the publish limit counts the version once.
  - Race: a second send that claims the same new recording after the first's claim but before its save gets a conflict and releases only its own claims (forced interleaving, not `Promise.all`).
  - A failed compare-and-set releases the new stems and leaves kept stems attached.
  - A listener can play a kept stem through a later version; a stranger to the project still can't play an unpublished recording.
- **Verification:** the server suite passes with the new tests, and the migrated suites keep the same needs, attachment and delete outcomes as before.

### U4. Server balance, finished mix, deletes, Exquisite

- **Goal:** Authors save balances and manage finished mixes; deletes release only owned files; Exquisite covers stems.
- **Requirements:** R11, R13, R14, R17; KTD2, KTD6, KTD7, KTD11.
- **Dependencies:** U3.
- **Files:** `server/src/projects/routes.ts`, `server/test/stemsVersion.test.ts` (new), `server/test/exquisite.test.ts`, `server/test/exquisiteBadge.test.ts`, `server/test/attachments.test.ts`.
- **Approach:**
  1. Author-only balance route: volumes 0–1 and mute per stem the version plays; unknown stems refused.
  2. Author-only finished-mix route: attach, replace (release the old one), remove; tags required and validated like edit tags.
  3. `versionFiles` returns only stems added by that version, plus finished mix and attachments; project delete releases a de-duplicated set.
  4. `losslessAudio` in the feed and the version list checks every stem and the finished mix.
- **Patterns to follow:** `PUT /projects/:id/contributions/:version/needs`; `releaseForRemoval` / `removeReleased`.
- **Test scenarios:**
  - The author saves a balance and the version's DTO returns it; another user gets 403.
  - Covers AE4. The author attaches a finished mix to v5; Lee cannot attach one to Jo's v4.
  - Replacing a finished mix releases the old recording to the sweep; removing it leaves the version playing stems.
  - Attaching a finished mix to a version deleted in the meantime releases the new recording instead of leaving it claimed.
  - Deleting a leaf version releases its own new stems and edits but not the stems it kept.
  - Deleting a project removes each stem's file once even when several versions play it.
  - Covers AE5. A version with FLAC stems and an MP3 finished mix is not Exquisite; with a FLAC finished mix it is (given the other conditions).
- **Verification:** the version and project delete tests in `attachments.test.ts` still pass alongside the new ones.

### U5. Client audio plumbing

- **Goal:** The client can upload labelled stems, mix them from a saved balance, and zip them for download.
- **Requirements:** R3, R11, R12, R15; KTD6, KTD8, KTD9.
- **Dependencies:** U2.
- **Files:** `client/src/recordings/upload.ts`, `client/src/recordings/useAttachmentUploads.ts`, `client/src/recordings/mixer.ts`, `client/src/components/Mixer.tsx`, `client/src/recordings/zip.ts` (new), `client/src/recordings/download.ts`, and their tests (`upload.test.ts`, `mixer.test.ts`, `components/Mixer.test.tsx`, `zip.test.ts` new).
- **Approach:**
  1. Generalise the attachment upload loop and hook to carry audio stems with labels, keeping resume-from-first-unconfirmed behaviour.
  2. Mixer: optional initial balance and change callback; stable track ids per stem recording; headroom computed from current levels.
  3. Store-only zip writer producing a Blob from named byte arrays, plus a "save all" helper that fetches each signed URL in turn. Every entry name passes one sanitiser that makes it a single flat file name (path separators, `..`, reserved characters and Windows reserved names replaced, length capped, collisions numbered), because player names and file names are other users' free text.
- **Patterns to follow:** `uploadAttachments` resume logic; `startTracks` and `headroomGain` in `mixer.ts`; `saveFromUrl` in `download.ts`.
- **Test scenarios:**
  - An upload of three stems that fails on the second resumes from the second and keeps the first's recording id.
  - The Mixer starts at a given balance and reports a volume change with the stem's id.
  - With two tracks at volume 0.5, headroom is computed from the scaled sum, not the full-volume sum.
  - The zip writer produces an archive whose entries, names and bytes read back correctly (check the central directory and CRCs).
  - Save-all falls back to reporting the failing file instead of opening several tabs.
  - A player named `../evil` and an attachment named `a/b.mid` produce flat entries with no separators or `..` segments.
- **Verification:** client unit tests pass; existing attachment uploads still work unchanged.

### U6. Contribute page with stems

- **Goal:** Contributors build on a version by keeping, leaving out, replacing and adding stems.
- **Requirements:** R2–R8, R11, R13, R21; F1; AE1–AE3, AE8.
- **Dependencies:** U3, U5.
- **Files:** `client/src/projects/ContributePage.tsx`, `client/src/projects/contributePage.css`, `client/src/projects/ContributePage.test.tsx`, `client/src/api/client.ts`.
- **Approach:**
  0. On a mix-only or closed project, show the project page's explanation instead of the form, so nothing is uploaded only to be refused.
  1. Replace "Upload your mix" and "What did you add?" with the base version's stem list (keep / leave out / replace, each with credit) and an "Add stems" list with label pickers.
  2. Edits ask "What did you do?" with studio-work chips; new stems offer every part except Production, Mixing and Mastering (R7). A stem without a part or an edit without a tag keeps Send disabled with a message on that row.
  3. Show the derived added parts read-only, the bounce-from-the-first-beat instruction, and the length warning.
  4. The mixer plays the base stems at their balance plus local new stems and edits; the sender's levels become the new version's balance.
  5. Optional finished mix with tags; send through the generalised upload loop, then the KTD5 request.
- **Patterns to follow:** current send phases and retry handling in `ContributePage.tsx`; `SkillPicker` tiles.
- **Test scenarios:**
  - Covers AE1. Keeping two stems, replacing two with edits tagged Mixing and adding a Percussion stem sends the expected request and shows "added Percussion, Mixing".
  - Covers AE2. Leaving a stem out removes it from the mixer and the request marks it left out.
  - Covers AE3. Adding a 12-second stem to 111-second stems shows the warning, and Send still works.
  - Covers AE8. With nothing uploaded, Send is unavailable with the at-least-one-file message.
  - A failed second stem upload retries from that stem without re-uploading the first.
  - A studio part is not offered as a stem label.
  - Controls are reachable by keyboard and each stem row has an accessible name including part and player.
- **Verification:** the page's tests pass, and a local browser run sends AE1's version.

### U7. New project with stems

- **Goal:** Owners start a project with one or more labelled stems and an optional finished mix.
- **Requirements:** R1, R2, R7, R9, R13; F3.
- **Dependencies:** U3, U5.
- **Files:** `client/src/projects/NewProjectPage.tsx`, `client/src/projects/newProjectDraft.ts`, `client/src/projects/newProjectPage.css`, `client/src/projects/NewProjectPage.test.tsx`, `client/src/projects/newProjectDraft.test.ts`.
- **Approach:** the track step becomes a stem list with labels (and the optional finished mix); the review step lists them; publish uploads through the generalised loop. Stem labels are not stored in the draft, matching how files are already re-picked after a refresh; bump the draft version only if its shape changes.
- **Patterns to follow:** the current three-step flow and `REPICK_NOTICE`.
- **Test scenarios:**
  - Two labelled stems publish as v1 with both parts listed.
  - A stem with no label blocks moving to the next step with a message.
  - A refresh keeps the text details and asks to re-pick the stems.
- **Verification:** the page's tests pass, and a local browser run creates a two-stem project.

### U8. Project page with stems

- **Goal:** Listeners hear, inspect and download stems versions; authors save balances and manage finished mixes; old projects explain themselves.
- **Requirements:** R4, R9, R11–R16, R18; F2; AE4, AE6, AE7.
- **Dependencies:** U4, U5.
- **Files:** `client/src/projects/ProjectPage.tsx`, `client/src/projects/VersionCard.tsx`, `client/src/projects/format.ts`, `client/src/projects/versionTree.ts`, `client/src/projects/demoProject.ts`, `client/src/projects/projectPage.css`, and tests `ProjectPage.test.tsx`, `format.test.ts`, `versionTree.test.ts`.
- **Approach:**
  1. Play starts the finished mix when present (through `playTrack`), otherwise the stems in the mixer at the saved balance; a switch moves between them.
  2. Each version lists its stems with labels, player and edit chain; "In this mix" comes from the stems actually played, so v1 lists its parts.
  3. Authors see "Save balance" and finished-mix attach/replace/remove; others change levels for themselves only.
  4. "Download all" saves the zip from U5.
  5. Mix-only projects hide Add and say they were made before stems.
- **Patterns to follow:** current Play / Download / mixer wiring in `ProjectPage.tsx`; `VersionAttachments.tsx` for per-file listing.
- **Test scenarios:**
  - Covers AE4. A version with a finished mix plays it first; the switch plays stems.
  - A stems version lists "Bass — Kai, mixed by Jo".
  - The author saves a changed balance; a non-author's change is not sent.
  - Download all requests every stem, the finished mix and the attachments.
  - Covers AE6. A mix-only project has no Add button and shows the explanation.
  - A version that left a stem out doesn't list it under "In this mix".
- **Verification:** the page's tests pass, and a local browser run plays, rebalances and downloads a stems version.

### U9. Dm87 conversion script

- **Goal:** raburt3 can convert the live Dm87 project to stems with one dry run and one apply.
- **Requirements:** R19, R20; KTD10.
- **Dependencies:** U3, U4.
- **Files:** `server/src/scripts/convertDm87Stems.ts` (new), `server/src/scripts/demoAudio.ts`, `server/package.json`, `package.json`, `server/test/convertDm87Stems.test.ts` (new), `server/test/demoAudio.test.ts`, `docs/setup.md`.
- **Approach:**
  1. Offline first: using the live mixes already downloaded and the originals in `Dm87.zip`, solve each version's stem levels and confirm the residual is below −60 dB for v1, v2 and v4; record the levels in the script and note any version that must keep its mix as a finished mix.
  2. Script: `--env-file` and `--apply` like `convertVersionNeeds.ts`; takes the folder of stem files; checks project and versions before writing; idempotent when re-run after a partial apply; sets `durationMs` (via `flacDurationMs`), size, content type and format on each recording it creates; `--release-premixes` is a separate, later run (KTD10).
  5. Convert `demoAudio.ts` (local and seeded instances) to send Drums and 303 as v1's labelled stems and Bass as a v2 stem with the keep list, dropping the two premix inputs, and update its `docs/setup.md` steps.
  3. Output: counts and version numbers only.
  4. Document the run steps in `docs/setup.md`: dry run, apply, listen to v1, v2 and v4 in production, then release the premixes; it needs the S3 keys and raburt3's go-ahead.
- **Execution note:** keep the recovered guitar solo file somewhere durable (next to `Dm87.zip`, untracked) before relying on it.
- **Patterns to follow:** `server/src/scripts/convertVersionNeeds.ts` and its test's snapshot-based dry-run check.
- **Test scenarios:**
  - A dry run against a seeded Dm87 writes nothing (snapshots equal).
  - An apply produces v1 with Drums and 303, v2 with Bass added, v4 with the solo built on v2, v5 with its bass over v1's kept stems and its MIDI file, and the project marked as stems.
  - Covers AE7. Each version keeps its number, author, note, approval and parent.
  - A project whose versions differ from the expected authors or parents is refused without writes.
  - A Dm87 with an extra v6 is refused without writes and the output names v6.
  - `--apply` releases no premix; `--release-premixes` releases them, except one kept as a finished mix.
  - Every converted stem has a duration.
  - `demoAudio` builds a stems Dm87 on a fresh local instance.
  - Re-running after a simulated failure partway finishes without duplicating recordings.
  - Output contains no connection string or URL.
- **Verification:** the test passes against the in-memory database with mocked S3; raburt3's production dry run prints the expected counts.

### U10. Docs

- **Goal:** The API and vocabulary docs describe stems.
- **Requirements:** all, as documentation.
- **Dependencies:** U3–U9.
- **Files:** `docs/api.md`, `CONCEPTS.md`.
- **Approach:** rewrite "Submit a contribution", "Open a project", "Exquisite versions", "Delete a version" and the endpoint table for stems and the new routes; update CONCEPTS (Recording, Version, Element, Mixer, Exquisite) and add Stem, Edit and Finished mix.
- **Test expectation:** none -- documentation only.
- **Verification:** every new route and refusal message in U3–U4 appears in `docs/api.md`.

---

## Verification Contract

| Gate | Command or check | Applies to |
|---|---|---|
| Unit and integration tests | `npm test` (server and client vitest) | all units |
| Types | `npm run typecheck` | all units |
| Lint | `npm run lint` | all units |
| Build | `npm run build` | U5–U8 |
| Local browser run | Seeded in-memory MongoDB with placeholder S3, per `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`: insert ready audio recordings for the demo users directly (as `readyFile` does) so real claims succeed; stub presign, the S3 POST and confirm to return those ids, and stub playback URLs to serve a human-made audio file from `.playwright-mcp/`. Then create a two-stem project, build AE1's version, attach a finished mix, rebalance, download all, open an old project | U6–U8 |
| Dm87 offline check | Residual below −60 dB for v1, v2 and v4 at the recorded levels | U9 |

---

## Definition of Done

- Every unit's test scenarios exist and pass, along with the existing suites, typecheck, lint and build.
- The local browser run covers every row in the Verification Contract without console errors.
- The Mastering icon's licence was checked and its credit added.
- `docs/api.md`, `CONCEPTS.md` and `docs/setup.md` match the shipped behaviour.
- No abandoned-attempt code, debug output or unused helpers remain in the diff.
- The PR is open with the Dm87 run steps in its description; merging and running the conversion are left to raburt3.
