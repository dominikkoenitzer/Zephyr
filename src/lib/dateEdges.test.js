// Everything counted or grouped per day or week, at the edges of the calendar. Run with TZ set per zone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lastBackupLabel } from './backup';
import { dashboardStats, dueLabel, focusByDay, focusToday, msUntilNextDay, startOfDay, weekDays, weekStart } from './dashboard';
import { EDGE_DAYS, TIMES, ZONE, addKey, at, keyOf, mondayOf } from './edgeDays';
import { parseQuickTask } from './quickParse';
import { activeStreak, streakAtRisk } from './streak';
import { bucketOf, daysUntil, toDayKey } from './taskFilters';
import { localStorageService } from '../services/localStorage';
import { notificationService } from '../services/notificationService';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// The month as en-GB cuts it short, which differs between runtimes (Sep, Sept); read in UTC so no local clock is involved.
const monthOf = (date) => date.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const utc = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const moments = EDGE_DAYS.flatMap((day) => TIMES.map(([h, mi, s]) => [day, `${h}:${String(mi).padStart(2, '0')}`, h, mi, s]));

describe(`days and weeks in ${ZONE}`, () => {
  it.each(moments)('on %s at %s the day, its week and the next midnight are right', (day, _, h, mi, s) => {
    const now = at(day, h, mi, s);
    const monday = mondayOf(day);

    expect(toDayKey(now)).toBe(day);
    expect(keyOf(startOfDay(day))).toBe(day);
    expect(startOfDay(day).getHours()).toBe(0);

    const week = weekDays(now);
    expect(week.map((d) => d.key)).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => addKey(monday, i)));
    expect(week.map((d) => d.name)).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    expect(week.filter((d) => d.isToday).map((d) => d.key)).toEqual([day]);
    expect(week.filter((d) => d.isFuture).map((d) => d.key)).toEqual(week.map((d) => d.key).filter((key) => key > day));

    const start = weekStart(now);
    expect([keyOf(start), start.getHours(), start.getMinutes()]).toEqual([monday, 0, 0]);

    const wait = msUntilNextDay(now);
    const next = new Date(now.getTime() + wait);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(25 * 3_600_000);
    expect([keyOf(next), next.getHours(), next.getMinutes(), next.getSeconds()]).toEqual([addKey(day, 1), 0, 0, 0]);
  });

  it.each(EDGE_DAYS)('around %s due days are counted in whole days', (day) => {
    for (const n of [-400, -8, -7, -2, -1, 0, 1, 2, 7, 8, 31, 366]) {
      expect(daysUntil(addKey(day, n), day)).toBe(n);
    }
    const bucket = (n) => bucketOf({ dueDate: addKey(day, n) }, day);
    expect([-1, 0, 1, 2, 7, 8].map(bucket)).toEqual(['overdue', 'today', 'tomorrow', 'week', 'week', 'later']);
    expect(bucketOf({ dueDate: `${addKey(day, 1)}T00:00:00.000Z` }, day)).toBe('tomorrow');

    for (const [h, mi, s] of TIMES) {
      const now = at(day, h, mi, s);
      const label = (n) => dueLabel(addKey(day, n), now);
      const third = utc(addKey(day, 3));
      expect([-2, -1, 0, 1].map(label)).toEqual(['2 days late', '1 day late', 'Today', 'Tomorrow']);
      expect(label(3)).toBe(`${WEEKDAYS[third.getUTCDay()].slice(0, 3)} ${third.getUTCDate()} ${monthOf(third)}`);
    }
  });

  it.each(moments)('on %s at %s sessions and finished tasks land on their own day and week', (day, _, h, mi, s) => {
    const now = at(day, h, mi, s);
    const monday = mondayOf(day);
    const stamps = [at(addKey(day, -1), 23, 59, 59), at(day, 0, 0, 0), at(day, 23, 59, 59), at(addKey(day, 1), 0, 0, 0)];
    const sessions = stamps.map((date) => ({ date: date.toISOString(), duration: 600, type: 'work' }));

    expect(focusToday(sessions, now)).toEqual({ sessions: 2, minutes: 20 });
    const byDay = Object.fromEntries(focusByDay(sessions, now).map((d) => [d.key, d.minutes]));
    expect(byDay[day]).toBe(20);
    if (addKey(day, -1) >= monday) expect(byDay[addKey(day, -1)]).toBe(10);
    if (addKey(day, 1) <= addKey(monday, 6)) expect(byDay[addKey(day, 1)]).toBe(10);

    const weekEdge = [at(addKey(monday, -1), 23, 59, 59), at(monday, 0, 0, 0), at(addKey(monday, 6), 23, 59, 59)];
    const tasks = weekEdge.map((date, i) => ({ id: `t${i}`, title: 'Done', completed: true, completedAt: date.toISOString() }));
    const stats = dashboardStats(tasks, weekEdge.map((date) => ({ date: date.toISOString(), duration: 600, type: 'work' })), now);
    expect(stats).toMatchObject({ doneThisWeek: 2, sessions: 2, focusMinutes: 20 });
  });

  it.each(moments)('on %s at %s the streak and the last backup read in calendar days', (day, _, h, mi, s) => {
    const now = at(day, h, mi, s);
    const streak = (n) => ({ count: 3, lastDate: at(addKey(day, n)).toDateString() });

    expect([0, -1, -2].map((n) => activeStreak(streak(n), now))).toEqual([3, 3, 0]);
    expect([0, -1, -2].map((n) => streakAtRisk(streak(n), now))).toEqual([false, true, false]);
    expect(lastBackupLabel(at(day, 0, 0, 0).toISOString(), now)).toBe('Today');
    expect(lastBackupLabel(at(addKey(day, -1), 23, 59, 59).toISOString(), now)).toBe('Yesterday');
    expect(lastBackupLabel(at(addKey(day, -2), 0, 0, 0).toISOString(), now)).toBe('2 days ago');
  });
});

