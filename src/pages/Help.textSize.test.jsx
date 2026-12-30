import { describe, it, expect, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import Help from './Help';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container; let root;
afterEach(() => { act(() => root.unmount()); container.remove(); });

// Browser text size at 200 percent: 1rem is 32 px. A 390 px phone.
const REM = 32;
const PHONE = 390;

/** The height in px a max-h-* class caps an element at, or null when it sets no cap. */
const capOf = (el) => {
  const token = el.className.split(/\s+/).find((c) => /^max-h-/.test(c));
  if (!token) return null;
  const arbitrary = token.match(/^max-h-\[(\d+(?:\.\d+)?)(px|rem)\]$/);
  if (arbitrary) return Number(arbitrary[1]) * (arbitrary[2] === 'rem' ? REM : 1);
  const scale = token.match(/^max-h-(\d+(?:\.\d+)?)$/);
  if (scale) return Number(scale[1]) * 0.25 * REM;
  return token === 'max-h-none' ? null : 0;
};

describe('the longest answer on Help at twice the text size', () => {
  it('fits its open panel, which caps nothing that cannot be scrolled to', () => {
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
    act(() => root.render(<MemoryRouter><Help /></MemoryRouter>));
    const triggers = [...container.querySelectorAll('button[aria-controls]')];
    const panels = triggers.map((t) => document.getElementById(t.getAttribute('aria-controls')));
    const longest = panels.reduce((a, b) => (b.textContent.length > a.textContent.length ? b : a));
    act(() => triggers[panels.indexOf(longest)].click());

    // Width: page gutter clamp(1rem, 2.4vw, 2rem), card p-6, accordion -mx-3, answer px-3.
    const gutter = Math.min(Math.max(REM, 0.024 * PHONE), 2 * REM);
    const width = PHONE - 2 * gutter - 2 * 1.5 * REM + 2 * 0.75 * REM - 2 * 0.75 * REM;
    // text-sm leading-relaxed; a generous 0.45em per character for Manrope.
    const font = 0.875 * REM;
    const perLine = Math.floor(width / (0.45 * font));
    const lines = Math.ceil(longest.textContent.length / perLine);
    const needed = lines * font * 1.625 + 0.25 * REM + 1 * REM;
    expect(needed).toBeGreaterThan(500);

    const capped = [longest, ...longest.querySelectorAll('*')]
      .map((el) => ({ el, cap: capOf(el) }))
      .filter(({ el, cap }) => cap !== null && cap < needed && !/\boverflow-(y-)?auto\b/.test(el.className));
    expect(capped.map(({ el, cap }) => `${el.tagName} ${cap}px`)).toEqual([]);
  });
});
