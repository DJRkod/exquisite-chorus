---
title: Custom Domain and Keep-Awake - Plan
type: feat
date: 2026-12-13
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Custom Domain and Keep-Awake - Plan

## Goal Capsule

- **Objective:** Visitors reach Exquisite Chorus at exquisitechorus.com, old onrender.com links land on the same page there, and the first visitor after a quiet hour gets the page without a minute-long wake-up.
- **Means:** An opt-in canonical-host redirect in the server (KTD1, KTD2), a scheduled GitHub Actions ping (KTD6), and a beginner walkthrough in `docs/setup.md` for the account steps only raburt3 can take (KTD8).
- **Authority:** raburt3 owns product scope and every Render, Squarespace and AWS change. This plan is Track A of the remaining-work staging plan (origin: `docs/plans/2026-12-13-2335-feat-remaining-work-staging-plan.md`, R1-R6, AE1-AE3); that plan's Product Contract governs on product behavior.
- **Execution profile:** one pull request, "Closes #90". Not merged by the agent.
- **Stop conditions:** stop and ask if the work would touch the player, mixer, zip download or their tests (Track B runs in parallel), would need cloud credentials, or would need a production diagnostic switched on by default.
- **Who finishes:** the agent builds, reviews and opens the PR. raburt3 merges it and does the walkthrough's account steps; the redirect stays off until they set `CANONICAL_ORIGIN`.

---

## Product Contract

### Summary

The server learns one new setting, `CANONICAL_ORIGIN`. When set, any request that arrives under another host name gets a permanent redirect to the same path and query on that origin, except the health check. A scheduled workflow pings the health check every five minutes so the free instance never idles long enough to sleep. `docs/setup.md` gets a step-by-step section for pointing the domain at Render, updating the env vars and bucket CORS, checking the result and re-measuring `TRUST_PROXY`.

### Problem Frame

Settled upstream (origin Problem Frame and Key Decisions): hosting stays on Render's free plan, the domain bought through Squarespace points at it, and a free ping beats the 15-minute idle sleep. Render can only *disable* its onrender.com subdomain, which answers 404 rather than redirecting ([Render custom domains](https://render.com/docs/custom-domains)), so old share links survive only if the app itself redirects.

### Requirements

Carried from origin Track A unchanged.

**Domain**

- R1. The app is served at exquisitechorus.com, and www.exquisitechorus.com redirects there.
- R2. Every request to exquisite-chorus.onrender.com redirects to the same path on exquisitechorus.com, so old shared links keep working.
- R3. After the move, sign-up, email confirmation links, sign-in, uploads and playback all work on the new address.
- R4. raburt3 gets a beginner-level walkthrough of every step only they can take: DNS records in Squarespace; adding the custom domain in Render; updating `APP_ORIGIN` and `APP_URL` on Render; adding the new origin to the S3 bucket's CORS rule.

**Keep-awake**

- R5. A scheduled job pings the site often enough that it never sleeps, with no new account or cost.

**Rate limits**

- R6. `TRUST_PROXY` is re-measured on the new domain with the method used in #50/#63, so rate limits keep counting real visitors' IPs.

### Key Decisions

- **The domain moves and hosting stays on Render, kept awake by a free scheduled ping; #90 closes with that.** Governs R1, R2, R3, R5. (session-settled: user-directed — chosen over leaving the site to sleep, a paid Render plan with no sleep, or moving to another host later; Squarespace cannot run the app.) (see origin)

### Acceptance Examples

- AE1. **Covers R2.** Given a share link to a project on exquisite-chorus.onrender.com, when someone opens it, they land on the same project at exquisitechorus.com.
- AE2. **Covers R3.** Given a sign-up on exquisitechorus.com, when the confirmation email arrives, its link opens exquisitechorus.com and confirms the account.
- AE3. **Covers R5.** Given the site has had no visitors for an hour, when someone opens it, the page loads without the free plan's wake-up wait.

### Scope Boundaries

