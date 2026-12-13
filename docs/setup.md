# Cloud setup and deployment

How to stand up AWS (S3), MongoDB Atlas and Render for Exquisite Chorus, run it locally against
dev resources, and check a deploy. Do the steps in order; the budget alert comes before any upload.

Placeholders: `<bucket>` is the production bucket name, `<service>` the Render service name,
`<region>` the AWS region (default `us-east-2`).

**Live production (set up Dec 4, 2026):** service `exquisite-chorus` at
https://exquisite-chorus.onrender.com (Render, Ohio, free plan, auto-deploys `main`); bucket
`exquisite-chorus-audio` in `us-east-2` with app user `exquisite-chorus-app`; Atlas M0 cluster
in AWS Ohio, database `exquisite-chorus`. Dev bucket: `exquisite-chorus-audio-dev` with user
`exquisite-chorus-dev`.

## 1. Prerequisites

1. Node 24 (`.node-version`) and Python 3 (for the scripts in `scripts/`).
2. Access to the GitHub repo `DJRkod/exquisite-chorus`.
3. Accounts: AWS, MongoDB Atlas, Render (sign in to Render with GitHub).
4. Secrets never go in Git. They live only in gitignored files (`.env`,
   `.env.production`, `.render_api_key`, `.aws_credentials`) and in Render's env var settings.
   After creating or changing any of them, run `python scripts/protect_secrets.py` (raburt3's
   machine) so the LLM log redacts them.

## 2. AWS account and budget alert (do this first)

1. Sign in as the account owner. In **Billing and Cost Management → Free plan** (or the account
   menu), confirm the account is on the **Free plan** offered to accounts created after
   July 15, 2025. Stay on it; do not upgrade to a paid plan.
2. **Billing and Cost Management → Budgets → Create budget**:
   - Budget setup: **Customize (advanced)**; type **Cost budget**.
   - Name `exquisite-chorus-5usd`; period **Monthly**; recurring; fixed amount **$5.00**.
   - Alerts: add six thresholds, each emailing the team owner's address:
     50%, 80%, 100% of budgeted amount on **Actual** costs, and 50%, 80%, 100% on
     **Forecasted** costs.
   - Create. Confirm it appears in the Budgets list before uploading anything (R8).
3. Never create or use root access keys. All programmatic access goes through the IAM users below.

## 3. S3 buckets

Create two buckets: production `<bucket>` (e.g. `exquisite-chorus-audio`) and dev `<bucket>-dev`.
Separate buckets plus separate IAM users mean laptop keys can never touch production audio.

For each bucket, in **S3 → Create bucket**:

1. **AWS Region**: `<region>`; it must equal `AWS_REGION` in that environment.
2. **Object Ownership**: **ACLs disabled (Bucket owner enforced)**.
3. **Block Public Access**: leave **Block all public access** checked (all four boxes ON).
4. Versioning off, default encryption SSE-S3 (defaults). Create.

Then open the bucket → **Permissions → Cross-origin resource sharing (CORS) → Edit** and paste.

Production bucket (Render origin only):