describe(`quick add and reminders in ${ZONE}`, () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it.each(moments)('on %s at %s typed days are counted from today', (day, _, h, mi, s) => {
    vi.setSystemTime(at(day, h, mi, s));
    const due = (text) => parseQuickTask(text).dueDate;

    expect(due('Call today')).toBe(day);
    expect(due('Call tomorrow')).toBe(addKey(day, 1));
    expect(due('Call in 3 days')).toBe(addKey(day, 3));
    expect(due('Call in 2 weeks')).toBe(addKey(day, 14));
    expect(due('Call next week')).toBe(addKey(day, 7));
    expect(due(`Call ${WEEKDAYS[utc(day).getUTCDay()].toLowerCase()}`)).toBe(addKey(day, 7));
    expect(due(`Call ${WEEKDAYS[utc(addKey(day, 1)).getUTCDay()].toLowerCase()}`)).toBe(addKey(day, 1));
    expect(due(`Call ${addKey(day, 1)}`)).toBe(addKey(day, 1));
    expect(due('Call at 11:59pm')).toBe(h === 23 ? addKey(day, 1) : day);
  });

  it('finds 29 February and the year end from either side', () => {
    vi.setSystemTime(at('2026-06-01', 12));
    expect(parseQuickTask('Pay feb 29').dueDate).toBe('2028-02-29');
    expect(parseQuickTask('Pay 2/29').dueDate).toBe('2028-02-29');
    expect(parseQuickTask('Pay 29 feb 2027').dueDate).toBeNull();
    expect(parseQuickTask('Pay 2027-02-29').dueDate).toBeNull();
    vi.setSystemTime(at('2028-02-29', 23, 59, 59));
    expect(parseQuickTask('Pay feb 29').dueDate).toBe('2028-02-29');
    expect(parseQuickTask('Pay tomorrow').dueDate).toBe('2028-03-01');
    vi.setSystemTime(at('2026-12-31', 23, 59, 59));
    expect(parseQuickTask('Pay dec 31').dueDate).toBe('2026-12-31');
    expect(parseQuickTask('Pay jan 1').dueDate).toBe('2027-01-01');
    expect(parseQuickTask('Pay 12/30').dueDate).toBe('2027-12-30');
    vi.setSystemTime(at('2027-01-01', 0, 0, 0));
    expect(parseQuickTask('Pay dec 31').dueDate).toBe('2027-12-31');
    expect(parseQuickTask('Pay monday').dueDate).toBe('2027-01-04');
  });

  it.each(EDGE_DAYS)('on %s the reminders count the days to a due date', (day) => {
    for (const [h, mi, s] of TIMES) {
      localStorage.clear();
      vi.setSystemTime(at(day, h, mi, s));
      localStorageService.saveTasks([-2, -1, 0, 1, 2].map((n) => ({ id: `t${n}`, title: `T${n}`, completed: false, dueDate: addKey(day, n) })));
      notificationService.checkTaskDueDates();
      expect(notificationService.getNotifications().map((n) => n.message).sort()).toEqual(
        ['T-1 was due 1 day ago', 'T-2 was due 2 days ago', 'T0 is due today', 'T1 is due in 1 day'].sort()
      );
    }
  });
});