- Moving to another host, hosting on Squarespace, and #90's long-term cost and control concerns (origin).
- Carrying sessions across the move: everyone signs in once more on the new address (origin).
- Changing the `mail.exquisitechorus.com` Resend records.
- Track B (player, mixer, zip, test gaps) and Track C (#95).
- Considered and not built: disabling Render's onrender.com subdomain. It would 404 old links (breaks R2) and stop the ping. Revisit only if the onrender host must stop answering entirely.
- Considered and not built: a deployed proxy diagnostic. R6 is first checked with the existing login rate limit's headers, which needs no code (KTD7). The old diagnostic is redeployed briefly from a PR, and removed afterwards, only if that check fails.
- Considered and not built: making `CANONICAL_ORIGIN` required in production. Unset must mean "no change" until DNS works.

### Deferred to Follow-Up Work

- Pointing `README.md`'s live-app link at exquisitechorus.com, once the domain answers.
- Recording the R6 measurement result in `docs/setup.md` and the `config.ts` comment, once taken.

### Dependencies / Assumptions

- Render's free plan supports custom domains and gives 750 instance hours a month per workspace; one always-awake service uses about 744 (31 × 24), so this holds only while nothing else in the workspace uses free hours. When hours run out, Render suspends free services until the next month ([Render free](https://render.com/docs/free)).
- GitHub runs a schedule at most every 5 minutes, can delay it under load (especially at the top of the hour), runs it only from the default branch, and turns it off after 60 days without repository activity in a public repo ([GitHub schedule event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)). The repo is public, so standard runners cost nothing.
- Render accepts `2xx` and `3xx` as a passing health check and sends it with a verified custom domain as `Host` once one exists ([Render health checks](https://render.com/docs/health-checks)).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Redirect in the app, keyed on the raw `Host` header.** Render offers no redirect from onrender.com, only a 404 toggle. The raw `Host` header is what the browser asked for. `req.hostname` is avoided because under `trust proxy` Express reads `X-Forwarded-Host`, which a visitor can set. A spoofed header could at most skip or trigger a redirect for that visitor, since the target is fixed. `TRUST_PROXY` therefore has no bearing on the redirect.
- KTD2. **`CANONICAL_ORIGIN` is opt-in and validated at startup.** Unset means no redirect, so merging changes nothing. When set it must be an http(s) origin with no path, query or fragment, and it must appear in `APP_ORIGIN`. Otherwise the server refuses to start, so a typo fails the deploy, and Render keeps the previous deploy serving. It is stored normalized (`URL.origin`).
- KTD3. **301 for GET and HEAD, 308 for every other method.** The whole old host leaves, so `APP_ORIGIN` can eventually drop the onrender origin. A non-GET from an old open tab fails either way, because sessions are per host and a cross-origin follow meets no CORS headers. 308 at least keeps the method and body honest for any non-browser client. Rollback caveat: browsers cache 301s, so the walkthrough sets `CANONICAL_ORIGIN` only after the new domain is verified working.
- KTD4. **`GET`/`HEAD /api/health` is never redirected.** Once a custom domain is verified, Render may send its health check with the www host. A 301 would "pass" without the app answering. The keep-awake ping also hits it. It exposes only the database state, the same on any host. R2's "every request" is read as every link a person can open: the health check is a probe, not a shared link, so this exemption does not narrow R2.
- KTD5. **The redirect target is the canonical origin plus `req.originalUrl`, which falls back to `/` when it does not start with `/`.** That covers absolute-form request targets, so the result always stays on the canonical origin. Host comparison is case-insensitive and ignores the scheme's default port, so `exquisitechorus.com:443` cannot loop.
- KTD6. **Keep-awake pings `https://exquisite-chorus.onrender.com/api/health` every 5 minutes, at minutes 2, 7, 12 and so on, off the busy top of the hour.** The health route is exempt from the redirect (KTD4), so the onrender URL wakes the same service before and after the move and needs no setting. Five minutes means one dropped run still keeps every gap under the 15-minute idle limit; two dropped runs in a row bring the gap to the limit. GitHub scheduling is best effort, so an occasional cold start stays possible and the docs say so. `curl` waits up to 120 s so a cold start still counts, and a failure fails the run, which GitHub emails to whoever last edited the schedule, a free uptime alert. The run gets no permissions (`permissions: {}`) and needs no secrets. `workflow_dispatch` allows a manual test.
- KTD7. **R6 is checked first with the login limiter's `RateLimit` header, needing no deploy.** The login limiter keys on `req.ip` plus email (`server/src/auth/routes.ts`) and sends draft-8 `RateLimit` headers. Too few trusted hops makes the remaining count jump between keys, as on Dec 6 (#63). Too many lets a made-up `X-Forwarded-For` reset it. Four wrong logins that count down 9, 8, 7, 6, one of them with a fake `X-Forwarded-For`, confirm the setting. The fallback is the #59 diagnostic (`git show abf41d4 8e69b83 -- server/src/debug`), redeployed briefly from a PR and removed afterwards, as #63 did.
- KTD8. **The walkthrough lives in `docs/setup.md` as a new section 6a**, next to the Render setup it extends. The env table, CORS rule, smoke checklist and troubleshooting rows that name the onrender URL get the custom-domain variant beside them.

### High-Level Technical Design

```mermaid
flowchart TB
  A[Request] --> B{CANONICAL_ORIGIN set?}
  B -->|no| N[next: helmet, API, SPA]
  B -->|yes| C{GET/HEAD /api/health?}
  C -->|yes| N
  C -->|no| D{Host matches canonical host?}
  D -->|yes| N
  D -->|no| E{GET or HEAD?}
  E -->|yes| F[301 to canonical + path + query]
  E -->|no| G[308 to canonical + path + query]
```

### Assumptions

- Render forwards the browser's `Host` header unchanged to the app, both for onrender.com and custom domains. This is how its custom-domain routing works, and the U2 tests cover the app side. The walkthrough's post-cutover checks confirm it live.
- Squarespace's "Squarespace Defaults" preset (A records for `@`, CNAME `www`) must be deleted before the Render records can be added. Third-party guides and Squarespace's own help say conflicting records are refused or break the site. Squarespace's help does not list the preset's values, so the walkthrough identifies them by the preset name.

---

## Implementation Units

### U1. `CANONICAL_ORIGIN` setting

- **Goal:** Parse and validate the new optional setting.
- **Requirements:** R2; KTD2.
- **Dependencies:** none.
- **Files:** `server/src/config.ts`, `.env.example`, `server/test/config.test.ts`.
- **Approach:** add `canonicalOrigin?: string` to `Config`, parsed next to `parseAppUrl`. It is checked against the already-parsed `appOrigins`. Document it in `.env.example`, and correct that file's stale "Render: 1" note on `TRUST_PROXY` to 3.
- **Patterns to follow:** `parseAppUrl` (URL parse, protocol check, error naming the variable).
- **Test scenarios:** the seam catches parsing and validation. It misses runtime redirects, which U2 covers.
  - Unset or blank: `canonicalOrigin` is undefined, in production and development.
  - `https://chorus.example` listed in `APP_ORIGIN`: stored as `https://chorus.example`.
  - A trailing slash (`https://chorus.example/`) is accepted and normalized.
  - A path (`https://chorus.example/app`), a query, `ftp://`, or a non-URL throws naming `CANONICAL_ORIGIN`.
  - An origin not in `APP_ORIGIN` throws naming both variables.
- **Verification:** config tests pass, and an unset value changes nothing in an existing production env.

### U2. Canonical-host redirect middleware

- **Goal:** Redirect requests on any other host to the canonical origin.
- **Requirements:** R1, R2, AE1; KTD1, KTD3, KTD4, KTD5.
- **Dependencies:** U1.
- **Files:** `server/src/canonicalHost.ts` (new), `server/src/app.ts`, `server/test/canonicalHost.test.ts` (new).
- **Approach:** a middleware factory that returns a pass-through when `canonicalOrigin` is unset. It is mounted in `createApp` straight after `trust proxy` and before helmet, so redirects skip all other work.
- **Patterns to follow:** `originCheck` in `server/src/auth/guards.ts` (small factory over config values); `server/test/app.test.ts` (supertest against `createApp` with `clientDist: null` or a temp dist).
- **Test scenarios:** supertest drives `createApp` with a custom `Host` header. It catches routing and ordering in the real app. It misses Render's edge, which the walkthrough checks.
  - Covers AE1. `GET /demo/project?v=3` with `Host: old.example` returns 301 with `Location: https://chorus.example/demo/project?v=3`.
  - `HEAD` returns 301 the same way.
  - `POST /api/auth/login` with `Host: old.example` returns 308 to the same path.
  - `Host: chorus.example`, `Host: CHORUS.EXAMPLE` and `Host: chorus.example:443` (https canonical) pass through, with no redirect.
  - `GET /api/health` with `Host: old.example` returns 200, not a redirect.
  - `X-Forwarded-Host: chorus.example` with `Host: old.example` still redirects (KTD1).
  - No `CANONICAL_ORIGIN`: `Host: old.example` passes through (existing behavior).
  - A request path beginning `//evil.example` stays on `https://chorus.example` in `Location`.
- **Verification:** new and existing server tests pass, and an unset setting leaves every existing test unchanged.

### U3. Keep-awake workflow

- **Goal:** Keep the free instance from sleeping.
- **Requirements:** R5, AE3; KTD6.
- **Dependencies:** none (relies on U2's health exemption after cutover).
- **Files:** `.github/workflows/keep-awake.yml` (new).
- **Approach:** a schedule plus `workflow_dispatch`, one job on `ubuntu-latest` with a short `timeout-minutes`, `permissions: {}`, and one `curl --fail` step with retries. It has no checkout and no secrets.
- **Patterns to follow:** `.github/workflows/pages.yml` (header comment stating scope).
- **Test expectation:** none, because this is CI config with no app behavior. Validate the YAML and cron syntax locally. A live run happens only after merge, because schedules run from the default branch.
- **Verification:** the YAML parses, the cron expression is valid, and the walkthrough tells raburt3 to run it once by hand from the Actions tab.

### U4. Walkthrough and setup docs

- **Goal:** Give raburt3 a beginner-level, ordered walkthrough of the account steps and the R6 check.
- **Requirements:** R3, R4, R6, AE2; KTD3, KTD7, KTD8.
- **Dependencies:** U1-U3 (documents their behavior).
- **Files:** `docs/setup.md`.
- **Approach:**
  1. New section 6a "Custom domain (exquisitechorus.com)": Render custom domain, Squarespace DNS (delete the Defaults preset, keep `mail.*`, delete any apex AAAA, add A `@` → `216.24.57.1` and CNAME `www` → `exquisite-chorus.onrender.com`), verify and certificate, env vars (`APP_ORIGIN` with both origins, `APP_URL`), S3 CORS, checks on the new domain, the `TRUST_PROXY` check (step 3 below), then `CANONICAL_ORIGIN` last, then old-link checks and rollback.
  2. A keep-awake subsection: what the workflow does, the 750-hour budget, the 60-day disable, and failure emails.
  3. A `TRUST_PROXY` re-measurement subsection per KTD7, with the diagnostic fallback.
  4. Touch the existing env table (`CANONICAL_ORIGIN` row), section 6.7 (sleep is now prevented), the smoke checklist and troubleshooting rows.
- **Test expectation:** none, because this is documentation only.
- **Verification:** every step names the exact UI path or value, cites its source, and matches the code's variable names and behavior.

---

## Verification Contract

| Gate | Command (repo root) |
| --- | --- |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Server + client tests | `npm test` |
| Build | `npm run build` |
| Workflow syntax | parse `.github/workflows/keep-awake.yml` as YAML; check the cron fields |

## Definition of Done

- U1-U4 landed in one PR against `main` with body "Closes #90"; LLM log files not in the diff.
- All gates above pass; no servers left running.
- With `CANONICAL_ORIGIN` unset, behavior is identical to `main`.
- No abandoned-attempt code or debug routes in the diff.
