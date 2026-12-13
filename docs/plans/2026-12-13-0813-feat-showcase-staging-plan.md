---
title: Showcase Staging - Plan
type: feat
date: 2026-12-13
topic: showcase-staging
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
---

# Showcase Staging - Plan

## Goal Capsule

- **Objective:** For the industry showcase, Exquisite Chorus demos smoothly, playback looks polished and keeps going while people browse, and sign-up proves the person owns the email address.
- **Means:** Ship the remaining showcase issues in three stages, with the independent pieces built at the same time in separate worktrees.
- **Product authority:** raburt3. This plan orders and stages issues #89, #92-#97; each stage-2 track gets its own brainstorm and plan before it is built.
- **Open blockers:** none. Email confirmation needs a mail provider and domain that raburt3 sets up when that track is planned.

---

## Product Contract

### Summary

Stage 1 lands two quick wins and closes the issue stems made obsolete. Stage 2 builds email confirmation, a waveform component and a player that keeps playing across pages in parallel. Stage 3 puts the waveform into the mixer, the player and the version cards.

### Problem Frame

The app was graded and selected for an industry showcase, and raburt3 filed issues for what would make it stronger there. Stems (#91, PR #98) and the Dm87 conversion are done. The rest is independent enough to build at once, except that the waveform (#97) and the persistent player (#96) both rework the same playback code, so two agents editing it together would collide.

### Key Decisions

- **Build waveforms, the persistent player and email confirmation in parallel.** Governs R3. (session-settled: user-directed — chosen over doing them one after another in an order picked by priority.)
- **Split the playback pair along a seam: the waveform track builds a standalone component and touches no page; the player track owns the playback wiring; a later integration step joins them.** Governs R4, R5, R6. (session-settled: user-approved — proposed when raburt3 asked whether running them in parallel was feasible.)
- **Each stage-2 track gets its own brainstorm and plan before it is built.** Governs R3. (session-settled: user-approved — confirmed in the staging summary.)

### Requirements

**Stage 1: quick wins**

- R1. "Start a project" is reachable from My projects at all times, not only when the user has no projects (#94), and the feed offers a way to see every active project, not only ones the user can contribute to (#92). Both ship as one small pull request.
- R2. #93 is closed with a note that stems removed the "What did you add?" picker it describes (PR #98).

**Stage 2: parallel tracks**

- R3. Three tracks are planned and built in separate worktrees, each with its own review and pull request: email confirmation at sign-up (#89), a waveform component (#97), and a player that keeps playing across pages (#96).
- R4. The waveform track builds a reusable waveform with click-to-seek and keyboard-accessible seeking, plus the code that computes its peaks, and changes no page.
- R5. The player track moves playback into a bar present on every page, including playing a stems version, and owns all playback wiring changes in this stage.

**Stage 3: integration**

- R6. After the waveform and player tracks merge, one pull request shows the waveform in the mixer, in the persistent player and on version cards, with click-to-seek.

### Scope Boundaries

**Deferred until after the showcase**

- Keeping recordings outside a project and previewing them over a version (#95); it needs its own brainstorm against the stems model.
- Moving hosting off Render (#90).
- Residual risks from stems: Download all's memory use and lack of cancel, no stem cap on phones, and the test gaps listed in PR #98.

### Dependencies / Assumptions

- Email confirmation depends on a mail provider account and possibly a domain that raburt3 sets up; choosing or using an outside service needs raburt3's go-ahead.
- Each stage-2 pull request deploys when merged, so merges are raburt3's call one at a time.
- Stage 3 waits for both the waveform and player tracks to merge.

### Sources / Research

- Issues #89, #90, #92-#97 on DJRkod/exquisite-chorus.
- `docs/plans/2026-12-13-0434-feat-stems-plan.md` and PR #98 for the stems model the playback tracks build on.
