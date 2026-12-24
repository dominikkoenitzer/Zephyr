import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

// Help delays each card's fade-in; without a fill mode the card shows, vanishes and fades back.
describe('a delayed fade-in', () => {
  it('keeps the card hidden until its fade begins', () => {
    expect(read('src/pages/Help.jsx')).toMatch(/animate-fade-in-up[^>]*animationDelay/);
    const rule = read('tailwind.config.js').match(/"fade-in-up":\s*"([^"]+)"/);
    expect(rule[1]).toMatch(/\b(both|backwards)\b/);
  });
});
