#!/usr/bin/env node
// Compares two date windows of your local Claude Code transcripts: context per model call,
// session peaks, and model mix. Reads ~/.claude/projects locally; sends nothing anywhere.
// Usage: node bin/compare.mjs <switch-date> [--before-days 30] [--root PATH]
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const pivot = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
if (!pivot) {
  console.error('Usage: node bin/compare.mjs <YYYY-MM-DD you installed token-diet> [--before-days 30] [--root PATH]');
  process.exit(1);
}
const root = opt('--root', join(homedir(), '.claude', 'projects'));
const day = 86400000;
const p = Date.parse(`${pivot}T00:00:00Z`);
const windows = {
  before: [new Date(p - Number(opt('--before-days', 30)) * day), new Date(p)],
  after: [new Date(p), new Date()],
};
const analyzer = join(dirname(fileURLToPath(import.meta.url)), 'analyze-transcripts.mjs');

const rows = {};
for (const [name, [since, until]] of Object.entries(windows)) {
  const r = JSON.parse(execFileSync(process.execPath, [analyzer, '--root', root, '--since', since.toISOString(), '--until', until.toISOString()], { encoding: 'utf8', maxBuffer: 1 << 28 }));
  const t = r.tokens;
  const input = t.input_tokens + t.cache_read_input_tokens + t.cache_creation_input_tokens;
  const sessions = Object.values(r.sessions);
  const peaks = sessions.filter((s) => !s.subagent && s.peakContextTokens > 0).map((s) => s.peakContextTokens).sort((a, b) => a - b);
  const calls = (m) => Object.entries(r.models).filter(([k]) => k.includes(m)).reduce((a, [, v]) => a + v.logicalAssistantMessages, 0);
  const real = r.logicalAssistantMessages - calls('<synthetic>');
  const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : 'n/a');
  rows[name] = {
    days: Math.round((until - since) / day),
    'model calls': real,
    'avg context per call': real ? Math.round(input / real) : 0,
    'main sessions': peaks.length,
    'p90 session peak': peaks[Math.floor(peaks.length * 0.9)] ?? 0,
    'sessions over 200k': pct(peaks.filter((x) => x > 200000).length, peaks.length),
    'subagent calls': sessions.filter((s) => s.subagent).reduce((a, s) => a + s.logicalAssistantMessages, 0),
    'opus share of calls': pct(calls('opus'), real),
  };
}
console.table(rows);