```json
[
  {
    "AllowedOrigins": ["https://<service>.onrender.com"],
    "AllowedMethods": ["GET", "HEAD", "POST"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

Dev bucket (local Vite dev server only):

```json
[
  {
    "AllowedOrigins": ["http://localhost:5173"],
    "AllowedMethods": ["GET", "HEAD", "POST"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

Lifecycle rules, on both buckets: **Management → Create lifecycle rule**.

1. Rule `expire-pending`: scope **Limit the scope using filters**, prefix `pending/`;
   actions **Expire current versions of objects** after **1** day.
2. Rule `abort-incomplete-multipart`: scope **Apply to all objects** (acknowledge the warning);
   action **Delete expired object delete markers or incomplete multipart uploads → Delete
   incomplete multipart uploads** after **1** day.

The same rules as JSON (for `aws s3api put-bucket-lifecycle-configuration`, if you prefer the CLI):

```json
{
  "Rules": [
    {
      "ID": "expire-pending",
      "Filter": { "Prefix": "pending/" },
      "Status": "Enabled",
      "Expiration": { "Days": 1 }
    },
    {
      "ID": "abort-incomplete-multipart",
      "Filter": {},
      "Status": "Enabled",
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 1 }
    }
  ]
}
```

## 4. IAM users and access keys

Create one user per bucket: `exquisite-chorus-app` (production) and `exquisite-chorus-dev`.

1. **IAM → Users → Create user**; name as above; do **not** grant console access; no groups or
   managed policies. Create.
2. Open the user → **Permissions → Add permissions → Create inline policy → JSON**, paste
   (with that user's bucket name), name it `s3-<bucket>`:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Sid": "Objects",
         "Effect": "Allow",
         "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::<bucket>/*"
       },
       {
         "Sid": "ListForNotFound",
         "Effect": "Allow",
         "Action": "s3:ListBucket",
         "Resource": "arn:aws:s3:::<bucket>"
       }
     ]
   }
   ```

   `s3:ListBucket` is required: without it S3 answers 403 instead of 404 for a missing object,
   and the recording confirm step relies on telling those apart.
3. **Security credentials → Create access key → Application running outside AWS**. Copy the
   access key ID and secret into the matching env file (production keys → `.env.production`
   and Render; dev keys → your local `.env`). The secret is shown once.
4. If a key may have leaked: deactivate and delete it here, create a new one, update Render/env.

## 5. MongoDB Atlas

1. **Create a project** `exquisite-chorus` → **Create cluster → M0 (Free)**, provider AWS,
   region nearest `<region>` (e.g. `us-east-2` Ohio).
2. **Security → Database Access → Add new database user**: password auth, username e.g.
   `app`, **Autogenerate Secure Password** (copy it). Under **Database User Privileges →
   Specific Privileges** choose **readWrite** on database `exquisite-chorus` only (not
   `readWriteAnyDatabase` / Atlas admin).
   Optional: a second user `app-dev` with readWrite on `exquisite-chorus-dev` for local work.
3. **Security → Network Access → Add IP address → Allow access from anywhere** (`0.0.0.0/0`).
   Render's free plan has no static outbound IPs, so the strong generated password is the guard.
4. **Clusters → Connect → Drivers** and copy the string; insert the password and the database
   name before the `?`:
   `mongodb+srv://app:<password>@<cluster>.mongodb.net/exquisite-chorus?retryWrites=true&w=majority`
   URL-encode the password if it contains `@ : / ? # %`.

## 6. Render web service

The app is one Web Service: Express serves the built client and the API from the same origin.

1. Generate a session secret (48 random bytes, 64 chars):
   `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
2. **Render dashboard → New → Web Service → Git provider** → pick `DJRkod/exquisite-chorus`.
   - Name `<service>` (gives `https://<service>.onrender.com`); Region **Ohio** (near `us-east-2`).
   - Branch `main` (or the branch being tested); Root Directory empty; Language **Node**.
   - **Build Command**: `npm ci --include=dev && npm run build`
     (`NODE_ENV=production` makes `npm ci` skip devDependencies, which the build needs).
   - **Start Command**: `npm start`
   - **Instance Type**: **Free**.
3. **Environment Variables** (Add from .env works too):

   | Key | Value |
   | --- | --- |
   | `NODE_VERSION` | `24` |
   | `NODE_ENV` | `production` |
   | `TRUST_PROXY` | `3` (Render puts three proxies in front of the app; see below) |
   | `APP_ORIGIN` | `https://<service>.onrender.com` |
   | `MONGODB_URI` | Atlas string from step 5.4 |
   | `SESSION_SECRET` | output of step 6.1 (32+ chars required) |
   | `AWS_REGION` | `<region>` |
   | `AWS_ACCESS_KEY_ID` | production IAM user's key |
   | `AWS_SECRET_ACCESS_KEY` | production IAM user's secret |
   | `S3_BUCKET` | `<bucket>` |
   | `RESEND_API_KEY` | Resend sending-only API key (confirmation emails) |
   | `MAIL_FROM` | `Exquisite Chorus <no-reply@mail.exquisitechorus.com>` |
   | `APP_URL` | site address the emailed links open, e.g. `https://<service>.onrender.com` |

   The server refuses to start in production if `MONGODB_URI`, `SESSION_SECRET`, `APP_ORIGIN`,
   `S3_BUCKET`, `AWS_REGION`, `RESEND_API_KEY`, `MAIL_FROM` or `APP_URL` is missing, if `APP_URL`
   is not an http(s) address, or if the secret is under 32 characters. Only the web server needs
   the three mail settings: scripts that load `.env.production` (seeding, conversions) run without
   them. The sending domain (`mail.exquisitechorus.com`) must show as Verified in Resend,
   or confirmation emails won't arrive.
4. **Advanced → Health Check Path**: `/api/health`. Auto-Deploy: on. **Create Web Service**.
5. Scripted alternative (same settings): put the table's values in `.env.production` (KEY=VALUE,
   gitignored) and a Render API key in `.render_api_key`, then
   ```sh
   python scripts/protect_secrets.py
   python scripts/deploy_render.py --dry-run          # check names and settings; no network calls
   python scripts/deploy_render.py --name <service> --branch main
   ```
   Create the key under **Account Settings → API Keys → Create API key**. Keys are scoped to one
   workspace; click **Clear all**, then grant only what the script uses:

   | Category → subcategory | Level |
   | --- | --- |
   | Services → Web and private services, static sites, background workers, and cron jobs | Read & write |
   | Services → Environment variables and secret files | Write |
   | Deploys → Deployment information | Read |
   | Deploys → Run deployments | Run |
   | Workspaces → Members, notifications, webhooks, and log and metric streams | Read |

   This set created and deployed the production service on Dec 4, 2026. Keys have no expiry:
   revoke the key (trash icon) and delete `.render_api_key` once the deploy is live. The running
   service does not need it.
