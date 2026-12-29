import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { dashboardStats, weekStart } from './dashboard';

// The Azores move the clock from 00:00 to 01:00 on the last Sunday of March, so that day has no midnight.
beforeAll(() => { vi.stubEnv('TZ', 'Atlantic/Azores'); });
afterAll(() => { vi.unstubAllEnvs(); });

describe('the week on the Sunday summer time starts at midnight', () => {
  it('still starts on Monday at 00:00', () => {
    const start = weekStart(new Date(2026, 2, 29, 12));
    expect([start.getDate(), start.getHours()]).toEqual([23, 0]);
  });

  it('counts a session from the first hour of that Monday', () => {
    const sessions = [{ date: new Date(2026, 2, 23, 0, 30).toISOString(), duration: 600, type: 'work' }];
    expect(dashboardStats([], sessions, new Date(2026, 2, 29, 12)).sessions).toBe(1);
  });
});
