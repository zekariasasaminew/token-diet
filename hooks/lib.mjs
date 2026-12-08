import { spawn } from 'node:child_process';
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

const sh = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/**
 * Opens a new terminal in `cwd` running `claude "Read <handoff> and continue from Next step."`.
 * Only when TOKEN_DIET_AUTO_RESUME=1. Returns true if a terminal was launched.
 */
export function autoResume(cwd, handoff) {
  if (process.env.TOKEN_DIET_AUTO_RESUME !== '1') return false;
  const ask = `Read ${handoff} and continue from Next step.`;
  const opts = { detached: true, stdio: 'ignore' };
  try {
    let child;
    if (process.platform === 'darwin') {
      const cmd = `cd ${sh(cwd)} && claude ${sh(ask)}`;
      const script = `tell application "Terminal"\nactivate\ndo script "${cmd.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"\nend tell`;
      child = spawn('osascript', ['-e', script], opts);
    } else if (process.platform === 'win32') {
      child = spawn('cmd.exe', ['/d', '/s', '/c', `start "token-diet" /D "${cwd}" cmd /k claude "${ask}"`],
        { ...opts, windowsVerbatimArguments: true });
    } else {
      child = spawn('x-terminal-emulator', ['-e', 'sh', '-c', `cd ${sh(cwd)} && claude ${sh(ask)}; exec "\${SHELL:-sh}"`], opts);
    }
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}