6. If the service URL differs from what you put in `APP_ORIGIN` or the production CORS rule,
   fix both and redeploy.
7. The free instance sleeps after 15 minutes idle; the first request takes about a minute and
   the app shows a wake-up banner meanwhile. Open the URL a minute before demos and grading.

## 7. Local development

1. `npm install`.
2. Copy `.env.example` to `.env` in the repo root and fill it in. Keep
   `NODE_ENV=development`, `APP_ORIGIN=http://localhost:5173`, leave `TRUST_PROXY` empty.
3. Use dev resources only: `S3_BUCKET=<bucket>-dev`, the dev IAM user's keys, and either a local
   MongoDB (`mongodb://localhost:27017/exquisite-chorus`) or the Atlas dev database.
4. `npm run dev`, open http://localhost:5173. Without a database the API still starts and
   `/api/health` reports the database state.
5. Leave `RESEND_API_KEY` empty: sign-up then writes the confirmation email, link included, to
   the server log instead of sending it. Open that link to confirm the account. `APP_URL` defaults
   to the first `APP_ORIGIN`.

## 7a. Seeding production and the Dm87 demo

Do these after the first deploy, and again only if the demo data needs resetting.

1. **Seed the demo users and prototype projects.** From your own terminal (never inside an
   LLM session, so the connection string can't reach a chat log), in the repo root:
   `npm run seed -- --env-file .env.production`. The seed prints counts only. Re-running it
   replaces only the projects it defines; anything made through the app, Dm87 included, stays.
2. **Put the Dm87 stems in one folder** outside the repo: `Dm87 1 Drums.flac`,
   `Dm87 2 303.flac` and `Dm87 5 Bass.flac` from `Dm87.zip`. They are used as they are; no mix
   is made from them.
3. **Put Dm87 on the site** through its public API as the demo users:
   `npm run demo:audio -- https://<service>.onrender.com "<folder with the three stems>"`.
   It uploads Sam's drums and 303 and creates Dm87 with them as version 1's stems (Drums, and
   Synth named 303), then uploads Kai's bass and adds v2, which keeps both of Sam's stems, adds
   the bass and says what the song still needs (guitar, keys, vocals, lyrics). Each step
   checks how far Dm87 already got, so running it again finishes a run that stopped partway
   and changes nothing once v2 exists. It needs no secrets; it uses the public demo password.
4. Check: sign in as Riley, find Dm87 in the feed, play v1 and v2.

## 7b. Converting the live Dm87 to stems

The live Dm87 was made before stems, so its versions are full mixes. `npm run convert:dm87`
converts it in place, keeping every version's number, author, note, approval, parent and needs:
v1 (CS) plays the Drums and 303 stems, v2 (409) keeps both and adds the Bass stem, v4 (RAB)
keeps v2's three and adds the guitar solo stem, and v5 (UIUC Web) keeps v1's two and plays its
own 12-second bass as a stem, with its MIDI file unchanged. Every stem plays at full volume:
the stem files reproduce each old mix at that balance. The dry run and `--apply` refuse,
writing nothing, unless Dm87's versions are exactly 1, 2, 4 and 5 with those authors and parents, and it prints only
counts and version numbers.

Never run it against production without raburt3's go-ahead. Run it from your own terminal,
never inside an LLM session.

1. **Gather the four stems** in one folder outside the repo: `Dm87 1 Drums.flac`,
   `Dm87 2 303.flac` and `Dm87 5 Bass.flac` from `Dm87.zip`, and the recovered
   `Dm87 4 Guitar solo.flac`.
2. **Check the env file.** Besides `MONGODB_URI`, the conversion uploads straight to the
   bucket, so `.env.production` needs `S3_BUCKET`, `AWS_REGION`, `AWS_ACCESS_KEY_ID` and
   `AWS_SECRET_ACCESS_KEY` (the app user's keys). The script names any that are missing,
   never their values.
3. **Dry run:** `npm run convert:dm87 -- "<folder>" --env-file .env.production`. It checks
   Dm87 and the four files, prints what it would do, and writes nothing. Expect versions
   1, 2, 4, 5 and 4 stem files to upload.
4. **Apply:** `npm run convert:dm87 -- "<folder>" --apply --env-file .env.production`. It
   uploads the four stems as their versions' authors, gives each version its stems and marks
   Dm87 as a stems project. Each of v1, v2 and v4 keeps its old mix, still claimed, so
   nothing is lost yet; deleting one of those versions on the site deletes its old mix too.
   If it stops partway, run the same command again: it reuses the stems already uploaded,
   finishes the versions still without stems, and leaves the ones that already play stems
   (and any balance or finished mix saved on them) as they are.
5. **Listen** on the live site to v1, v2, v4 and v5: each plays its stems together, and v1,
   v2 and v4 sound as their old mixes did (overall loudness may differ). v4 still shows RAB,
   "Added a little guitar solo." and parent v2.
6. **Release the old mixes** once they sound right:
   `npm run convert:dm87 -- --release-premixes --env-file .env.production`. It lets go of the
   old mixes the versions kept in step 4, and nothing else, and the leftover sweep deletes
   them from the bucket on its next run. Versions added or deleted since step 4 don't stop
   it. It refuses until step 4 has run (while any version still plays a full mix).

## 7c. Adding waveform outlines to existing recordings

New audio uploads save a loudness outline, which the waveform draws, measured in the browser.
Recordings uploaded before that have none and draw as a plain lane. `npm run backfill:outlines`
fills them in: it fetches each ready audio recording without an outline through a short-lived
playback link, decodes it with ffmpeg, and saves the outline. It needs S3 read and recording
writes only, and prints counts only.

Run it after the pull request that added outlines is merged and deployed, from your own
terminal, never inside an LLM session.

1. **Install ffmpeg** and check that `ffmpeg -version` runs. Render never needs it.
2. **Check the env file.** `.env.production` needs `MONGODB_URI`, `S3_BUCKET`, `AWS_REGION`,
   `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. The script names any that are missing,
   never their values.
3. **Dry run:** `npm run backfill:outlines -- --env-file .env.production`. It checks that
   ffmpeg runs and prints how many recordings it would fill in and how many already have an
   outline. It writes nothing.
4. **Apply:** `npm run backfill:outlines -- --apply --env-file .env.production`. It fills them
   in one at a time and prints how many it filled, skipped and failed. A recording that can't
   be fetched or decoded is left without an outline and the command exits non-zero; running
   it again retries only the ones still without one.
5. **Check:** run the dry run again. It should report 0 to fill, apart from any failures.

## 8. Post-deploy smoke checklist

Run on the Render URL after each deploy that changes infrastructure; record results in the PR.

- [ ] `https://<service>.onrender.com` loads over HTTPS (padlock, no mixed-content warnings).
- [ ] After 15+ minutes idle, the first load shows the wake-up banner, then the app.
- [ ] `https://<service>.onrender.com/api/health` returns 200 with the database connected.
- [ ] Sign up with an inbox you control: "Check your email" appears, an email from `MAIL_FROM`
      arrives, its link asks for the password and signs you in. Reload (still signed in), sign
      out, sign in again. The Dm87 demo account still signs in without confirming.
- [ ] Start a project by uploading a recording (a file); open the project page and play it.
- [ ] While it plays, open another page: it keeps playing in the bar at the bottom.
- [ ] S3 console: the object is under `audio/<userId>/`; nothing lingers under `pending/` after
      confirm.
- [ ] AWS Budgets shows the $5 budget with its alerts.
- [ ] Secret scan: for each secret value, `git grep -F "<value>"` and
      `git log -p -S "<value>"` find nothing, and `llm_logs_raburt3.csv` does not contain it.
      (Type values into the command locally; never paste them into an LLM chat.)
- [ ] Cross-browser playback: play the uploaded recording on its project page in Chrome, Firefox
      and Safari; note the results in the PR description.

Test with a throwaway account (an `@example.com` email) and human-made audio; Windows' own
`C:\Windows\Media\*.wav` files work. Test recordings can be deleted from My projects (unless a
project uses them). The app cannot delete users, so remove test accounts by hand afterwards,
database first so the site never lists recordings whose audio is gone:

1. Atlas → **Browse Collections** → `exquisite-chorus`: delete the account's documents in
   `recordings` (match `owner` to the user's `_id`), then its document in `users`.
2. S3 → `<bucket>` → `audio/`: delete the folder named after that `_id`.

### Results

Record each launch check here with its date: the $5 budget alert, the wake-up banner, the
Chrome/Firefox/Safari pass, and the demo check (Riley sees Dm87 in the feed, v1 and v2 play,
and the contribute-page mixer plays v2 with a part).

## 9. Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| Upload fails with CORS error, `AccessDenied` or `SignatureDoesNotMatch` | Bucket CORS missing the exact origin (scheme, host, no trailing slash); IAM policy missing `s3:PutObject` on `<bucket>/*`; wrong `AWS_REGION`/bucket pair; file type not `audio/*` or over 100 MB. |
| Confirm returns 403 / "access denied" instead of 404 | IAM policy missing `s3:ListBucket` on `arn:aws:s3:::<bucket>` (no `/*`). |
| Playback or the mixer fails but upload works | CORS lacks `GET`/`HEAD` for that origin; presigned URL expired (reload). |
| Signed in, but reload signs you out / cookie not kept | `APP_ORIGIN` not exactly `https://<service>.onrender.com`; `TRUST_PROXY` unset or `false`, so the secure cookie is never set. (It should be `3` on Render: with fewer, login rate limits count by a rotating proxy address instead of by visitor.) |
| Build fails with `tsc`/`vite: not found` | Build command lacks `--include=dev`. |
| Deploy fails at start: "Missing required environment variables" or short `SESSION_SECRET` | Add the named variables in Render → Environment; regenerate the secret. |
| Sign-up says "Check your email" but no email arrives | Check the spam folder; Resend must show the sending domain as Verified; the Render logs show "Could not send a confirmation email" with Resend's reason (a wrong key, a `MAIL_FROM` outside the verified domain, or the daily sending quota). |
| Start fails with MongoDB timeout | Atlas Network Access lacks `0.0.0.0/0`, wrong password (URL-encode it), or user lacks `readWrite` on the database named in the URI. |
| Health check keeps failing | Health Check Path must be `/api/health`; see the Render logs. |
