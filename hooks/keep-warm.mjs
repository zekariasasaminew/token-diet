// Stop hook with asyncRewake. Holds an idle session's 1h prompt cache: after each turn it sleeps just
// under the TTL, then exits 2, which wakes Claude for a one-word reply that rereads (and so refreshes)
// the cache. A newer turn cancels the older sleeper. Stops after TOKEN_DIET_KEEPWARM_MAX pings in a
// row and skips small sessions, whose rebuild is cheap.
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { contextTokens, enabled, num, readInput, stateDir, tailRecords } from './lib.mjs';

if (!enabled('TOKEN_DIET_KEEPWARM')) process.exit(0);
const input = await readInput();
if (!input || input.agent_id || !input.transcript_path) process.exit(0);

const interval = num('TOKEN_DIET_KEEPWARM_SECONDS', 3000);
const max = num('TOKEN_DIET_KEEPWARM_MAX', 3);
const min = num('TOKEN_DIET_KEEPWARM_MIN_TOKENS', 60000);
if (contextTokens(tailRecords(input.transcript_path)) < min) process.exit(0);

const fired = join(stateDir, `${input.session_id}.kw-fired`);
let pings = 0;
try { pings = Number(readFileSync(fired, 'utf8')) || 0; rmSync(fired); } catch { /* real turn */ }
if (pings >= max) process.exit(0);

const arm = join(stateDir, `${input.session_id}.kw-arm`);
const stamp = `${Date.now()}.${process.pid}`;
writeFileSync(arm, stamp);
await new Promise((r) => setTimeout(r, interval * 1000));

let current = '';
try { current = readFileSync(arm, 'utf8'); } catch { /* removed */ }
if (current !== stamp) process.exit(0);
// A turn still running has no Stop yet; it shows only as recent transcript writes.
try {
  if (statSync(input.transcript_path).mtimeMs > Number(stamp.split('.')[0]) + 60000) process.exit(0);
} catch { process.exit(0); }

writeFileSync(fired, String(pings + 1));
process.stderr.write('[token-diet keep-warm] Idle cache heartbeat, nothing to do. Reply with only: ok');
process.exit(2);
