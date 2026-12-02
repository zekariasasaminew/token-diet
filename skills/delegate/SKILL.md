---
name: delegate
description: Decide whether to hand a task to a cheaper subagent, pick the model, write the brief, and check the report. Use before broad searches, bulk edits, browser loops, or any multi-step task where most of the reading does not need the main model.
---

# Delegate

The main session plans, decides, reviews and verifies. Subagents on cheaper models do bounded work and return a short report, so their reading never lands in the main context, where every token is reread on every later turn.

## Route first

Delegation has a fixed cost (brief, wait, verify). In one benchmark it saved 36% on a medium feature but 3% on a small one.

- **Small and well specified** (a few files, one brief would cover it): no subagent. Do it here.
- **Broad search or reading** whose conclusion you need, not the files (over about 10k tokens): `token-diet:scout` (Haiku, read-only).
- **Medium or larger, well specified** (several layers, known files, a test that proves it): `token-diet:builder` (Sonnet). Parallel builders only on non-overlapping files.
- **Browser loops** over about 10 page actions (forms, scraping): a Sonnet subagent with URLs, data and stop conditions. Every page snapshot is reread on every later turn of whichever session holds it.
- **Vague, design-heavy, or debugging**: keep it on the main model; settle the design before delegating anything.

Keep the work here when you already hold the files and the edit is small, or the brief would be longer than the change.

## Cost facts

- Sonnet is about half of Opus list price, Haiku about a fifth. The bigger saving is context: a subagent's 50k tokens of exploration costs once, while the same 50k in the main session is reread on every later turn.
- Subagents get a 5-minute cache, the main session 1 hour. Long-lived work belongs in the main session or a fresh one, not an idle subagent.
- Set `CLAUDE_CODE_SUBAGENT_MODEL=sonnet` so a subagent spawned without a model does not inherit Opus.

## Brief

The subagent sees nothing of this conversation. Give it:

```markdown
# Task: <one line>
Repo: <absolute path>   Branch: <name, already checked out>
## Goal
<what and why, 2-5 lines>
## Scope
Touch only: <files/dirs>. Do not touch: <files>.
## Decided
<choices already made; do not revisit them>
## Acceptance
- <observable behavior>
- Test: `<exact command>` passes
Expected size: <about N files, about N lines>
If one step takes over 3 tries, stop and report STATUS: blocked with the exact error.
```

Quote exact errors, paths with line ranges, and the snippets it needs, so it does not rediscover them.

## Read the report

- A report is a claim. Check `git diff --stat` and the cited test yourself before relaying it.
- `STATUS: blocked`: answer the question and re-run, or do it yourself.
- Two failed attempts at a tier: do it yourself or go one model up. Don't retry the same brief a third time.
