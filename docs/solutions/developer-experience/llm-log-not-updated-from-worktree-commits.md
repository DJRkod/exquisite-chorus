---
title: Commits from a git worktree leave raburt3's LLM log stale
date: 2026-12-05
category: developer-experience
module: LLM log export (scripts/export_llm_logs.py, .githooks/pre-commit) when an agent commits from a git worktree
problem_type: developer_experience
component: development_workflow
severity: medium
applies_when:
  - "An agent commits from a git worktree outside the main checkout, such as stacked PRs or review fixes under a scratchpad"
  - "A commit prints \"warning: no Claude Code transcripts found there; the log was left as it was\""
  - "llm_logs_raburt3.csv on main has not changed for days while agent work keeps merging"
tags: [llm-log, git-worktree, pre-commit, hooks, export-llm-logs, windows]
---

# Commits from a git worktree leave raburt3's LLM log stale

## Context

`llm_logs_raburt3.csv` is raburt3's course LLM log. The git pre-commit hook rebuilds it and stages it on every commit (`.githooks/pre-commit:5-9`), on raburt3's machine only, where `core.hooksPath .githooks` is set. Worktrees share the repository's config, so the hook runs in every worktree too.

The exporter finds transcripts from where the script file sits, not from the repository: `REPO_ROOT = Path(__file__).resolve().parent.parent` (`scripts/export_llm_logs.py:23`). It turns that path into the folder name under `~/.claude/projects/` (`transcript_dir`, `scripts/export_llm_logs.py:55-57`). Claude Code files the session under the folder it was started in, which is the main checkout. A worktree under the scratchpad has its own path, so the exporter looks in a folder that does not exist. It then prints the warning and keeps the worktree's copy of the log unchanged (`scripts/export_llm_logs.py:262-266`). The commit carries whatever log the branch started from.

The warning is deliberately not an error. On a machine where Claude Code was never used for this repo there is nothing to add, and the commit should go through (comment at `scripts/export_llm_logs.py:263-264`). That reasoning is right for a fresh clone but hides this case.

From Nov 25 to Dec 5, 2026, every agent commit was made from worktrees: stacked PRs #29 to #32 and their review fixes. No log update reached `main` in that time, and the warning printed on every commit unnoticed. Meanwhile the main checkout's copy stayed current, because the Claude Code hooks there run the exporter in hook mode (auto memory [claude]). That copy sat uncommitted on an old feature branch, so it never shipped.

## Guidance

**Fixed on Dec 5, 2026.** The exporter now resolves the main checkout before looking anything up: `main_checkout()` takes the parent of `git rev-parse --path-format=absolute --git-common-dir`, which is the main checkout in every worktree. Transcripts and the redaction term file are both read from there, while the log itself is still written to the checkout the commit runs in. A worktree commit therefore regenerates the full log, and the temporary hard link to `.llm_log_redact.txt` that worktree commits used to need is no longer required. `scripts/test_export_llm_logs.py` (`MainCheckoutTest`) pins this with a real throwaway worktree.

With the fix in place, the "no transcripts found" warning again means only a machine that has never used Claude Code for this repo. If it ever prints on raburt3's machine, treat it as a stale log, not as noise.

A branch cut from a commit older than the fix still runs the old exporter. To ship a current log from such a branch:

1. Run the exporter in the main checkout, where the transcripts are found: `python scripts/export_llm_logs.py`. It should report `N rows from ...\.claude\projects\<main checkout slug>`, with no warning.
2. Put a worktree on the latest `origin/main`, then copy the main checkout's `llm_logs_raburt3.csv` into it. Don't commit from the main checkout, which may be on an old branch holding the user's uncommitted files.
3. Check that the diff only adds lines (`git diff --stat`). A rebuilt log should never drop earlier rows.
4. Scan the new lines for credential-shaped strings before pushing. See the related secrets learning.
5. Commit and push. The hook runs again in the worktree, prints the same warning, and keeps the copied file, which is what you want here.


## Why This Matters

The log is a course requirement, and a gap is easy to miss. Nothing fails: the commits succeed and the PRs merge. The warning scrolls by among the hook's other output. Catching up later is possible only because the main checkout kept a current copy. Had that checkout been cleaned or reset, the rows would still be rebuildable from the transcripts, but only while those transcripts exist on this machine.

A catch-up commit is also large: 82,326 added lines on Dec 5. Any secret that reached a transcript in the meantime arrives in one bulk commit, so check the redaction list before running the catch-up export.

## When to Apply

- Any session that commits from `git worktree add` directories, which `review-pr-in-running-app-without-env-or-s3.md` and stacked-PR work both use.
- Before telling the user that agent work is done, if any commit in the session printed the warning.

## Examples

What a worktree commit prints, from one of the Dec 5 merge commits:

```text
llm_logs_raburt3.csv: 3859 rows from C:\Users\User\.claude\projects\C--Users-User-AppData-Local-Temp-claude-...-scratchpad-ec-pr1
warning: no Claude Code transcripts found there; the log was left as it was
```

What the same exporter prints in the main checkout:

```text
llm_logs_raburt3.csv: 8908 rows from C:\Users\User\.claude\projects\C--Users-User-Dropbox-UIUC-2026-Fall-CS-409-Art-of-Web-Programming-Project
```

The row counts give it away: 3,859 rows is the log as it stood when the branch was cut, and 8,908 is the current one.

## Related

- `docs/solutions/developer-experience/agent-cloud-setup-without-leaking-secrets-to-llm-log.md`: what must never reach the log, and the redaction list the exporter applies.
- `docs/solutions/developer-experience/review-pr-in-running-app-without-env-or-s3.md`: the worktree-under-scratchpad pattern that triggers this when commits follow.
