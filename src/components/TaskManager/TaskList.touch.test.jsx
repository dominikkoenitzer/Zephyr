import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';
import { seenAndTappable } from '../../touch-screen.testkit';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const DESKTOP = { width: 1280, hover: true };
const TOUCH_LAPTOP = { width: 1280, hover: true, touch: true };
const PHONE = { width: 390, hover: false };

let container;
let root;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  localStorageService.saveTasks([
    { id: 't1', title: 'Water the plants', completed: false, tags: [], createdAt: '2026-10-27T08:00:00.000Z' },
    { id: 't2', title: 'Return the library books', completed: true, completedAt: '2026-10-28T08:00:00.000Z', tags: [], createdAt: '2026-10-27T08:05:00.000Z' },
  ]);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/tasks']}>
        <TaskList />
      </MemoryRouter>
    );
  });
  const show = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Show');
  act(() => show.click());
});

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
});

const completedDelete = () => container.querySelector('button[aria-label="Delete \\"Return the library books\\""]');

describe('TaskList on a touch tablet', () => {
  it('shows the Delete button of a completed task that a tap would press', () => {
    expect(seenAndTappable(completedDelete())).toEqual({ seen: true, tappable: true });
  });

  it('keeps that button hidden until hover on a mouse screen, and shown on a phone', () => {
    expect(seenAndTappable(completedDelete(), DESKTOP).seen).toBe(false);
    expect(seenAndTappable(completedDelete(), PHONE)).toEqual({ seen: true, tappable: true });
  });

  it('is in sight on a laptop with a touch screen, where a finger could tap it', () => {
    // The browser sets hover before it looks where a tap lands, so a button hidden until hover would still be pressed.
    expect(seenAndTappable(completedDelete(), TOUCH_LAPTOP)).toEqual({ seen: true, tappable: true });
  });

  it.each(['Start a focus session on', 'Edit', 'Delete'])('shows the %s button of an open task wherever a finger can tap it', (action) => {
    const button = [...container.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === `${action} "Water the plants"`);
    expect(seenAndTappable(button)).toEqual({ seen: true, tappable: true });
    expect(seenAndTappable(button, TOUCH_LAPTOP)).toEqual({ seen: true, tappable: true });
    expect(seenAndTappable(button, DESKTOP)).toEqual({ seen: false, tappable: false });
  });
});
