---
title: Email Confirmation - Plan
type: feat
date: 2026-12-13
topic: email-confirmation
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Email Confirmation - Plan

## Goal Capsule

- **Objective:** Nobody can use an Exquisite Chorus account under an email address they don't control.
- **Means:** Sign-up sends a single-use confirmation link to the address, and the account can't be used until the link is clicked. The emails go out through Resend from the project's own domain (exquisitechorus.com).
- **Product authority:** raburt3 (issue #89). Track A of Stage 2 in `docs/plans/2026-12-13-0813-feat-showcase-staging-plan.md`; the waveform (#97) and persistent player (#96) tracks run in parallel and are not in scope here.
- **Open blockers:** none for building. raburt3 has added `mail.exquisitechorus.com` to Resend and saved `RESEND_API_KEY`, `MAIL_FROM` and `APP_URL` on Render. The PR must not merge until raburt3 confirms Resend shows the domain verified (see Dependencies and Open Questions).
- **Execution profile:** one PR from a feature branch, built test-first in a scratch worktree by `ce-work`. No production data change and no migration script (KTD1). The agent never merges; raburt3 merges after the verified-domain check.
- **Stop conditions:** stop and ask raburt3 if building this needs a change to the Product Contract, a production data write, or edits to files the waveform (#97) or persistent player (#96) branches have already changed in a way that conflicts (see System-Wide Impact).

**Product Contract preservation:** Product Contract unchanged.

---

## Product Contract

### Summary

Sign-up ends at "Check your email", and the new account can't sign in until its confirmation link is clicked. Clicking the link opens a page that asks for the account's password; the right password confirms the account and signs the person in. Accounts that exist when this ships count as confirmed, and the sender and the link's site address come from settings so a later move off Render or to another provider needs no code change.

### Problem Frame

Today anyone can sign up with any email address and is signed in at once, so an account can carry someone else's address. Before the industry showcase, where judges are likely to ask about it, an account should prove its owner controls the address.

### Key Decisions

- **An unconfirmed account can do nothing; it can't even sign in.** Governs R2, R5. (session-settled: user-directed — chosen over letting it browse but not post, and over full use with an "unconfirmed" flag.)
- **Every account that exists when this ships counts as confirmed.** Governs R8. (session-settled: user-approved — chosen over asking existing users to confirm at next sign-in, which would lock out @example.com demo accounts, and over naming exceptions.)
- **Emails go through Resend from the project's own domain.** Governs R9, R10. (session-settled: user-directed — chosen over Amazon SES, a Gmail account over SMTP, and logging links until later; raburt3 bought exquisitechorus.com.)
- **Confirming asks for the account's password.** The emailed link alone never confirms; the page it opens asks for the password chosen at sign-up. This stops someone who signed up with another person's address from getting a confirmed account when the real owner clicks the link, and stops a link from silently switching who is signed in. Governs R3, F1. (session-settled: user-directed — chosen after planning review over forcing a new password on confirm and over keeping link-only confirmation.)
- **Sign-up allows 30 accounts per 15 minutes per network address,** up from 10. Governs R12. (session-settled: user-directed — the showcase is over Zoom, so a crowd on one network is unlikely, but raburt3 chose 30.)
- **Whoever controls the inbox always ends up with the address.** A new sign-up for an address whose account is still unconfirmed replaces that account. Governs R6. (session-settled: user-approved — confirmed in the scoping summary.)

### Requirements

**Signing up and confirming**

- R1. Sign-up creates the account unconfirmed, sends a confirmation email with a link, and shows a "Check your email" page naming the address; it does not sign the person in.
- R2. An unconfirmed account cannot sign in: the attempt says to confirm the email first and offers to resend the link, without revealing whether the password was right.
- R3. A confirmation link works once and expires 24 hours after it was sent. Opening it shows a page asking for the account's password; the right password confirms the account and signs the person in, and a wrong password gets the same answer as an invalid link. An expired link says so and offers a new one; a used link says the email is already confirmed and links to sign-in.
- R4. The "Check your email" page and the blocked sign-in both let the person send a new link, rate-limited, and a new link makes earlier ones stop working.
- R5. Every route that acts for a signed-in user refuses an unconfirmed account, so no session can belong to one.

**Addresses**

- R6. Signing up with an address that belongs to an unconfirmed account replaces that account and sends a fresh link; an address that belongs to a confirmed account is refused as today.
- R7. Only the recipient's address and the link are sent to the mail provider.

**Existing accounts**

- R8. Every account that exists when this ships is treated as confirmed, including the demo and QA accounts.

**Sending**

- R9. The email comes from an address on the project's domain (for example `no-reply@` on a sending subdomain) through Resend, with a plain, readable message in the app's voice that names the site and says the link expires in 24 hours.
- R10. The sender, the provider's key and the site address used in the link come from environment settings; mail sending sits behind one small module so another provider can replace Resend without touching sign-up.
- R11. In local development with no mail settings, the link is written to the server log instead of being sent, so the flow can be tested end to end.

**Abuse limits**

- R12. Sign-up allows 30 attempts per 15 minutes per network address (today: 10).

### Key Flows

- F1. New account
  - **Trigger:** Someone submits the sign-up form.
  - **Steps:** The account is created unconfirmed, the email goes out, and the page says "Check your email" with a resend option; they open the email and click the link.
  - **Outcome:** On the page the link opens they enter their password; the account is confirmed and they are signed in.
  - **Covered by:** R1, R3, R4, R9

- F2. Sign-in before confirming
  - **Trigger:** An unconfirmed account tries to sign in.
  - **Steps:** Sign-in refuses and says to confirm the email first, offering to resend the link.
  - **Outcome:** No session is created until the link is clicked.
  - **Covered by:** R2, R4, R5

### Acceptance Examples

- AE1. **Covers R1, R3.** Given a new sign-up for jo@example.org, when Jo clicks the link within 24 hours and enters Jo's password, then Jo's account is confirmed and Jo is signed in; opening the same link again says the email is already confirmed and links to sign-in. Given Sam signed up with Jo's address, when Jo opens that link, then Jo cannot confirm it without Sam's password, and Jo's own new sign-up replaces Sam's unconfirmed account.
- AE2. **Covers R2.** Given Jo has not clicked the link, when Jo signs in with the right or a wrong password, then both attempts get the same "confirm your email first" answer with a resend option.
- AE3. **Covers R6.** Given someone signed up with Jo's address but never confirmed, when Jo signs up with that address, then the old unconfirmed account is replaced and only Jo's new link works.
- AE4. **Covers R8.** Given the Dm87 demo account existed before release, when it signs in after release, then it works without any confirmation step.
- AE5. **Covers R3, R4.** Given Jo's link is 25 hours old, when Jo opens it, then the page says the link expired and offers to send a new one.

### Scope Boundaries

- Changing an account's email address, and password reset; neither exists today, and both can reuse the mail module later.
- Confirmation of email changes or periodic re-confirmation.
- Marketing or notification emails.
- Hosting the site itself on exquisitechorus.com; that belongs with moving off Render (#90).

### Dependencies / Assumptions

- raburt3 owns exquisitechorus.com (bought through Squarespace) and sets up a Resend account, adds Resend's DNS records at Squarespace, and puts the Resend API key, the sender address and the site address on Render. The agent has no access to these accounts.
- The settings are named `RESEND_API_KEY` (the sending-only key), `MAIL_FROM` (`Exquisite Chorus <no-reply@mail.exquisitechorus.com>`) and `APP_URL` (the site address the link opens, `https://exquisite-chorus.onrender.com` for now); raburt3 added the domain `mail.exquisitechorus.com` to Resend on 2026-12-13.
- The live site needs those settings in place before this merges; merging is the gate, since new sign-ups could not be confirmed without them.
- The app's own address stays exquisite-chorus.onrender.com for now; only the mail comes from the new domain.

### Sources / Research

- Sign-up today: `server/src/auth/routes.ts` (POST /auth/signup creates the user and signs in at once; duplicates get 409 "An account with that email already exists").
- Config and allowed origins: `server/src/config.ts` (APP_ORIGIN).
- Issue #89; staging plan `docs/plans/2026-12-13-0813-feat-showcase-staging-plan.md`.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Confirmation state is an `emailConfirmed` boolean on `User` that defaults to `true`; only sign-up writes `false`.** Accounts already in Atlas have no such field, and Mongoose applies the default when it loads them, so they read as confirmed with no migration or production script. Seed users (`server/src/models/seed.ts`) and every test that calls `User.create` directly are confirmed the same way. Queries that look for unconfirmed accounts match `emailConfirmed: false`, and queries that need confirmed accounts use `{ $ne: false }`. Nothing queries `emailConfirmed: true`, because stored legacy documents lack the field. Implements the Key Decision that governs R8 (session-settled: user-approved — chosen over asking existing users to confirm at next sign-in: that would lock out the @example.com demo accounts).
- KTD2. **One active token per account, stored only as a hash.** A token is 32 random bytes in base64url. The user document keeps an `emailConfirmation` subdocument with `tokenHash` (SHA-256), `expiresAt` (24 hours after sending) and `sentAt`, plus a sparse index on `tokenHash`. Issuing a new token overwrites the hash, so earlier links stop working (R4). Confirming keeps the hash, so a second click can be told apart from an unknown link and answered "already used" (AE1). A raw token never reaches the database, production logs or error logs. The one exception is the development `logMailer` line that R11 requires.
- KTD3. **The emailed link opens a client page, and that page confirms with a POST.** The link is `<APP_URL>/confirm-email?token=<token>`, and the page calls `POST /api/auth/confirm-email`. No GET consumes a token, because mail scanners such as Outlook Safe Links fetch links before the person does and would use up a single-use token. The page must send the POST once per token even under React 19 StrictMode's double effect (guard it with a ref or a module-level promise keyed by token). Helmet's default `Referrer-Policy: no-referrer` keeps the query string out of Referer headers.
- KTD4. **Mail goes through one small module, `server/src/mail/`, that calls Resend's HTTP API with `fetch`, with no SDK.** A `Mailer` has one operation, send `{ to, subject, text, html }`. `resendMailer` sends `POST https://api.resend.com/emails` with `Authorization: Bearer <key>`, a JSON body of `from`, `to`, `subject`, `text` and `html`, and a 10-second `AbortSignal.timeout`. A non-2xx answer throws an error that carries Resend's status and message but never the key. `logMailer` writes the message, link included, to the server log (R11). Node 24's built-in `fetch` makes one POST cheaper than a dependency, and the `Mailer` seam is what R10 asks for. Implements the Key Decision that governs R9 and R10 (session-settled: user-directed — chosen over Amazon SES, Gmail over SMTP, and logging links until later: raburt3 bought exquisitechorus.com for this).
- KTD5. **Mail settings live in `Config.mail`: `{ resendApiKey?, from?, appUrl }`.** In production, `RESEND_API_KEY`, `MAIL_FROM` and `APP_URL` join the required list in `loadConfig`, so a deploy without them fails at startup and Render keeps the previous deploy live. `APP_URL` must parse as an http(s) URL, and its trailing slash is dropped. It defaults to the first `APP_ORIGIN` outside production. A key without `MAIL_FROM` is a startup error in every environment. `createApp` chooses the mailer: Resend when a key is set, `logMailer` in development without a key, and a silent no-op in test without a key. `AppDeps.mailer` overrides the choice, so tests can inject a fake that captures messages.
- KTD6. **Signing up with an unconfirmed address deletes that account and creates a new one (R6).** Sign-up runs `deleteOne({ email, emailConfirmed: false })`, then the usual `User.create`, which maps a duplicate key (E11000) to today's 409. The new account gets a new `_id` and a fresh token, so the old link becomes unknown. An unconfirmed account never had a session (R5), so it owns no projects, recordings or friends. If the replaced account's `emailConfirmation.sentAt` is less than 60 seconds old, the new account keeps that `sentAt` and sign-up sends no email but still answers 201. The check-email page's resend works once the cooldown passes (KTD9). Without this, repeated sign-ups from rotating IPs would bypass the cooldown. If two sign-ups for the same unconfirmed address race, the loser gets a 409 and can try again, and the retry replaces the account. `findOneAndReplace` with upsert would be atomic, but it keeps the old `_id`, which another account's `friendIds` could already hold. KTD8 closes that path, but a new `_id` is the simpler guarantee.
- KTD7. **Each answer has a fixed status and a message constant in `shared/src/messages.ts`, so the client can branch on status plus message (the `INVALID_PROJECT_ID` pattern).**
  - Sign-up: 201, message "Check your email", data `{ email }` (new shared type `SignUpResponse`), no session cookie.
  - Sign-in to an unconfirmed account: 403 `EMAIL_NOT_CONFIRMED`. The route still runs the bcrypt compare and then returns this answer whatever the result, so a right and a wrong password look the same (R2, AE2). Unknown addresses and wrong passwords for confirmed accounts keep today's 401.
  - Confirm: 200 `PublicUser` with a new session. 409 `CONFIRM_LINK_USED` when the hash belongs to a confirmed account. 410 `CONFIRM_LINK_EXPIRED` when the account is unconfirmed and `expiresAt` has passed. 400 `CONFIRM_LINK_INVALID` when the hash is unknown, missing or malformed.
  - Resend (`POST /api/auth/resend-confirmation`, body `{ email }` or `{ token }`): 200 `CONFIRMATION_RESENT` ("If that address is waiting for confirmation, a new link is on its way") for every request the KTD9 limiters let through, and 429 when they trip. The answer never reveals whether an address exists. The `{ token }` form lets the expired-link page offer a new link without asking for the address (AE5). The server sends only to the address on the token's account.
- KTD8. **Unconfirmed accounts are invisible to the rest of the app (R5).** `sessionUser` in `server/src/auth/guards.ts` loads only accounts with `emailConfirmed: { $ne: false }`, so `requireAuth` and `GET /api/auth/me` treat a session that somehow names an unconfirmed account as signed out. Musician search (`GET /api/users`) leaves unconfirmed accounts out, and `POST /api/friends/:userId` answers 404 for one. Without this, an account squatting someone else's address would show up in search under any name it chose, and others could save it as a friend before KTD6 replaces it.
- KTD9. **Confirmation is rate limited on two levels.** The resend route gets its own `express-rate-limit` limiter keyed on IP plus email (or plus token), at 5 per 15 minutes. Each account also has a 60-second cooldown: the token is rotated by a conditional update that requires `emailConfirmation.sentAt` to be at least 60 seconds old, and a resend inside the cooldown sends nothing but still returns the generic 200. The cooldown stops someone rotating IPs from flooding one inbox. Sign-up is the only other route that sends mail, so it obeys the same cooldown (KTD6). A plain per-IP cap on the resend route (20 per 15 minutes) bounds how much mail one IP can trigger across many unconfirmed addresses, which keeps abuse from spending the Resend sending quota. The confirm route gets no limiter: a 256-bit token can't be guessed, and a cap could return 429 to a crowd confirming from one venue IP.
- KTD10. **If the email fails to send at sign-up, the account stays and sign-up still answers 201.** The error is logged without the token or key. The "Check your email" page always offers a resend (R4), so the person can recover. Failing the sign-up would leave the same account in place and only make the screen worse.
- KTD11. **The message carries only the link (R7).** Subject: "Confirm your email for Exquisite Chorus". The plain-text and simple HTML bodies name the site, give the link, say it expires in 24 hours, and tell anyone who did not sign up to ignore the email. Neither includes the display name, skills or anything else from the form. The link is built from `APP_URL` plus a base64url token, so the HTML holds no user-supplied text to escape.
- KTD12. **Server suites outside auth sign in through one shared test helper, `server/test/accounts.ts`.** It posts the sign-up, sets `emailConfirmed: true` on that address directly in the database, then signs in and returns the sign-in response, whose `data` is the same `PublicUser` shape those suites read today. Each suite's own helper (`signedIn`, `signup`, and so on) keeps its name and return shape and calls the shared helper. The auth suite tests the real path instead: a capturing fake mailer passed through `AppDeps.mailer`, the token read from the captured link, and `POST /api/auth/confirm-email`.
- KTD13. **On the client, one `ResendConfirmation` component serves every place that offers a new link.** Those places are the "Check your email" page, a sign-in blocked by `EMAIL_NOT_CONFIRMED`, and the expired or invalid states of the confirm page. This follows the reuse-not-duplicate rule. `CheckEmailPage` and `ConfirmEmailPage` go in the signed-out route group in `client/src/App.tsx`, next to `/signin` and `/signup`. `AuthProvider.signUp` no longer sets a user and instead returns the address. A new `confirmEmail(token)` sets the signed-in user.

### High-Level Technical Design

Sign-up to signed in:

```mermaid
sequenceDiagram
  participant B as Browser (SPA)
  participant S as Server /api/auth
  participant DB as MongoDB users
  participant M as Mailer (Resend or log)
  B->>S: POST /signup {email, password, displayName, skills}
  S->>DB: deleteOne {email, emailConfirmed:false}
  S->>DB: create {emailConfirmed:false, emailConfirmation:{tokenHash, expiresAt, sentAt}}
  S->>M: send {to, subject, text, html with APP_URL/confirm-email?token=...}
  S-->>B: 201 {email} (no session)
  B->>B: /check-email shows the address and a resend option
  Note over B: Person opens the link from the email
  B->>S: POST /confirm-email {token}
  S->>DB: findOneAndUpdate {tokenHash, emailConfirmed:false, expiresAt>now} set emailConfirmed:true
  S-->>B: 200 PublicUser + new session cookie
```

Token and account states:

```mermaid
stateDiagram-v2
  [*] --> Pending: sign-up (token issued)
  Pending --> Pending: resend (new token, old one unknown)
  Pending --> Expired: 24h pass
  Expired --> Pending: resend
  Pending --> Confirmed: confirm with current token
  Pending --> Replaced: new sign-up for same address (account deleted)
  Confirmed --> Confirmed: same link again answers 409 used
  Replaced --> [*]
```

A confirm request that matches no pending, unexpired token is classified by a second lookup on the hash. A confirmed owner gives 409, an unconfirmed owner past `expiresAt` gives 410, and no owner gives 400. A double click on the same link therefore yields one 200 and one 409.

### Assumptions

- The resend limits (5 per 15 minutes per IP and address, 20 per 15 minutes per IP, and a 60-second cooldown per account) are planning defaults, not product decisions. raburt3 can change them in review.
- The page paths `/check-email` and `/confirm-email` and the API path `/api/auth/confirm-email` are planning choices. The API name avoids confusion with the recording upload's `/api/recordings/:id/confirm`.
- The "Check your email" page gets the address from router state after sign-up. If someone opens it directly or reloads it, the page asks for the address before resending.
- Opening a confirm link while signed in as another account switches the session to the confirmed account, because confirming signs the person in (R3). No extra prompt is planned.
- Unconfirmed accounts are never deleted automatically. They stay until the address signs up again (R6).

### System-Wide Impact

- **Auth boundary:** sign-up stops creating a session. Every client and test flow that relied on "sign up, then act" changes: the client gains the check-email step (U5), and 12 server suites switch to the confirmed-account helper (U3).
- **Shared files with the parallel tracks:**
  - `docs/api.md`: waveform (#97) will document recording fields. This PR touches only the auth rows of the endpoint table and the "Authentication and picker options" section.
  - `shared/src/index.ts` and `client/src/api/client.ts`: both may gain exports from waveform. Add new lines next to the existing auth exports and helpers, not at the end of the file, to keep merge conflicts small.
  - `client/src/App.tsx`: persistent player (#96) may wrap the routes in a player provider. This PR adds only two `<Route>` lines inside the signed-out group.
  - `server/src/app.ts`: `AppDeps` gains `mailer`. Neither parallel plan lists this file.
  - `server/src/config.ts`, `.env.example` and `docs/setup.md`: only this track changes them.
  - `client/src/index.css`: waveform changes it, so this PR adds no CSS and reuses the existing `auth-page`, `panel`, `hint`, `form-error` and `btn` classes.
- **Deploy:** the first deploy with this change refuses to start if any of the three mail variables is missing (KTD5). raburt3 has already saved them on Render.

### Risks

- **Email lands in spam or never arrives because the domain isn't verified yet.** New sign-ups would be stuck. Mitigation: the merge waits for raburt3 to confirm Resend shows the domain verified, then a post-deploy smoke sign-up to an inbox raburt3 controls (Verification Contract).
- **Scanners that run JavaScript could still use up a link.** The person would see "already used". Low likelihood. The scanner's request confirmed the account, and the used-link page links to sign-in, so the person can still sign in with their password.
- **Sign-up limiter:** raised to 30 per 15 minutes per IP (R12); the showcase is over Zoom, so a shared venue network is unlikely.

### Open Questions

- **Merge gate (raburt3 only):** does Resend show `mail.exquisitechorus.com` as verified? The PR stays unmerged until raburt3 says so.
- **Resend sending quota (raburt3 only, not blocking):** which Resend plan is the account on? The free tier allows about 100 emails a day. That is enough for the showcase only if abuse stays bounded (KTD9).

### Scope Boundaries (planning)

Considered and not built:
- Automatic cleanup of never-confirmed accounts with a TTL index. R6 already frees the address, and the accounts can do nothing. Revisit if the count grows noticeably.
- Idempotency keys on Resend sends. Sign-up and resend each send once per token, and a duplicate email is harmless. Revisit if retries are added.
- Any rate limit on the confirm route. Tokens cannot be guessed, and a limit could return 429 to a crowd confirming from one venue IP. Revisit if logs show token probing.

---

## Implementation Units

### U1. Mail settings and mail module

- **Goal:** the server knows where to send mail from and what link to build, and can send a confirmation email through Resend or the log.
- **Requirements:** R7, R9, R10, R11. Implements KTD4, KTD5, KTD11.
- **Dependencies:** none.
- **Files:**
  - `server/src/config.ts`
  - `server/src/mail/mailer.ts` (new: `Mailer`, `resendMailer`, `logMailer`, the no-op mailer, and the choice made from config)
  - `server/src/mail/confirmationEmail.ts` (new: builds the subject, text and HTML from a link)
  - `.env.example` (commented `RESEND_API_KEY`, `MAIL_FROM`, `APP_URL`)
  - `server/test/app.test.ts` (its `productionEnv` fixture gains the three mail variables, and its missing-variable table gains their names)
  - Tests: `server/test/config.test.ts` (new) and `server/test/mail.test.ts` (new, with `fetch` stubbed). These catch config parsing and request shape. They cannot prove that Resend accepts the request; the post-deploy smoke check covers that.
- **Approach:**
  1. Extend `Config` and `loadConfig` per KTD5, following the existing `value()` and required-list pattern.
  2. Write the mail module per KTD4. The Resend error message may be logged, but the key may not.
  3. Write the confirmation email builder per KTD11.
- **Execution note:** write the config and mailer tests first.
- **Patterns to follow:** the `parseTrustProxy` and `parsePort` validation style in `server/src/config.ts`.
- **Test scenarios:**
  - Production config missing `RESEND_API_KEY`, `MAIL_FROM` or `APP_URL` throws, and the error names each missing variable.
  - Production config with all three loads `mail.appUrl` with the trailing slash removed.
  - `APP_URL` of `not a url` or `ftp://x` throws.
  - In development with no mail variables, `appUrl` is the first `APP_ORIGIN` and there is no key.
  - A key without `MAIL_FROM` throws in development.
  - `resendMailer.send` POSTs to `https://api.resend.com/emails` with the Bearer header and a JSON body holding exactly `from`, `to`, `subject`, `text` and `html`.
  - `resendMailer.send` rejects on a 422 answer with an error that includes Resend's message and does not include the key.
  - `resendMailer.send` rejects when `fetch` times out.
  - `logMailer.send` writes the link to the console (spy on `console.info`).
  - Covers R7. The confirmation email built for a link contains the link and "24 hours" and no other user data. Its only inputs are the address and the link.
- **Verification:** config and mail tests pass, and `npm run typecheck` is clean.

### U2. Confirmation state and auth routes

- **Goal:** sign-up creates an unconfirmed account and emails a link, unconfirmed accounts can't sign in or hold a session, and the link confirms the account and signs the person in.
- **Requirements:** R1–R6, R8, AE1–AE5, F1, F2. Implements KTD1–KTD3 and KTD6–KTD10.
- **Dependencies:** U1.
- **Files:**
  - `server/src/auth/user.model.ts`
  - `server/src/auth/routes.ts`
  - `server/src/auth/guards.ts`
  - `server/src/app.ts` (`AppDeps.mailer`, passed to `authRouter`)
  - `server/src/friends/routes.ts` (KTD8 filters)
  - `shared/src/auth.ts` (`SignUpResponse`, `ConfirmEmailRequest`, `ResendConfirmationRequest`)
  - `shared/src/messages.ts`
  - `shared/src/index.ts`
  - Tests: `server/test/auth.test.ts` (the existing sign-up tests are rewritten for the new 201 shape, plus new describe blocks for confirm and resend), `server/test/friends.test.ts` (KTD8), `server/test/models.test.ts` (the two sign-up skills tests read the stored user instead of the sign-up response). The supertest suite against mongodb-memory-server proves the HTTP contract and the database state. It does not exercise a real inbox or a real mail scanner.
- **Approach:**
  1. Add the fields and index to the model per KTD1 and KTD2. `toJSON` must never expose `emailConfirmation` or `emailConfirmed`.
  2. Sign-up does KTD6's replacement, issues a token, sends the email (KTD10 on failure), and returns 201 `{ email }` without calling `signIn`.
  3. Sign-in adds the KTD7 unconfirmed branch after the bcrypt compare.
  4. Add `POST /auth/confirm-email` with an atomic conditional `findOneAndUpdate`, then the classification lookup, then `signIn`.
  5. Add `POST /auth/resend-confirmation` with the KTD9 limiter and cooldown.
  6. Add the `sessionUser` and friends filters per KTD8.
  7. The existing "session cookie in production" test in `server/test/auth.test.ts` keeps its Secure-cookie assertion but moves it to the confirm-email response. Its production config gains the three mail variables, and it passes a capturing fake mailer, so no test calls api.resend.com.
- **Execution note:** start with failing supertest cases for AE1–AE5 against a capturing fake mailer.
- **Patterns to follow:**
  - The `loginLimiter` key generator and `limiterOptions()` in `server/src/auth/routes.ts`.
  - The `signIn` helper for session regeneration.
  - The conditional-update race guard in `docs/solutions/best-practices/force-the-interleaving-in-mongo-race-tests.md`, for the double-click confirm test.
- **Test scenarios:**
  - Covers AE1. After sign-up, the captured email holds a link to `<APP_URL>/confirm-email?token=…`. Posting that token returns 200 with the `PublicUser` and a session cookie that `/me` accepts. Posting it again returns 409 `CONFIRM_LINK_USED`.
  - Covers R1. A sign-up response is 201 with `data` equal to `{ email }`, sets no session cookie, and `/me` afterwards answers `null`.
  - Covers AE2. An unconfirmed account signing in with the right password and with a wrong password both get 403 `EMAIL_NOT_CONFIRMED` and set no cookie.
  - An unknown address still gets 401 `INVALID_CREDENTIALS` (unchanged).
  - Covers AE3. A second sign-up for an unconfirmed address answers 201. The first token now gets 400 `CONFIRM_LINK_INVALID`, the second confirms, and the stored account has the second sign-up's display name, password and skills.
  - Covers R6. A sign-up for a confirmed address answers 409 with today's message.
  - Covers AE4 and R8. A user inserted without an `emailConfirmed` field (raw driver insert, as legacy documents are) signs in with 200. A user made with `User.create` and no flag also signs in.
  - Covers AE5. A token whose `expiresAt` was moved 25 hours into the past (fake timers or a direct database update) gets 410 `CONFIRM_LINK_EXPIRED`. Resending with `{ token }` sends a new link that confirms.
  - Covers R4. Resend with `{ email }` sends a new link, and the earlier link then gets 400.
  - Resend inside the 60-second cooldown answers 200 and sends nothing.
  - Resend for an unknown or confirmed address answers the same 200 and sends nothing.
  - The sixth resend in 15 minutes from one IP and address gets 429.
  - Two sign-ups for the same unconfirmed address within 60 seconds produce one captured email, and both answer 201.
  - A confirm body with a missing, non-string or malformed token gets 400 `CONFIRM_LINK_INVALID`.
  - Two simultaneous confirm requests with the same token give exactly one 200 and one 409 (force the interleaving as the learning describes).
  - Covers R5. A session whose `userId` names an unconfirmed account (written into the session store directly) gets `null` from `/me` and 401 from a `requireAuth` route.
  - KTD10. A mailer that rejects still produces a 201 and an unconfirmed account, and the error is logged without the token.
  - Covers R7. The fake mailer receives only `to` (the address) and a message whose only variable content is the link.
  - KTD8. `GET /api/users?search=` leaves out an unconfirmed account with a matching name, and `POST /api/friends/:id` for that account answers 404.
- **Verification:** `server/test/auth.test.ts`, `friends.test.ts` and `models.test.ts` pass. Every AE1–AE5 has a passing scenario.

### U3. Server suites sign in through a confirmed account

- **Goal:** every existing server suite that signed up to get a session keeps working through the new flow.
- **Requirements:** R5 (no suite may rely on a session from sign-up). Implements KTD12.
- **Dependencies:** U2.
- **Files:**
  - `server/test/accounts.ts` (new)
  - Suites whose sign-up helper changes: `server/test/attachments.test.ts`, `branchNeeds.test.ts`, `collaboration.test.ts`, `exquisiteBadge.test.ts`, `friends.test.ts`, `inputEdgeCases.test.ts`, `limits.test.ts`, `notes.test.ts`, `projects.test.ts`, `recordings.test.ts`, `stemsSend.test.ts`, `stemsVersion.test.ts`
- **Approach:**
  1. Write the helper per KTD12.
  2. Replace the body of each suite's sign-up helper with a call to it.
  3. `inputEdgeCases.test.ts` and `notes.test.ts` assert both sign-up validation errors (400) and successful profiles from the same helper. Keep the 400 assertions on the sign-up response, and read successful profile fields (`skillNotes`, `id`) from the confirmed sign-in response. Their `toBe(201)` checks become checks that the account was created.
  4. Leave assertions about project, recording and friend behavior unchanged.
- **Patterns to follow:** the existing `signedIn` helpers and `server/test/fixtures.ts`.
- **Test expectation:** none new. This unit keeps existing coverage running, and the proof is the full server suite passing with no assertion about non-auth behavior weakened.
- **Verification:** `npm test -w server` passes in full.

### U4. Client API and auth state

- **Goal:** the client calls the new endpoints, and auth state follows the new flow.
- **Requirements:** R1, R3, R4. Implements KTD7 and KTD13.
- **Dependencies:** U2 (shared types and messages).
- **Files:**
  - `client/src/api/client.ts` (`signUp` returns `SignUpResponse`; new `confirmEmail` and `resendConfirmation`)
  - `client/src/auth/AuthProvider.tsx`
  - `client/src/auth/useAuth.ts` (`AuthState` gains `confirmEmail`, and the `signUp` return type changes)
  - Tests: `client/src/api/client.test.ts`. It catches request and response shapes against the fake `fetch`. It cannot catch a mismatch with the real server; U2's supertest suite covers that.
- **Approach:**
  1. `signUp` resolves with the address and leaves the status `signedOut`.
  2. `confirmEmail(token)` sets `signedIn` with the returned user.
  3. `resendConfirmation` takes `{ email }` or `{ token }`.
- **Patterns to follow:** the existing `signIn` and `updateSkills` callbacks in `AuthProvider.tsx`, and the `request<T>` helpers in `client.ts`.
- **Test scenarios:**
  - `signUp` posts the form body and resolves with `{ email }`.
  - `confirmEmail` posts `{ token }` to `/api/auth/confirm-email` and resolves with the `PublicUser`.
  - `confirmEmail` rejects with an `ApiError` carrying status 410 and the expired message.
  - `resendConfirmation({ email })` and `resendConfirmation({ token })` post their bodies to `/api/auth/resend-confirmation`.
- **Verification:** the client tests pass, and `npm run typecheck` is clean.

### U5. Check-email, confirm-email and blocked sign-in screens

- **Goal:** people see "Check your email" after sign-up, can confirm from the link, can get a new link from every dead end, and are told to confirm when they sign in too early.
- **Requirements:** R1–R4, F1, F2, AE1, AE2, AE5. Implements KTD3 and KTD13.
- **Dependencies:** U4.
- **Files:**
  - `client/src/auth/CheckEmailPage.tsx` (new)
  - `client/src/auth/ConfirmEmailPage.tsx` (new)
  - `client/src/auth/ResendConfirmation.tsx` (new)
  - `client/src/auth/SignUpPage.tsx` (navigate to `/check-email` with `{ email }` in state after sign-up)
  - `client/src/auth/SignInPage.tsx` (403 `EMAIL_NOT_CONFIRMED` shows the message and `ResendConfirmation` for the typed address)
  - `client/src/App.tsx` (two routes in the signed-out group)
  - Tests: `client/src/auth/auth.test.tsx` (update the sign-up tests and add the sign-in blocked case), `client/src/auth/emailConfirmation.test.tsx` (new, for the check and confirm pages), `client/src/welcome/WelcomePage.test.tsx` (its sign-up fixture now gets the `{ email }` response). These React Testing Library tests with a fake `fetch` catch the screen states and requests. They cannot catch StrictMode's double effect unless the test renders inside `StrictMode`, so the confirm-page test must.
- **Approach:**
  1. `ConfirmEmailPage` reads `token` from the query string and confirms once (KTD3).
  2. On success it navigates to the feed (`/`).
  3. On 410 it shows the expired message and `ResendConfirmation` with the token.
  4. On 409 it shows the used message with a link to `/signin` and, per R3, `ResendConfirmation` with the token (see Open Questions).
  5. On 400 it shows the invalid message and `ResendConfirmation` asking for the address.
  6. While the request is in flight it shows "Confirming your email…" in a `role="status"` region. On a network error or 5xx it says the link was not used and offers "Try again", which re-sends the same token.
  7. `ResendConfirmation` disables its button while sending. After a 200 it shows the server's message and stays disabled for 60 seconds, matching the KTD9 cooldown. After a 429 it shows the wait message. Messages go in a `role="status"` region.
  8. Reuse the existing auth page classes, and add no CSS (see System-Wide Impact).
- **Patterns to follow:** the step-focus handling and the `errorMessage` usage in `SignUpPage.tsx`, the `renderApp` and `envelope` test helpers in `auth.test.tsx`, and the voice of the existing form copy.
- **Test scenarios:**
  - Covers F1 and R1. Finishing sign-up shows "Check your email" naming the address, and the user stays signed out.
  - Pressing resend on the check-email page posts `{ email }` and shows the confirmation message.
  - A 429 from resend shows the wait message.
  - After a successful resend the button stays disabled for 60 seconds and then re-enables (fake timers).
  - Opening `/check-email` with no router state shows an address field before resending.
  - Covers AE1. `/confirm-email?token=abc`, rendered in `StrictMode`, sends exactly one confirm request and then shows the feed as signed in.
  - Covers AE1. A 409 answer shows "already used" with a sign-in link and the resend option R3 asks for.
  - Covers AE5. A 410 answer shows the expired message, and its resend button posts `{ token: 'abc' }`.
  - A 400 answer, or a missing token, shows the invalid-link message and an address field for resending.
  - A network failure on confirm shows the not-used message, and "Try again" re-sends the same token.
  - Covers AE2 and F2. A sign-in answered with 403 `EMAIL_NOT_CONFIRMED` shows the confirm-first message and a resend button for the typed address, and stays on the sign-in page.
  - A sign-in answered with 401 still shows the invalid-credentials message with no resend option.
  - A 409 from sign-up still returns to step 1 with the "Sign in instead" link (existing behavior kept).
- **Verification:** the client tests pass. A local run with no mail settings goes through sign-up, takes the link from the server log, opens it, and ends signed in (R11).

### U6. API, setup and concept docs

- **Goal:** teammates and future readers can find the new endpoints, settings and account state.
- **Requirements:** R10, R11 (documented settings and local behavior).
- **Dependencies:** U2, U5.
- **Files:**
  - `docs/api.md` (endpoint table rows for sign-up, sign-in, confirm-email and resend-confirmation; the "Authentication and picker options" section; the new 403 and 410 meanings in the error-handling table)
  - `docs/setup.md` (section 6 env table, the required-variables sentence, section 7 local-dev note that links are logged without `RESEND_API_KEY`, a section 8 smoke-check line for a real confirmation email, and the section 9 troubleshooting row)
  - `CONCEPTS.md` (a short "Account" entry: an account is unconfirmed until its email link is clicked, can do nothing until then, and accounts from before confirmation existed count as confirmed)
- **Approach:** edit only the auth-related parts of `docs/api.md` (see System-Wide Impact). Give no real key values, only variable names and the `MAIL_FROM` example from Dependencies.
- **Test expectation:** none (documentation only).
- **Verification:** every endpoint and status in KTD7 appears in `docs/api.md`, and every variable in KTD5 appears in `docs/setup.md`.

---

## Verification Contract

| Gate | Command or check | Proves |
| --- | --- | --- |
| Types | `npm run typecheck` (repo root) | shared types line up across server and client |
| Lint | `npm run lint` | oxlint is clean |
| Tests | `npm test` (server and client vitest; server uses mongodb-memory-server) | U1–U5 scenarios and every existing suite |
| Build | `npm run build` | client and server compile for Render |
| Local end to end | `npm run dev` with no `RESEND_API_KEY`: sign up, copy the link from the server log, open it | R11, F1 |
| Merge gate | raburt3 confirms Resend shows `mail.exquisitechorus.com` verified | email can actually be delivered |
| Post-deploy smoke | raburt3 signs up on the live site with an inbox they control, receives the email from `MAIL_FROM`, confirms, and checks the Dm87 demo account still signs in | R9, AE4 in production |

---

## Definition of Done

- U1–U6 are complete, and every gate in the Verification Contract up to the local end-to-end check passes on the feature branch.
- Every AE1–AE5 has a passing test that names it.
- No production data was written and no migration script was added (KTD1).
- No raw token, API key or password appears in the database, a production or error log line, or a test snapshot. The development `logMailer` link (R11) is the only place a raw token is printed.
- Abandoned approaches and debugging code are removed from the diff.
- One PR is open with the merge gate stated in its description. It stays unmerged until raburt3 confirms the domain is verified and merges it.

---

## Decisions After Planning Review (2026-12-13, raburt3)

These supersede any conflicting text in the Key Technical Decisions and Implementation Units below; ce-work applies them.

1. **Password on confirm (P1 below: adopted).** `POST /api/auth/confirm-email` takes `{ token, password }`. It confirms and signs in only when the token is current, unexpired and the password matches; a wrong password or unknown token gets the same answer. Nothing is sent on page load, so StrictMode double effects and mail scanners cannot use up a link. The Confirm-email page is a form: it shows the address the link is for when the token is valid (a lookup that reveals only the masked address is acceptable, or no address at all; choose the simpler) and asks for the password. Rate-limit wrong-password attempts on this route per token and per IP (password guessing is now possible here), like the login limiter.
2. **Used links** show "This email is already confirmed" with a link to sign in, and no resend option.
3. **Sign-up limiter** goes from 10 to 30 per 15 minutes per IP (R12); update its tests.

## Deferred / Open Questions

These are review items left for raburt3. They do not block building the plan as written, but the first one should be settled before the PR merges.

### From 2026-12-13 review

- **Someone can pre-register a victim's address, and the victim's click hands them the account** (Product Contract R3, confirming signs the person in; KTD6, a new sign-up replaces an unconfirmed account) (P1, adversarial and security-lens, confidence 75)

  As planned, the Objective can still fail. An attacker signs up with a victim's address and chooses the password. The victim gets a genuine confirmation email, clicks it, and the click confirms the account and signs the victim in. The attacker now holds a confirmed account under the victim's address and knows its password, and the victim's own later sign-up gets 409, with no password reset to recover it. KTD6 adds a second path: an attacker can replace a victim's pending sign-up, so the next email the victim clicks belongs to the attacker's account. A link opened while the victim is signed in also silently switches the session to the attacker's account. The "ignore this email if you didn't sign up" line added to KTD11 only reduces the risk.
  Change (recommended; it rewords R3 and F1, so it needs raburt3's approval): the confirm page asks for the account's password, and `POST /api/auth/confirm-email` takes `{ token, password }`. It confirms and signs in only when the password matches, and a wrong password gets the same answer as an invalid link. This closes all three paths, and it also removes the StrictMode double-send and mail-scanner concerns, because nothing is sent until the person submits. Lighter alternative that keeps R3's wording: a "Confirm my email" button that shows the address, plus a "sign out and continue?" prompt when someone is already signed in. It still lets a victim who presses the button hand over the account.
