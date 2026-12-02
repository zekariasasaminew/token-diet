import { closeSync, fstatSync, mkdirSync, openSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const home = process.env.TOKEN_DIET_HOME || join(homedir(), '.token-diet');
export const stateDir = join(home, 'state');
export const handoffDir = join(home, 'handoffs');

export function num(name, fallback) {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}

export const enabled = (name) => process.env[name] !== '0';

export async function readInput() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const input = JSON.parse(raw);
    if (!/^[A-Za-z0-9_-]+$/.test(input.session_id || '')) return null;
    mkdirSync(stateDir, { recursive: true });
    return input;
  } catch {
    return null;
  }
}

/** Last `bytes` of a JSONL transcript, parsed, oldest first. Partial first line is dropped. */
export function tailRecords(path, bytes = 512 * 1024) {
  let fd;
  try {
    fd = openSync(path, 'r');
    const size = fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    readSync(fd, buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split('\n');
    if (start > 0) lines.shift();
    const out = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try { out.push(JSON.parse(line)); } catch { /* torn write */ }
    }
    return out;
  } catch {
    return [];
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Context size of the main conversation's latest model call: uncached + cache read + cache write. */
export function contextTokens(records) {
  for (let i = records.length - 1; i >= 0; i--) {
    const r = records[i];
    if (r.type !== 'assistant' || r.isSidechain) continue;
    const u = r.message?.usage;
    if (!u || r.message?.model === '<synthetic>') continue;
    return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  }
  return 0;
}

export function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
}
