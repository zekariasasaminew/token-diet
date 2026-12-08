// PostToolUse on Write. With TOKEN_DIET_AUTO_RESUME=1, once the handoff skill writes a file into the
// handoffs folder, opens a new terminal that continues from it and tells this session to stop.
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { autoResume, emit, handoffDir, readInput, stateDir } from './lib.mjs';

if (process.env.TOKEN_DIET_AUTO_RESUME !== '1') process.exit(0);
const input = await readInput();
if (!input || input.agent_id || input.tool_name !== 'Write') process.exit(0);
const file = input.tool_input?.file_path;
if (!file || !file.endsWith('.md')) process.exit(0);

const norm = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
if (!norm(file).startsWith(norm(handoffDir))) process.exit(0);

const marker = join(stateDir, `${input.session_id}.resumed`);
if (existsSync(marker)) process.exit(0);

const handoff = resolve(file).replace(/\\/g, '/');
if (!autoResume(input.cwd || process.cwd(), handoff)) process.exit(0);
writeFileSync(marker, handoff);
emit({
  hookSpecificOutput: {
    hookEventName: 'PostToolUse',
    additionalContext: `token-diet opened a new terminal that continues from ${handoff}. Finish the handoff skill's cleanup, reply with one line saying the work moved to the new terminal, and do no further work in this session.`,
  },
});
