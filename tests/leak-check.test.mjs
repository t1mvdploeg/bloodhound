import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALWAYS, leaks, termPatterns } from '../scripts/leak-check.mjs';

test('leak check finds terms and home paths, skips comments and binaries', () => {
  const text = 'fine\nsee Secret-Client here\nopen /Use' + 'rs/jo/x\nC:\\Use' + 'rs\\jo\n';
  assert.deepEqual(leaks('x', text, termPatterns('# comment\n\nsecret-client\n')), ['x:2']);
  assert.deepEqual(leaks('x', text, ALWAYS), ['x:3', 'x:4']);
  assert.deepEqual(leaks('x', 'C:\\Use' + 'rs\\jo\0', ALWAYS), []);
});
