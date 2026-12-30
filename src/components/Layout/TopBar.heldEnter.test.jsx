import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TopBar from './TopBar';
import { notificationService } from '../../services/notificationService';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(notificationService, 'playNotificationSound').mockImplementation(() => {});
  notificationService.createNotification('task', 'Task overdue', 'Made-up task was due 1 day ago', { type: 'navigate', path: '/tasks' }, {}, 'task:x:overdue:x');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <TopBar onSearchClick={() => {}} />
      </MemoryRouter>
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

// A held Enter: the first keydown and its repeats go to whatever has focus, each followed by the click a browser makes unless the keydown was cancelled.
const holdEnter = (el, repeats) => {
  act(() => el.focus());
  for (let i = 0; i <= repeats; i += 1) {
    const target = document.activeElement;
    const event = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', repeat: i > 0, bubbles: true, cancelable: true });
    act(() => { target.dispatchEvent(event); });
    if (!event.defaultPrevented) act(() => target.click());
  }
};

const bell = () => container.querySelector('button[aria-controls]');

describe('the bell under a held Enter', () => {
  it.each([3, 4])('opens a notification once and leaves the panel closed, with focus on the bell (%i repeats)', (repeats) => {
    act(() => bell().click());
    const title = [...container.querySelectorAll('[data-notification-panel] button')].find((b) => b.textContent.includes('Task overdue'));
    holdEnter(title, repeats);
    expect(bell().getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[data-notification-panel]')).toBeNull();
    expect(document.activeElement).toBe(bell());
  });
});
