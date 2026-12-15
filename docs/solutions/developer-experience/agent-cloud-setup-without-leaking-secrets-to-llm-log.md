---
title: Letting an agent set up AWS and Render without secrets reaching the public LLM log
date: 2026-12-04
last_updated: 2026-12-14
category: developer-experience
module: cloud setup by a coding agent (aws CLI, scripts/deploy_render.py, LLM log export)
problem_type: developer_experience
component: development_workflow
related_components: [infrastructure]
severity: high
applies_when:
  - "A coding agent is asked to create or change AWS, Render or Atlas resources for this repo"
  - "A human offers to give the agent credentials so it can do cloud setup itself"
  - "An agent runs a command or browser step whose output can include keys, account ids or signed URLs"
  - "An agent drives Render, Squarespace or the AWS console in a browser the human signed into"
tags: [secrets, llm-log, aws-cli, iam, render, deploy, redaction, playwright, dashboard]
---

# Letting an agent set up AWS and Render without secrets reaching the public LLM log

## Context

Everything a coding agent sees in a session is exported to `llm_logs_raburt3.csv` by `scripts/export_llm_logs.py`. That CSV is committed to a public repo (`scripts/export_llm_logs.py:30`; `CLAUDE.md` says the script regenerates it). The export redacts four kinds of text:
- **Listed values:** anything in the gitignored `.llm_log_redact.txt` (`scripts/export_llm_logs.py:33`, `:162`).
- **Known token formats:** private keys, GitHub tokens, Anthropic and OpenAI-style `sk-` keys, `AKIA`/`ASIA` AWS access key IDs, Slack and npm tokens, JWTs (`scripts/export_llm_logs.py:38-48`).
- **URL passwords:** the password in `user:password@host` (`scripts/export_llm_logs.py:50`).
- **Email addresses:** any address not on a short public allowlist (`scripts/export_llm_logs.py:34-35`).

`scripts/protect_secrets.py` fills `.llm_log_redact.txt` from the gitignored env files. It reads `.env`, `server/.env`, `.env.production`, `.render_api_key` and `.aws_credentials` (`scripts/protect_secrets.py:22-23`). So the list only covers secrets that were already in those files when the script last ran.

That leaves a gap. An AWS **secret** access key has no fixed prefix, and neither does an Atlas password, so neither matches a pattern. The pattern list also includes nothing for Render keys. If one of these is printed while the agent is working, and it wasn't in an env file beforehand, it reaches the committed log.

When the production stack was set up on 2026-12-04, the user asked whether they could give the agent credentials to do the setup itself. The pattern below came from that, and it worked end to end.

## Guidance

**Give the agent a temporary, named CLI profile, never raw keys.**

1. **The human creates a throwaway IAM user** in the console, for example `ec-setup-temp`, with the managed policies the job needs (S3 and IAM full access for bucket and user setup). Never use root keys.
2. **The human stores its key in their own terminal, outside the agent:** `aws configure --profile ec-setup`. This writes `~/.aws/credentials`, which the agent never opens. Don't use the agent's shell-escape prefix (`!` in Claude Code) for this, because that output lands in the session too.
3. **The agent passes `--profile ec-setup` on every `aws` command.** It shows each command before running it and reads the settings back afterwards to confirm them.

**Keep secret-producing steps on the human's side.**

- **Never run `aws iam create-access-key` from the agent.** It prints `SecretAccessKey`. The human creates the app user's key in the console (**Application running outside AWS**) and pastes it straight into `.env.production` and Render.
- **The human writes `.env.production` and `.render_api_key`,** then runs `python scripts/protect_secrets.py` in their own terminal. Only after that may the agent run scripts that read those files.
- **The agent may run `scripts/deploy_render.py`.** It prints variable names and counts, never values (`scripts/deploy_render.py:108-117`), and removes the key and env values from API error text (`scripts/deploy_render.py:121-125`, applied at `:141`). `--dry-run` makes no network calls, so it proves the files parse but doesn't test the key.
- **Atlas stays manual.** The database password lives only in `MONGODB_URI`.

**Watch for secret-adjacent output the patterns don't catch.**

