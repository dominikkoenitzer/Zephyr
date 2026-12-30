import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const sourceFiles = (dir) =>
  readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.jsx?$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name) ? [path] : [];
  });

// Keys the app writes: a `*_KEY = '...'` constant or a literal passed to setItem.
const writtenKeys = () => {
  const keys = new Set();
  for (const file of sourceFiles('src')) {
    const text = read(file);
    for (const m of text.matchAll(/_KEY\s*=\s*'([^']+)'/g)) keys.add(m[1]);
    for (const m of text.matchAll(/localStorage\.setItem\(\s*'([^']+)'/g)) keys.add(m[1]);
  }
  return [...keys].filter((key) => !key.startsWith('zephyr')).sort();
};

describe('the documents match the code', () => {
  it('README names every storage key without the zephyr_ prefix', () => {
    const clause = read('README.md').match(/keys prefixed `zephyr_`, apart from ([^)]*)\)/);
    expect(clause).not.toBeNull();
    const named = [...clause[1].matchAll(/`([^`]+)`/g)].map((m) => m[1]).sort();
    expect(named).toEqual(writtenKeys());
  });

  it('README sends a phone to the search button in the top bar, which has no Ctrl or Cmd key', () => {
    const row = read('README.md').split('\n').find((line) => line.startsWith('| **Command palette** |'));
    expect(row).toBeTruthy();
    expect(row).not.toMatch(/a phone included/);
    expect(row).toMatch(/search button in the top bar/);
    expect(read('src/components/Layout/TopBar.jsx')).toMatch(/aria-label="Search your tasks, or run a command"/);
  });

  it('CONTRIBUTING points to issue forms only when the repo has them', () => {
    const mentionsForms = /issue forms/i.test(read('CONTRIBUTING.md'));
    expect(mentionsForms).toBe(existsSync(join(root, '.github/ISSUE_TEMPLATE')));
  });
});
