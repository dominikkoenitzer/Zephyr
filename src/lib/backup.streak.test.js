import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mergeBackup } from './backup';

const file = (data) => ({ app: 'zephyr', version: 1, data });
// A calendar day `back` days before a fixed day, written as the timer writes it.
const day = (back) => new Date(2026, 9, 20 - back, 15, 0).toDateString();
const streak = (count, back) => JSON.stringify({ count, lastDate: day(back) });
const stored = () => JSON.parse(localStorage.getItem('zephyr_focus_streak'));

beforeEach(() => {
  localStorage.clear();
});

describe('Merge and the streak', () => {
  it('joins a run here that ends the day before the file starts its run', () => {
    localStorage.setItem('zephyr_focus_streak', streak(10, 1));
    mergeBackup(file({ zephyr_focus_streak: streak(1, 0) }));
    expect(stored()).toEqual({ count: 11, lastDate: day(0) });
  });

  it('joins the other way round too', () => {
    localStorage.setItem('zephyr_focus_streak', streak(1, 0));
    mergeBackup(file({ zephyr_focus_streak: streak(10, 1) }));
    expect(stored()).toEqual({ count: 11, lastDate: day(0) });
  });

  it('joins runs that overlap, counting each day once', () => {
    localStorage.setItem('zephyr_focus_streak', streak(10, 2));
    mergeBackup(file({ zephyr_focus_streak: streak(4, 0) }));
    expect(stored()).toEqual({ count: 12, lastDate: day(0) });
  });

  it('keeps the newer run whole when it already holds the older one', () => {
    localStorage.setItem('zephyr_focus_streak', streak(3, 2));
    mergeBackup(file({ zephyr_focus_streak: streak(9, 0) }));
    expect(stored()).toEqual({ count: 9, lastDate: day(0) });
  });

  it('keeps the later record when a day lies between the runs', () => {
    localStorage.setItem('zephyr_focus_streak', streak(10, 2));
    mergeBackup(file({ zephyr_focus_streak: streak(1, 0) }));
    expect(stored()).toEqual({ count: 1, lastDate: day(0) });
  });

  it('keeps the longer count for two records of the same day', () => {
    localStorage.setItem('zephyr_focus_streak', streak(10, 0));
    mergeBackup(file({ zephyr_focus_streak: streak(1, 0) }));
    expect(stored()).toEqual({ count: 10, lastDate: day(0) });
  });

  it('counts calendar days across the clock change', () => {
    // Clocks go back on the night into 25 October 2026 in much of Europe; days are counted by the calendar either way.
    localStorage.setItem('zephyr_focus_streak', JSON.stringify({ count: 5, lastDate: new Date(2026, 9, 24).toDateString() }));
    mergeBackup(file({ zephyr_focus_streak: JSON.stringify({ count: 2, lastDate: new Date(2026, 9, 26).toDateString() }) }));
    expect(stored()).toEqual({ count: 7, lastDate: new Date(2026, 9, 26).toDateString() });
  });

  it('merging the same file twice counts the joined run once', () => {
    localStorage.setItem('zephyr_focus_streak', streak(10, 1));
    const incoming = file({ zephyr_focus_streak: streak(1, 0) });
    mergeBackup(incoming);
    mergeBackup(incoming);
    expect(stored()).toEqual({ count: 11, lastDate: day(0) });
  });
});

describe('Merge and a streak dated after today', () => {
  it('adds no days that have not come, and keeps the later record as before', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 20, 15, 0));
    localStorage.setItem('zephyr_focus_streak', streak(20, 0));
    mergeBackup(file({ zephyr_focus_streak: JSON.stringify({ count: 10, lastDate: new Date(2026, 9, 25).toDateString() }) }));
    expect(stored()).toEqual({ count: 10, lastDate: new Date(2026, 9, 25).toDateString() });
    vi.useRealTimers();
  });
});
