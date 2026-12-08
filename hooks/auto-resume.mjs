// PostToolUse on Write and Bash. With TOKEN_DIET_AUTO_RESUME=1, once the handoff skill writes a file
// into the handoffs folder, opens a new terminal that continues from it and tells this session to stop.
import { existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { autoResume, emit, handoffDir, readInput, stateDir } from './lib.mjs';

if (process.env.TOKEN_DIET_AUTO_RESUME !== '1') process.exit(0);
const input = await readInput();
if (!input || input.agent_id) process.exit(0);

const norm = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
const isHandoff = (p) => p.endsWith('.md') && norm(p).startsWith(norm(handoffDir)) && existsSync(p);

let candidates = [];
if (input.tool_name === 'Write') {
  candidates = [input.tool_input?.file_path || ''];
} else if (input.tool_name === 'Bash') {
  // Only shell writes (`cat > ~/.token-diet/handoffs/x.md <<'EOF'`, `>>`, `tee`), so a session that
  // reads a handoff with `cat` does not launch another one.
  const home = homedir();
  const writes = /(?:>>?|\btee\s+(?:-a\s+)?)\s*['"]?([^\s'"<>|;&()]+\.md)\b/g;
  candidates = [...String(input.tool_input?.command || '').matchAll(writes)].map((m) => m[1])
    .map((p) => p.replace(/^~(?=\/)/, home).replace(/^\$\{?HOME\}?(?=\/)/, home))
    .map((p) => resolve(input.cwd || process.cwd(), p));
}
const file = candidates.find(isHandoff);
if (!file) process.exit(0);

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
