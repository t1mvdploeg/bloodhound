import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { ALWAYS, leaks, termPatterns } from '../scripts/leak-check.mjs';

test('leak check finds terms and home paths, skips comments and binaries', () => {
  const text = 'fine\nsee Secret-Client here\nopen /Use' + 'rs/jo/x\nC:\\Use' + 'rs\\jo\n';
  assert.deepEqual(leaks('x', text, termPatterns('# comment\n\nsecret-client\n')), ['x:2']);
  assert.deepEqual(leaks('x', text, ALWAYS), ['x:3', 'x:4']);
  assert.deepEqual(leaks('x', 'C:\\Use' + 'rs\\jo\0', ALWAYS), []);
});

// Model names live in the kennel (aliases by default), so no skill or rule text can go stale.
test('no model version is hard-coded in skills/ or hooks/', () => {
  const root = new URL('..', import.meta.url);
  const hits = ['skills', 'hooks'].flatMap((d) => readdirSync(new URL(`${d}/`, root), { recursive: true })
    .filter((f) => /\.(md|tsx?)$/.test(f))
    .filter((f) => /(Sonnet|Opus|Haiku) [0-9]/.test(readFileSync(new URL(`${d}/${f.replaceAll('\\', '/')}`, root), 'utf8')))
    .map((f) => `${d}/${f}`));
  assert.deepEqual(hits, []);
});

// A long skill may be cut off when it is put back after a context compaction: what is needed once goes to references/.
test('no SKILL.md is over 20,000 characters', () => {
  const root = new URL('../skills/', import.meta.url);
  const long = readdirSync(root).filter((d) => readFileSync(new URL(`${d}/SKILL.md`, root), 'utf8').replaceAll('\r\n', '\n').length > 20000);
  assert.deepEqual(long, []);
});
