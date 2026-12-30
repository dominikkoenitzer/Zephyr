import { afterEach, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import Help from './Help';
import { computedOnTouch } from '../touch-screen.testkit';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PHONE = { width: 390, hover: false };

let container; let root;
afterEach(() => { act(() => root.unmount()); container.remove(); });

it('points to a key list below only where that list is shown', () => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  act(() => root.render(<MemoryRouter><Help /></MemoryRouter>));
  const card = [...container.querySelectorAll('h3, h2, div')].find((el) => el.textContent.trim() === 'Keyboard shortcuts')?.closest('[class*="md:block"]');
  expect(computedOnTouch(card, ['display'], PHONE).display).toBe('none');
  const question = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Can I drive Zephyr from the keyboard?'));
  act(() => question.click());
  const answer = [...container.querySelectorAll('p')].find((p) => p.textContent.startsWith('Almost entirely.'));
  expect(answer.textContent).not.toMatch(/\bbelow\b/);
});
