import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { notificationService } from './notificationService';
import { applyBackup, readBackup } from '../lib/backup';

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// A log as the program wrote it before, newest first: an overdue entry per task and day, some read, some deleted.
const oldLog = () => {
  const log = [];
  for (let d = 1; d <= 30; d += 1) {
    const day = new Date(2026, 0, d, 9, 0, 0);
    ['a', 'b', 'c', 'd'].forEach((task) => {
      const entry = { id: `n-${task}-${d}`, dedupeKey: `task:${task}:overdue:${dayKey(day)}`, createdAt: day.toISOString() };
      log.unshift(
        (task === 'c' && d === 30) || (task === 'd' && d % 2 === 0)
          ? { ...entry, read: true, deleted: true }
          : { ...entry, type: 'task', title: 'Task overdue', message: `Made-up task ${task} was due ${d} days ago`, action: null, metadata: { taskId: task }, read: task === 'b' || d < 30 },
      );
    });
  }
  log.push({ id: 'timer-1', type: 'timer', title: 'Session complete', message: 'm', read: false, createdAt: new Date(2026, 0, 30, 10).toISOString() });
  return log;
};

let writes;
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 30, 12, 0, 0));
  writes = 0;
  const realSetItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
    if (key === 'zephyr_notifications') writes += 1;
    return realSetItem.call(this, key, value);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('notificationService: a log from before', () => {
  it('shows only the newest overdue entry of each task, in its own state, and writes nothing to read it', () => {
    const raw = JSON.stringify(oldLog());
    localStorage.setItem('zephyr_notifications', raw);
    writes = 0;
    const shown = notificationService.getNotifications();
    expect(shown.map((n) => n.id)).toEqual(['n-b-30', 'n-a-30', 'timer-1']);
    expect(shown.find((n) => n.id === 'n-b-30').read).toBe(true);
    // c's newest was deleted and d's newest is a deleted even day: no older one shows in their place.
    expect(notificationService.getUnreadCount()).toBe(2);
    expect(writes).toBe(0);
    expect(localStorage.getItem('zephyr_notifications')).toBe(raw);
  });

  it('stores the short list on the next write, and mark all as read agrees with the bell', () => {
    localStorage.setItem('zephyr_notifications', JSON.stringify(oldLog()));
    notificationService.markAllAsRead();
    expect(notificationService.getUnreadCount()).toBe(0);
    expect(notificationService.getNotifications()).toHaveLength(3);
    const stored = JSON.parse(localStorage.getItem('zephyr_notifications'));
    expect(stored.map((n) => n.id)).toEqual(['n-d-30', 'n-c-30', 'n-b-30', 'n-a-30', 'timer-1']);
    expect(stored.filter((n) => n.deleted).map((n) => n.id)).toEqual(['n-d-30', 'n-c-30']);
  });

  it('reads a log that comes in with a backup file the same way', () => {
    const file = JSON.stringify({ app: 'zephyr', version: 1, data: { zephyr_notifications: JSON.stringify(oldLog()) } });
    const read = readBackup(file);
    expect(read.ok).toBe(true);
    applyBackup(read.backup);
    expect(notificationService.getNotifications().map((n) => n.id)).toEqual(['n-b-30', 'n-a-30', 'timer-1']);
    expect(notificationService.getUnreadCount()).toBe(2);
  });
});
