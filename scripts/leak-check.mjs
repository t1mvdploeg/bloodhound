#!/usr/bin/env node
// Fails when a git-tracked file holds a home-directory path, or a term from the file named by BLOODHOUND_PRIVATE_TERMS.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Always forbidden: a home directory of a real machine (Windows, macOS).
export const ALWAYS = [/C:[\\/]Users[\\/]/i, /\/Users\/[a-z]/];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// One term per line, case-insensitive; `#` lines and blank lines are skipped.
export const termPatterns = (text) =>
  text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => new RegExp(escape(l), 'i'));

// "file:line" of every line that matches; binary files are skipped.
export function leaks(name, text, patterns) {
  if (text.includes('\0')) return [];
  return text.split(/\r?\n/).flatMap((line, i) => (patterns.some((p) => p.test(line)) ? [`${name}:${i + 1}`] : []));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const termsFile = process.env.BLOODHOUND_PRIVATE_TERMS;
  const patterns = [...ALWAYS, ...(termsFile ? termPatterns(readFileSync(termsFile, 'utf8')) : [])];
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const hits = files.filter((f) => existsSync(f)).flatMap((f) => leaks(f, readFileSync(f, 'utf8'), patterns));
  for (const h of hits) console.log(h);
  console.log(`${hits.length} leaks${termsFile ? '' : ' (paths only; set BLOODHOUND_PRIVATE_TERMS for terms)'}`);
  process.exit(hits.length ? 1 : 0);
}
