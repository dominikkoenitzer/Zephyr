import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TopBar from './TopBar';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The notification panel stays open when the focus tabs on past it. An
 * Escape that drops an input method's composition in a field further down
 * must not close it and pull the focus to the bell.
 */
const COMPOSING = [
  ['isComposing', { isComposing: true }],
  ['keyCode 229', { keyCode: 229 }],
];

let container;
let root;

const press = (el, key, init = {}) =>
  act(() => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })));

const bell = () => container.querySelector('button[aria-controls]');
const field = () => container.querySelector('input');

beforeEach(() => {
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter>
        <TopBar onSearchClick={() => {}} />
        <input aria-label="Add a task" />
      </MemoryRouter>
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('TopBar notification panel', () => {
  it.each(COMPOSING)('stays open on an Escape marked by %s', (_, init) => {
    act(() => bell().click());
    field().focus();

    press(field(), 'Escape', init);
    expect(bell().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(field());

    press(field(), 'Escape');
    expect(bell().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(bell());
  });

  it('puts focus back on the bell when a notification closes the panel', () => {
    localStorage.setItem('zephyr_notifications', JSON.stringify([{
      id: 'n1', type: 'task', title: 'Task due today', message: 'Send the invoice is due today',
      action: { type: 'navigate', path: '/tasks' }, metadata: {}, dedupeKey: 'task:1:due-today:x',
      read: false, createdAt: new Date().toISOString(),
    }]));
    act(() => bell().click());
    const title = [...container.querySelectorAll('[data-notification-panel] button')]
      .find((b) => b.textContent.includes('Task due today'));
    act(() => title.focus());
    act(() => title.click());
    expect(bell().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(bell());
  });
});

// Under 260 px the header row folds, so its last button stays on a page that clips sideways overflow.
describe('TopBar header row at a very narrow viewport', () => {
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'TopBar.jsx'), 'utf8');
  const row = (source.match(/className="(page-width[^"]*)"/)?.[1] ?? '').split(/\s+/);

  it('wraps and grows with its rows', () => {
    expect(row).toContain('max-[260px]:flex-wrap');
    expect(row).toContain('max-[260px]:h-auto');
    expect(row).toContain('max-[260px]:min-h-(--header-height)');
  });

  it('keeps the one fixed height at the normal size', () => {
    expect(row).toContain('h-(--header-height)');
    expect(row).not.toContain('flex-wrap');
  });
});
