---
title: Remaining Work Staging - Plan
type: feat
date: 2026-12-13
topic: remaining-work-staging
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
---

# Remaining Work Staging - Plan

## Goal Capsule

- **Objective:** Exquisite Chorus lives at exquisitechorus.com and answers its first visitor without a minute-long wake-up. The risks the showcase reviews left open are closed, and people can keep recordings outside a project and try them against a version.
- **Means:** Three tracks. The domain move and a cleanup pass run in parallel now. Keeping recordings outside a project (#95) gets its own brainstorm, and its build follows the cleanup.
- **Product authority:** raburt3. This plan orders the work left after `docs/plans/2026-12-13-0813-feat-showcase-staging-plan.md` (issues #90 and #95, plus the residual risks listed on PRs #98, #104 and #107). #95's product decisions belong to its own brainstorm.
- **Open blockers:** none. The domain move needs account steps only raburt3 can take (R4).

---

## Product Contract

### Summary

The site moves to exquisitechorus.com while staying on Render. The old onrender.com address redirects there, and a free scheduled ping keeps the site awake. At the same time, a cleanup pull request closes the review leftovers. #95 is brainstormed with raburt3 and built after the cleanup merges.

### Problem Frame

The showcase features (stems, feed tabs, email confirmation, waveforms, the persistent player) are live. Two issues remain. #95 asks for a personal library of recordings that can be tried over any version. #90 asks to move off Render, mainly because the free plan sleeps after 15 idle minutes (`docs/setup.md:223`), so the first visitor waits about a minute. raburt3 wants the site at exquisitechorus.com, the domain they bought through Squarespace. Squarespace cannot run a Node server with a database, but its DNS settings can point the domain at the app. Each merged pull request also left residual risks that nobody blocked on. raburt3 asked for everything to be done, ordered sensibly, rather than cut to fit a showcase deadline.

### Key Decisions

- **The domain moves and hosting stays on Render, kept awake by a free scheduled ping; #90 closes with that.** Governs R1, R2, R3, R5. (session-settled: user-directed — chosen over leaving the site to sleep, a paid Render plan with no sleep, or moving to another host later; raburt3 had first proposed hosting on Squarespace, which cannot run the app.)
- **Everything left is done, ordered by dependency rather than by a showcase deadline.** Governs R9, R10. (session-settled: user-directed — raburt3 declined to stage by deadline: "just do them.")
- **#95 gets its own brainstorm before it is planned or built, as the Stage 2 tracks did.** Governs R9. (session-settled: user-approved — confirmed in this plan's scoping summary.)
- **The cleanup merges before #95 is built**, because both change the mixer. Governs R10.

### Requirements

**Track A: domain and keep-awake (closes #90)**

- R1. The app is served at exquisitechorus.com, and www.exquisitechorus.com redirects there.
- R2. Every request to exquisite-chorus.onrender.com redirects to the same path on exquisitechorus.com, so old shared links keep working.
- R3. After the move, sign-up, email confirmation links, sign-in, uploads and playback all work on the new address.
- R4. raburt3 gets a beginner-level walkthrough of every step only they can take: DNS records in Squarespace; adding the custom domain in Render; updating `APP_ORIGIN` and `APP_URL` on Render; adding the new origin to the S3 bucket's CORS rule.
- R5. A scheduled job pings the site often enough that it never sleeps, with no new account or cost.
- R6. `TRUST_PROXY` is re-measured on the new domain with the method used in #50/#63, so rate limits keep counting real visitors' IPs.

**Track B: cleanup**

- R7. One pull request closes the review leftovers:
  - iOS resume reports Pause while the audio context stays suspended (#104);
  - per-track audio nodes are never released (#104);
  - Download all holds every file in memory and can't be cancelled (#98);
  - test gaps from #98: claiming another user's recording through the new send paths; play order with an unpublished later version; Safari's unlock clip ending while a finished-mix play is pending;
  - test gaps from #107: contribute and My projects passing outlines through; seeking from a paused card;
  - the near-duplicate mixer-lane and card waveform wrappers (#107).
- R8. Behavior is unchanged except where an item above is a bug fix.

**Track C: recordings outside a project (#95)**

- R9. #95 is brainstormed with raburt3, then planned and built. Its decisions include whether unused recordings expire, any per-user storage limit, and how kept recordings fit the stems model.
- R10. #95's build starts after the cleanup pull request merges. Its brainstorm can happen sooner.

### Acceptance Examples

- AE1. **Covers R2.** Given a share link to a project on exquisite-chorus.onrender.com, when someone opens it, they land on the same project at exquisitechorus.com.
- AE2. **Covers R3.** Given a sign-up on exquisitechorus.com, when the confirmation email arrives, its link opens exquisitechorus.com and confirms the account.
- AE3. **Covers R5.** Given the site has had no visitors for an hour, when someone opens it, the page loads without the free plan's wake-up wait.

### Scope Boundaries

- Moving the app to another host, and #90's long-term cost, limits and control concerns, unless raburt3 reopens #90.
- Hosting the app on Squarespace, which cannot run it.
- A cap on the number of stems, which `docs/plans/2026-12-13-0434-feat-stems-plan.md` ruled out.
- Testing on a real Apple device, since raburt3 has none.
- Carrying sessions across the move: everyone signs in once more on the new address.
- The agent's own Claude Code hook timeout. It lives in untracked local settings, so it is fixed outside this plan.

### Dependencies / Assumptions

- Render's free plan allows custom domains and gives about 750 instance hours a month. One always-awake service uses about 744, so this holds only while nothing else on the account uses the free plan's hours.
- GitHub may delay scheduled workflows, and turns them off in a repository with no activity for 60 days.
- mail.exquisitechorus.com already sends confirmation email through Resend. Its DNS records stay as they are.
- The agent has no cloud credentials. Render, Squarespace and AWS changes are raburt3's, guided by R4.

### Outstanding Questions

**Deferred to Planning**

- How often the ping has to run to beat the 15-minute idle timer, given GitHub's schedule delays.
- Whether the onrender.com redirect is done in the app (by host name) or by a Render setting.
- How Download all avoids holding every file in memory, and how cancelling it looks.

### Sources / Research

- Issues #90 and #95 on DJRkod/exquisite-chorus.
- `docs/plans/2026-12-13-0813-feat-showcase-staging-plan.md` (deferred list).
- Residual-risk checklists in the bodies of PRs #98, #104 and #107.
- `docs/setup.md` for the free plan, S3 CORS (lines 51-72) and the Render settings.
- `server/src/config.ts` for `APP_ORIGIN`, `APP_URL` and `TRUST_PROXY`.
