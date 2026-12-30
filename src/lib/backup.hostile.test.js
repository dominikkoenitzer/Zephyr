// A file made to do harm: what it holds may not stop a page, and a long list of overdue tasks may not freeze one.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readBackup } from './backup';
import { localStorageService } from '../services/localStorage';
import { notificationService } from '../services/notificationService';

const file = (data) => JSON.stringify({ app: 'zephyr', version: 1, data });
// Turning this into text or a number throws, so it stops whatever prints or compares it.
const UNPRINTABLE = '{"toString":null}';

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('a backup with a value no page can print', () => {
  it.each([
    ['a session date', { zephyr_focus_sessions: `[{"date":${UNPRINTABLE},"duration":60}]` }],
    ['a session length', { zephyr_focus_sessions: `[{"date":"2026-12-18T10:00:00.000Z","duration":${UNPRINTABLE}}]` }],
    ['the day a task was finished', { zephyr_tasks: `{"tasks":[{"id":"a","title":"A","completed":true,"completedAt":${UNPRINTABLE}}]}` }],
    ['a priority', { zephyr_tasks: `{"tasks":[{"id":"a","title":"A","priority":${UNPRINTABLE}}]}` }],
    ['the day a finished task was cleared', { zephyr_tasks: `{"tasks":[],"cleared":[{"id":"a","clearedAt":${UNPRINTABLE}}]}` }],
    ['a saved tag', { zephyr_view_prefs: `{"taskTag":${UNPRINTABLE}}` }],
    ['a preset length', { focusTimerPresets: `[{"id":"mine","name":"Mine","sessionsUntilLongBreak":${UNPRINTABLE}}]` }],
    ['a notification title', { zephyr_notifications: `[{"id":"n","title":{"a":1},"createdAt":"2026-12-18T10:00:00.000Z"}]` }],
    ['the last session', { zephyr_last_focus_session: `{"completedAt":${UNPRINTABLE},"task":null}` }],
  ])('is refused for %s', (_, data) => {
    expect(readBackup(file(data))).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('still reads a file whose dates, lengths and priorities are missing, text or numbers', () => {
    expect(readBackup(file({
      zephyr_tasks: '{"tasks":[{"id":"1","title":"Old","priority":null,"createdAt":5,"completedAt":null},{"id":"2","priority":"high"}],"cleared":[{"id":"3"}]}',
      zephyr_focus_sessions: '[{"date":5,"duration":"long"},{}]',
      zephyr_notifications: '[{"id":"n","dedupeKey":"k","createdAt":"2026-12-18T10:00:00.000Z","read":true,"deleted":true}]',
      focusTimerPresets: '[{"id":"mine","name":"Mine","icon":{},"workTime":1500}]',
    })).ok).toBe(true);
  });
});

describe('reminders on data already stored', () => {
  it('reads a reminder setting that is no number of days as the usual one', () => {
    localStorage.setItem('zephyr_notification_settings', `{"tasks":{"enabled":true,"dueDateReminder":${UNPRINTABLE}}}`);
    localStorage.setItem('zephyr_tasks', '{"tasks":[{"id":"a","title":"A","dueDate":"2999-01-01"}]}');
    expect(() => notificationService.checkTaskDueDates()).not.toThrow();
    expect(notificationService.getSettings().tasks).toEqual({ enabled: true, dueDateReminder: 1 });
  });

  it('tries few writes, not one for each task, when thousands of reminders do not fit', () => {
    localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks: Array.from({ length: 3000 }, (_, i) => ({ id: `h${i}`, dueDate: '2020-01-01' })) }));
    let tries = 0;
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key !== 'zephyr_notifications') return real.call(this, key, value);
      tries += 1;
      if (JSON.parse(value).length > 1000) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, key, value);
    };
    try {
      notificationService.checkTaskDueDates();
    } finally {
      Storage.prototype.setItem = real;
    }
    expect(notificationService.readStored().length).toBe(1000);
    expect(tries < 20).toBe(true);
    expect(localStorageService.getTasks().length).toBe(3000);
  });
});
