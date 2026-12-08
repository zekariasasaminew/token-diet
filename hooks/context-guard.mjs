// UserPromptSubmit + PostToolUse. Past the soft threshold, asks the main session once to hand off
// at the next natural break. Past the hard threshold, asks again every 50k tokens.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { contextTokens, emit, enabled, num, readInput, stateDir, tailRecords } from './lib.mjs';

if (!enabled('TOKEN_DIET_HANDOFF')) process.exit(0);
const input = await readInput();
if (!input || input.agent_id || !input.transcript_path) process.exit(0);

const soft = num('TOKEN_DIET_HANDOFF_TOKENS', 150000);
const hard = Math.max(soft, num('TOKEN_DIET_HANDOFF_HARD_TOKENS', soft + 50000));
const tokens = contextTokens(tailRecords(input.transcript_path));
if (tokens < soft) process.exit(0);

const warnedFile = join(stateDir, `${input.session_id}.warned`);
let last = 0;
try { last = Number(readFileSync(warnedFile, 'utf8')) || 0; } catch { /* first warning */ }

let msg;
if (tokens >= hard) {
  if (last >= hard && tokens < last + 50000) process.exit(0);
  msg = `Context is at ${tokens} tokens, past the ${hard} hard mark. Every turn rereads all of it. Finish the current edit, then run the token-diet:handoff skill now, without asking the user first, and stop working in this session.`;
} else {
  if (last) process.exit(0);
  msg = `Context is at ${tokens} tokens. Hand off at the next natural break (commit, passing test, finished subtask), not mid-step. If the whole request will be done by then, finish instead. At the break: leave no half-edited file or server you started running, run the token-diet:handoff skill yourself without asking the user first (installing token-diet is their yes), and do no further work in this session.`;
}
writeFileSync(warnedFile, String(tokens));
emit({ hookSpecificOutput: { hookEventName: input.hook_event_name || 'PostToolUse', additionalContext: msg } });
