import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Under 260 px, a phone at 200 percent page zoom, the nav words ran together; jsdom has no layout, so the rules are read from the source.
const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'MobileNav.jsx'), 'utf8');
const classesOf = (mark) => (source.match(new RegExp(`className="([^"]*${mark}[^"]*)"`))?.[1] ?? '').split(/\s+/);
/** The link's classes live in a cn() string, not in a className attribute. */
const linkClasses = () => (source.match(/'([^']*text-\[11px\][^']*)'/)?.[1] ?? '').split(/\s+/);

describe('the floating nav at a very narrow viewport', () => {
  it('gives up the room beside the pill and keeps the words off the screen edge', () => {
    expect(classesOf('inset-x-3')).toContain('max-[260px]:inset-x-2');
  });

  it('puts a gap between the items and keeps less padding', () => {
    const pill = classesOf('rounded-full bg-card');
    expect(pill).toContain('max-[260px]:gap-0.5');
    expect(pill).toContain('max-[260px]:p-0.5');
  });

  it('sets a smaller type and room beside each word, so it fits inside its pill', () => {
    const link = linkClasses();
    expect(link).toContain('max-[260px]:text-[8px]');
    expect(link).toContain('max-[260px]:px-1');
  });

  it('changes nothing at the normal size', () => {
    const pill = classesOf('rounded-full bg-card');
    const link = linkClasses();
    expect(pill).toContain('p-1.5');
    expect(classesOf('inset-x-3')).toContain('inset-x-3');
    expect(link).toContain('text-[11px]');
    expect(pill.filter((c) => c === 'gap-0.5')).toEqual([]);
    expect(link.filter((c) => c === 'px-1')).toEqual([]);
  });
});
