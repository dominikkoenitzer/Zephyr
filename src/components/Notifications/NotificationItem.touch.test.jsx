import { describe, it, expect, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import NotificationItem from './NotificationItem';
import { seenAndTappable } from '../../touch-screen.testkit';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const DESKTOP = { width: 1280, hover: true };
const TOUCH_LAPTOP = { width: 1280, hover: true, touch: true };

let container; let root;
afterEach(() => { act(() => root.unmount()); container.remove(); });
const renderDelete = () => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  const n = { id: 'n1', type: 'task', title: 'Pay rent', message: 'Due today', read: false, createdAt: new Date().toISOString() };
  act(() => root.render(<NotificationItem notification={n} onRead={vi.fn()} onDelete={vi.fn()} onClick={vi.fn()} />));
  return container.querySelector('button[aria-label="Delete notification: Pay rent"]');
};

describe('the Delete button of a notification', () => {
  it('is shown on a touch tablet, where a tap presses it', () => {
    expect(seenAndTappable(renderDelete())).toEqual({ seen: true, tappable: true });
  });

  it('still waits for hover on a mouse screen', () => {
    expect(seenAndTappable(renderDelete(), DESKTOP).seen).toBe(false);
  });

  it('is in sight on a laptop with a touch screen, where a finger could tap it', () => {
    // The browser sets hover before it looks where a tap lands, so a button hidden until hover would still be pressed.
    expect(seenAndTappable(renderDelete(), TOUCH_LAPTOP)).toEqual({ seen: true, tappable: true });
  });
});
