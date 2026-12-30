import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { dashboardStats, focusByDay } from './dashboard';

// Wednesday 30 September 2026; the week runs Monday 28 September to Sunday 4 October.
const NOW = new Date(2026, 8, 30);
const work = (date) => ({ date: date.toISOString(), duration: 1500, type: 'work' });

describe('a session dated after this week, left by a clock that ran ahead', () => {
  it('is not in the focus time of this week, as it is in no bar of it', () => {
    const sessions = [work(new Date(2026, 8, 29, 10)), work(new Date(2026, 9, 7, 10))];
    const barMinutes = focusByDay(sessions, NOW).reduce((sum, d) => sum + d.minutes, 0);
    const stats = dashboardStats([], sessions, NOW);
    expect(barMinutes).toBe(25);
    expect(stats.focusMinutes).toBe(barMinutes);
    expect(stats.sessions).toBe(1);
  });

  it('still counts the last moment of Sunday in this week', () => {
    const sessions = [work(new Date(2026, 9, 4, 23, 59, 59)), work(new Date(2026, 9, 5, 0, 0, 0))];
    expect(dashboardStats([], sessions, NOW)).toMatchObject({ sessions: 1, focusMinutes: 25 });
  });

  it('does not count a task finished after this week as done this week', () => {
    const done = (id, at) => ({ id, title: id, completed: true, completedAt: at.toISOString() });
    const tasks = [done('a', new Date(2026, 8, 29, 10)), done('b', new Date(2026, 9, 7, 10))];
    expect(dashboardStats(tasks, [], NOW)).toMatchObject({ done: 2, doneThisWeek: 1 });
  });
});

describe('the end of a week whose Monday has no midnight', () => {
  // Tehran moved the clock from 00:00 to 01:00 on Monday 22 March 2021.
  beforeAll(() => { vi.stubEnv('TZ', 'Asia/Tehran'); });
  afterAll(() => { vi.unstubAllEnvs(); });

  it('ends at midnight of the next Monday, not at one', () => {
    const sessions = [work(new Date(2021, 2, 23, 10)), work(new Date(2021, 2, 29, 0, 30))];
    expect(dashboardStats([], sessions, new Date(2021, 2, 24, 12))).toMatchObject({ sessions: 1, focusMinutes: 25 });
  });
});
