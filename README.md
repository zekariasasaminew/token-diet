# token-diet

A Claude Code plugin that cuts token use on long sessions. Every turn rereads the whole conversation, so the cheapest token is the one that never stays in context. token-diet keeps sessions short, keeps the prompt cache warm while you step away, catches prompts that would rebuild a cold cache, and pushes bulk reading to cheaper subagents.

## Install

```
/plugin marketplace add zekariasasaminew/token-diet
/plugin install token-diet@token-diet
```

Restart Claude Code. Needs `node` on your PATH (the hooks are plain Node scripts, no dependencies).

## My numbers

Measured from my own local transcripts, 33 days before installing versus the 29 days after, on a Claude subscription with mostly Opus 5.5. Reproduce the token numbers with `node bin/compare.mjs <install date>`; for dollars, pass a price file to `bin/analyze-transcripts.mjs --pricing` (see `--help`).

| | Before | After | Change |
|---|---:|---:|---:|
| Cost per model call at API list prices | $0.0861 | $0.0467 | **-46%** |
| Average context per model call | 285,524 | 100,921 | **-65%** |
| 90th percentile session peak | 544,693 | 175,450 | **-68%** |
| Main sessions that went over 200k tokens | 36% | 3% | **-33 pts** |
| Model calls in the period | 9,896 | 26,759 | 2.7x more work |
| Calls run by subagents | 860 | 5,879 | 6.8x |
| Share of calls on Opus | 77% | 69% | -8 pts |

**About $1,050 saved in 29 days.** The 26,680 calls after the switch came to $1,246 at API list prices. At my old cost per call they would have been $2,297. I am on a subscription, so for me this shows up as hitting plan limits later rather than a smaller bill.

I did 2.7x as many model calls after the switch while total input tokens stayed about flat, because each call carried about a third of the context.

Other measurements behind the defaults:

| What | Number |
|---|---|
| Keeping a 150k-token Opus cache warm for one hour | about $0.03 per ping, versus about $1.20 to rewrite it cold (1/40th) |
| Idle returns that rebuilt a cold cache in my first 3.4 days | 15 returns, 1.7M tokens, about $13.50 equivalent; three pings would have covered 10 of them |
| Fresh worker session versus one resumed session doing the same 3 tasks (Copilot CLI test) | 21.5% fewer input tokens, 15% less cost |
| Settings below, trimmed from a 35.6k-token opening context | 11.1k tokens saved on every session start |
| Handing off midway through a 60-85k feature | 34% more expensive than finishing, which is why the handoff threshold is 150k, not lower |

## What it does

| Piece | When it runs | What it does |
|---|---|---|
| Context guard (hook) | After each tool call and prompt | At 150k context tokens, asks Claude to hand off at the next natural break. Past 200k it repeats every 50k. Subagents are ignored. |
| Keep-warm (hook) | When a turn ends | If the session is over 60k tokens, sleeps 50 minutes, then wakes Claude for a one-word reply. That cache read resets the 1-hour cache timer. Up to 3 pings, then it lets the session go cold. |
| Cold handoff (hook) | When you send a prompt | If the session is over 60k tokens and idle past an hour, blocks the prompt before any model call and saves it in a handoff file with recent prompts, the last reply and `git status`. You start a fresh session on that file. Resend the prompt to go through anyway. |
| `handoff` skill | On request or when the guard asks | Writes a short Goal / State / Decisions / Next step file and gives you a one-line `claude "Read ... and continue"` command. |
| `delegate` skill | Before broad or bulk work | Routing rules for when a subagent saves money and when it costs more, plus a brief template. |
| `scout` agent | Called by Claude | Read-only search on Haiku that returns a 15-line answer instead of the files. |
| `builder` agent | Called by Claude | Bounded, well-specified changes on Sonnet with a 10-line report. |

Handoffs and state live in `~/.token-diet/`. Nothing leaves your machine.

## Settings worth adding

These are not installed by the plugin, because they change your own setup. Add what fits to `~/.claude/settings.json`:

```json
{
  "env": {
    "CLAUDE_CODE_SUBAGENT_MODEL": "sonnet",
    "CLAUDE_CODE_PROMPT_CACHE_TTL": "1h"
  }
}
```

- `CLAUDE_CODE_SUBAGENT_MODEL=sonnet` keeps a subagent spawned without a model off Opus.
- `skillOverrides` with `"name-only"` for skills you rarely use keeps them callable but drops their descriptions from every session start (5.4k tokens for me).
- `permissions.deny` on built-in tools you never call removes their definitions (2.1k for me).
- On Windows, `env.CLAUDE_CODE_USE_POWERSHELL_TOOL: "0"` if you use Bash anyway (3.6k for me).

Habits that matter as much as the plugin:

- Pick model and effort at the start of a session. Switching models or toggling fast mode mid-session rebuilds the whole cache.
- Don't resume a big session after a long break; hand off instead.
- Don't watch a long job from a big idle session. Every check-in after the cache expires pays to rebuild it.

## Tuning

| Variable | Default | Effect |
|---|---|---|
| `TOKEN_DIET_HANDOFF_TOKENS` | 150000 | Soft handoff threshold |
| `TOKEN_DIET_HANDOFF_HARD_TOKENS` | soft + 50000 | Repeated reminders from here |
| `TOKEN_DIET_KEEPWARM_SECONDS` | 3000 | Sleep before each ping (keep it under the 1h cache TTL) |
| `TOKEN_DIET_KEEPWARM_MAX` | 3 | Pings in a row before letting the cache expire |
| `TOKEN_DIET_KEEPWARM_MIN_TOKENS` | 60000 | Skip keep-warm for smaller sessions |
| `TOKEN_DIET_COLD_HANDOFF_TTL` | 3600 | Idle seconds that count as a cold cache |
| `TOKEN_DIET_COLD_HANDOFF_MIN_TOKENS` | 60000 | Skip cold handoff for smaller sessions |
| `TOKEN_DIET_HANDOFF`, `TOKEN_DIET_KEEPWARM`, `TOKEN_DIET_COLD_HANDOFF` | on | Set to `0` to turn one off |
| `TOKEN_DIET_AUTO_RESUME` | off | Set to `1` to open a new terminal that continues from each handoff (macOS Terminal, Windows cmd, Linux `x-terminal-emulator`). Spends tokens unattended |
| `TOKEN_DIET_HOME` | `~/.token-diet` | Where state and handoffs go |

## Limits

- Keep-warm only pays off if you come back to that session. A session you abandon pays for its pings (about $0.06 at 100k tokens).
- The 1-hour cache applies to the main session on a Claude subscription within its included usage. Subagents and usage beyond the plan get 5 minutes, where keep-warm does nothing useful.
- Claude Code's own auto-compact still runs. token-diet asks for a handoff well before it, because a handoff written by the model at a clean break keeps decisions that a summary tends to drop.
- My numbers come from one person's usage. The period after also includes my own habit changes, so treat them as what this setup did for me, not a controlled benchmark.

## Credits

Most of the ideas here came from [Hunter Sadler (@aurokin)](https://github.com/aurokin), whose tips and setups (one policy rendered per harness, per-project skill families, the subagent roster and handoff skill in his pi setup) shaped how I built this. Thank you.

## License

MIT
