import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import NotificationCenter from './NotificationCenter';
import { notificationService } from '../../services/notificationService';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const openPanel = () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter>
        <NotificationCenter onClose={() => {}} />
      </MemoryRouter>
    );
  });
};

const switches = ({ enabled = true, tasks = true, timer = true }) => {
  const s = notificationService.getSettings();
  notificationService.saveSettings({ ...s, enabled, tasks: { ...s.tasks, enabled: tasks }, timer: { ...s.timer, enabled: timer } });
};

beforeEach(() => localStorage.clear());

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('the empty notification panel says what can still arrive', () => {
  it.each([
    ['every switch on', {}, 'Reminders about due tasks and finished sessions show up here.'],
    ['task reminders off', { tasks: false }, 'Finished sessions show up here.'],
    ['timer notifications off', { timer: false }, 'Reminders about due tasks show up here.'],
    ['both off', { tasks: false, timer: false }, 'Notifications are off in Settings.'],
    ['the main switch off', { enabled: false }, 'Notifications are off in Settings.'],
  ])('with %s', (_, state, sentence) => {
    switches(state);
    openPanel();
    expect(container.textContent).toContain('No notifications');
    expect(container.textContent).toContain(sentence);
  });
});
