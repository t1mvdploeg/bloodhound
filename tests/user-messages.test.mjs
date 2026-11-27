import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const script = new URL('../scripts/user-messages.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const u = (content, days = 1, extra = {}) =>
  JSON.stringify({ type: 'user', timestamp: ago(days), cwd: '/proj/a', message: { role: 'user', content }, ...extra });

test('prints only typed messages within the window', () => {
  const root = mkdtempSync(join(tmpdir(), 'um-'));
  mkdirSync(join(root, 'p1'));
  mkdirSync(join(root, 'p2'));
  writeFileSync(join(root, 'p1', 'a.jsonl'), [
    u('first typed\nsecond line'),
    u([{ type: 'tool_result', content: 'x' }]),
    u('<system-reminder>noise</system-reminder>'),
    u('too old', 70),
    '{broken json',
  ].join('\n'));
  writeFileSync(join(root, 'p2', 'b.jsonl'), u([{ type: 'text', text: 'block typed' }], 2));
  const lines = execFileSync('node', [script, '--weeks', '8', '--root', root], { encoding: 'utf8' }).trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^\d{4}-\d{2}-\d{2}\t\/proj\/a\tblock typed$/);
  assert.match(lines[1], /\tfirst typed\\nsecond line$/);
});
