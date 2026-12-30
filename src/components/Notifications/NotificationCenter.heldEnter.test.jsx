import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import NotificationCenter from './NotificationCenter';
import { notificationService } from '../../services/notificationService';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let path;
const onClose = vi.fn();

const keepPath = (next) => { path = next; };
const Where = ({ onPath }) => {
  const now = useLocation().pathname;
  useEffect(() => onPath(now), [now, onPath]);
  return null;
};

const openPanel = () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/tasks']}>
        <NotificationCenter onClose={onClose} />
        <Where onPath={keepPath} />
      </MemoryRouter>
    );
  });
};

beforeEach(() => {
  localStorage.clear();
  onClose.mockClear();
  vi.spyOn(notificationService, 'playNotificationSound').mockImplementation(() => {});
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

const add = (n) => notificationService.createNotification('task', `Task overdue ${n}`, `Made-up task ${n} was due 1 day ago`, null, {}, `task:${n}:overdue:x`);
const deletes = () => [...container.querySelectorAll('[data-notification-delete]')];

describe('NotificationCenter under a held Enter', () => {
  it('deletes one notification when Enter is held on its Delete, and focus still moves on', () => {
    add(1); add(2); add(3);
    openPanel();
    const first = deletes()[0];
    const kept = deletes().slice(1).map((b) => b.getAttribute('aria-label'));
    holdEnter(first, 5);
    expect(notificationService.getNotifications()).toHaveLength(2);
    expect(deletes().map((b) => b.getAttribute('aria-label'))).toEqual(kept);
    expect(document.activeElement).toBe(deletes()[0]);
  });

  it('stays in the panel when Enter is held on the last Delete', () => {
    add(1);
    openPanel();
    holdEnter(deletes()[0], 5);
    expect(notificationService.getNotifications()).toHaveLength(0);
    expect(document.activeElement.getAttribute('aria-label')).toBe('Notification settings');
    expect(onClose).not.toHaveBeenCalled();
    expect(path).toBe('/tasks');
  });

  it('stays in the panel when Enter is held on Mark all read', () => {
    add(1); add(2);
    openPanel();
    holdEnter(container.querySelector('button[aria-label="Mark all read"]'), 5);
    expect(notificationService.getNotifications().every((n) => n.read)).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(path).toBe('/tasks');
  });
});
