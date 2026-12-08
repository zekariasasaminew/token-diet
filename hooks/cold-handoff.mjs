// UserPromptSubmit. When a large main session gets a prompt after its prompt cache expired, blocks
// the prompt before any model call and writes a handoff that carries the prompt verbatim, so a fresh
// session can pick it up instead of rewriting the whole prefix. Resending the prompt lets it through.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { autoResume, contextTokens, emit, enabled, handoffDir, num, readInput, stateDir, tailRecords } from './lib.mjs';

if (!enabled('TOKEN_DIET_COLD_HANDOFF')) process.exit(0);
const input = await readInput();
if (!input || input.agent_id || !input.transcript_path) process.exit(0);
const prompt = input.prompt || '';
if (!prompt || prompt.startsWith('/')) process.exit(0);

const ttl = num('TOKEN_DIET_COLD_HANDOFF_TTL', 3600);
const min = num('TOKEN_DIET_COLD_HANDOFF_MIN_TOKENS', 60000);

const override = join(stateDir, `${input.session_id}.cold-sent`);
if (existsSync(override)) { rmSync(override); process.exit(0); }

const records = tailRecords(input.transcript_path, 2 * 1024 * 1024);
const tokens = contextTokens(records);
if (tokens < min) process.exit(0);
const assistants = records.filter((r) => r.type === 'assistant' && !r.isSidechain && r.timestamp);
const lastAt = Date.parse(assistants.at(-1)?.timestamp);
if (!lastAt) process.exit(0);
const gap = (Date.now() - lastAt) / 1000;
if (gap <= ttl) process.exit(0);

const text = (content) =>
  typeof content === 'string' ? content : (content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
const prompts = records
  .filter((r) => r.type === 'user' && !r.isMeta && !r.isSidechain)
  .map((r) => text(r.message?.content))
  .filter((t) => t && !t.startsWith('<'))
  .slice(-15)
  .map((t) => `- ${t.slice(0, 1500).replace(/\n/g, '\n  ')}`);
const lastReply = assistants.map((r) => text(r.message?.content)).filter(Boolean).at(-1) || '';
let git = '';
try {
  git = execFileSync('git', ['-C', input.cwd || '.', 'status', '-sb'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    .split('\n').slice(0, 25).join('\n').trim();
} catch { /* not a repo */ }

const hours = (gap / 3600).toFixed(1);
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13);
mkdirSync(handoffDir, { recursive: true });
const handoff = join(handoffDir, `cold-${input.session_id.slice(0, 8)}-${stamp}.md`).replace(/\\/g, '/');
const parts = [
  `# Cold-cache handoff from session ${input.session_id}`,
  `## Goal\n\nContinue the work of the old session and answer the new request below. Its prompt cache expired after ${hours} hours idle at ${tokens} tokens, so it was moved here instead of rebuilding that cache.`,
  `## State\n\n- Working directory: \`${input.cwd}\`\n- Old transcript (JSONL): \`${input.transcript_path}\`. Read only what you need from it (last prompts, final messages, a handoff file it names), never the whole file.`,
];
if (git) parts.push(`### git status\n\n\`\`\`\n${git}\n\`\`\``);
if (prompts.length) parts.push(`### Recent user prompts in the old session\n\n${prompts.join('\n')}`);
if (lastReply) parts.push(`### Last assistant message in the old session (tail)\n\n${lastReply.slice(-4000)}`);
parts.push(`## Next step\n\nDo this new request from the user, verbatim:\n\n${prompt}`);
writeFileSync(handoff, parts.join('\n\n') + '\n');
writeFileSync(override, String(Date.now()));

const resumed = autoResume(input.cwd || process.cwd(), handoff);
emit({
  decision: 'block',
  reason: resumed
    ? `Cache was cold (${hours}h idle, ${tokens} tokens), so your prompt moved to a handoff and a new terminal is continuing from it:

  ${handoff}

Or resend the prompt here to continue in this session anyway.`
    : `Cache was cold (${hours}h idle, ${tokens} tokens): sending this prompt would rewrite the whole context at the cache-write rate. Your prompt is saved in a handoff. Start a fresh session in this folder with:

  claude "Read ${handoff} and continue from Next step."

Or resend the prompt here to continue in this session anyway.`,
});