- **AWS account number.** `aws s3api list-buckets` lists every bucket in the account, including bucket names that embed the 12-digit account number (for example `cdk-…-<account>-us-east-1`) and other projects' buckets. Scope listings with `--query` or `--prefix` to this project's names. Mask the account number in `sts get-caller-identity` output, for example with `sed -E 's/[0-9]{12}/<account>/'`.
- **Presigned S3 URLs.** Browser network logs from Playwright include the app user's access key ID in `X-Amz-Credential`. The export's `AKIA` pattern redacts it, and the URLs expire in an hour. Still, prefer filtering network output to status codes when you don't need the URL.
- **Smoke-test accounts.** A smoke-test account's password typed into the browser ends up in the log, so treat that account as public and delete it afterwards. `docs/setup.md` §8 has the cleanup steps.

**Clean up in this order once setup is verified.**

1. Use the setup profile for anything still pending. CORS can only be set once the real Render URL exists, and deleting smoke-test objects needs S3 access.
2. Delete the IAM setup user in the console. That disables its key.
3. Remove the `[ec-setup]` block from `~/.aws/credentials` and the `[profile ec-setup]` block from `~/.aws/config`. Each block is the header line plus the lines under it, up to the next `[` header.
4. Revoke the Render API key and delete `.render_api_key`. The running service doesn't need it.

**When the agent drives the human's signed-in dashboards in a browser** (the custom-domain move on 2026-12-14, with Render, Squarespace and the AWS console open in a Playwright window the human signed into):

- **The human signs in; the agent never looks while they type,** and a re-authentication prompt (Squarespace asks for the password again before deleting DNS records) goes back to the human the same way.
- **Render's Environment page masks every value as dots,** in the page and in Playwright's accessibility snapshot, until a field is clicked. Clicking one reveals only that field. So change one variable by clicking just that field, selecting its text and typing the new value, and read back only the keys you touched. Unrevealed variables are not in the DOM as editable fields, and saving keeps them. Do not script anything that clicks "Show secret" or reads every value field.
- **Every Playwright action writes a page capture to disk.** Navigating, clicking or typing saves a `.yml` snapshot into the gitignored `.playwright-mcp/`, and `browser_snapshot` with a `filename` can land in the repo root instead (one did, as `render-settings.yml`). Delete the captures from secret-bearing pages right after the step, without reading them.
- **Read big pages with `browser_evaluate` and filter, not by printing a snapshot.** Dashboard pages also show personal details: Render's settings page lists the Git credential's email, and Squarespace's domain overview shows the registrant's name and postal address. Navigate straight to the page you need (the DNS settings, the bucket's CORS editor) and extract only the rows you need, scrubbing email addresses in the script.
- **Edit code editors through their API, not keystrokes.** The S3 CORS editor is Ace: `ace.edit(document.querySelector('.ace_editor')).setValue(json, 1)` replaced the rule reliably and let the script return the before and after text for checking.

**Give a Render key only the permissions it needs.** Render API keys can be limited to one workspace and to specific permissions. `docs/setup.md` §6 step 5 lists the five that `deploy_render.py` needs (added in PR #24 with this doc). A first research pass summarized Render's docs wrongly and produced invented permission names. Ask the research agent to reproduce the docs' permission list verbatim rather than summarize it.

## Why This Matters

The log is public and permanent once committed, and redaction only fails safe for secrets it already knows about. One `create-access-key` or a stray `cat .env.production` puts a live production credential in Git history. Rotating that key then means touching Render, `.env.production` and the redaction list, and the old value stays in history.

The setup-profile pattern keeps the agent useful: it ran bucket creation, the public-access block, lifecycle rules, the app user and its policy, the read-back checks, CORS and the deploy. The only steps left to the human are the few that print a secret.

## When to Apply

- Any cloud setup or change an agent does for this repo: new buckets, IAM users, Render services, key rotation.
- Any time a user offers to "give the agent credentials".
- Before an agent runs a listing, describe or browser step against production. Ask whether the output could carry an account number, key or password the export patterns won't catch.

## Examples

Agent-side, safe:

```sh
aws sts get-caller-identity --profile ec-setup --query Arn --output text | sed -E 's/[0-9]{12}/<account>/'
aws s3api create-bucket --profile ec-setup --region us-east-2 --bucket exquisite-chorus-audio \
  --create-bucket-configuration LocationConstraint=us-east-2 --object-ownership BucketOwnerEnforced
aws iam put-user-policy --profile ec-setup --user-name exquisite-chorus-app \
  --policy-name s3-exquisite-chorus-audio --policy-document file://policy.json
python scripts/deploy_render.py --dry-run
```

Agent-side, unsafe (leave these to the human, in their own terminal or the console):

```sh
aws iam create-access-key --user-name exquisite-chorus-app   # prints SecretAccessKey
aws s3api list-buckets                                         # every bucket, account number in names
cat .env.production                                            # every production secret
```
