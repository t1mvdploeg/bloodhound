#!/usr/bin/env node
// Prints the messages the user typed in past Claude Code sessions: DATE<TAB>PROJECT<TAB>TEXT
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const weeks = Number(opt('--weeks', 8));
const root = opt('--root', join(homedir(), '.claude', 'projects'));
const since = Date.now() - weeks * 7 * 864e5;
const SKIP = ['<command-', '<system-reminder>', '<local-command', 'Caveat:', '[Request interrupted'];

function typedText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content) || content.some((b) => b.type === 'tool_result')) return null;
  return content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}

const out = [];
let dirs = [];
try { dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { /* no root: print nothing */ }
for (const d of dirs) {
  let files = [];
  try { files = readdirSync(join(root, d.name)).filter((f) => f.endsWith('.jsonl')); } catch { continue; }
  for (const f of files) {
    let raw;
    try { raw = readFileSync(join(root, d.name, f), 'utf8'); } catch { continue; }
    for (const line of raw.split('\n')) {
      let o;
      try { o = JSON.parse(line); } catch { continue; }
      if (o?.type !== 'user' || o.isSidechain || o.isMeta) continue;
      const t = Date.parse(o.timestamp);
      if (!(t >= since)) continue;
      const text = typedText(o.message?.content)?.trim();
      if (!text || SKIP.some((p) => text.startsWith(p))) continue;
      out.push([t, `${new Date(t).toISOString().slice(0, 10)}\t${o.cwd || d.name}\t${text.slice(0, 2000).replace(/\r?\n/g, '\\n')}`]);
    }
  }
}
out.sort((a, b) => a[0] - b[0]);
for (const [, l] of out) console.log(l);
