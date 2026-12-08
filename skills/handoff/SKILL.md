---
name: handoff
description: Write the current session's state to a Markdown file so a fresh session can continue the work. Use at a task boundary once context passes about 150k tokens, when the context guard asks, before switching model, or when the user says handoff.
---

Write a handoff so a fresh session can continue without this conversation.

## When

A handoff is not free: the new session re-reads code and repeats some work. In one measured run, handing off midway through a medium feature (60-85k tokens of context) cost 34% more than finishing in one session. So:

- Hand off at a task boundary (PR, subtask, passing test), never mid-step.
- Do it once context passes about 150k tokens and real work remains. Every turn rereads the whole context, so a 300k session pays twice per turn what a 150k one does.
- Do it instead of paying a cache rebuild: coming back after the prompt cache expired (1 hour for a Claude Code main session, 5 minutes for subagents), a large context costs more to rewrite than a fresh session costs to start.
- Before switching model, since a switch rebuilds the cache anyway.
- Below about 100k tokens, finish in place.

## Where

`~/.token-diet/handoffs/<repo-or-topic>-<YYYYMMDD-HHMM>.md` unless the user gave a path. Never inside the checkout. Write it with the Write tool: with `TOKEN_DIET_AUTO_RESUME=1`, that write opens a new terminal that continues from the file.

## What

Only what the next session can't cheaply rediscover:

- **Goal**: what the user wants, plus constraints and preferences they stated.
- **State**: done, in progress, left. Repo, branch, uncommitted work, PR or issue numbers, key files (absolute paths).
- **Decisions**: what was chosen, why, what was ruled out.
- **Open questions**: unresolved items and blockers.
- **Next step**: the first concrete action.

Mark what was verified vs. assumed. Point to docs, diffs, commits and issues instead of copying them. Keep it under 60 lines.

## Then

Stop background commands and servers you started, and let running subagents finish (they die with this session). If the context guard asked for this handoff, do it without asking the user first. Then reply with only the resume line, in one code block (if a hook says a new terminal already took over, say that instead):

```
claude "Read <absolute path> and continue from Next step."
```

A fresh session has no cache to lose, so this is the cheap moment to change model: suggest `--model sonnet` when the next step is well-specified edits or a browser errand.

## After handing off

The old session ends; it does not supervise. A large idle session is the most expensive overseer there is: each check-in after its cache expires rebuilds its whole context.
