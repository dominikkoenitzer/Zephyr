// A backup whose data is not a set of stored strings is refused before Replace or Merge can act on it.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { applyBackup, collectBackupData, mergeBackup, readBackup } from './backup';
import { localStorageService } from '../services/localStorage';

const file = (data) => JSON.stringify({ app: 'zephyr', version: 1, data });
const seed = () => {
  localStorage.clear();
  localStorage.setItem('zephyr_tasks', '{"tasks":[{"id":"t1","title":"Write"}],"cleared":[],"lastUpdated":1}');
  localStorage.setItem('zephyr_focus_streak', '{"count":3,"lastDate":"Thu Dec 17 2026"}');
};
const attempt = (text, write) => {
  const result = readBackup(text);
  if (result.ok) write(result.backup);
  return result;
};

describe('a backup whose data has the wrong shape', () => {
  beforeEach(() => {
    seed();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each([
    ['a list', []],
    ['a list of text', ['zephyr_tasks']],
  ])('refuses data that is %s, and Replace leaves this device as it was', (_, data) => {
    const before = collectBackupData();
    expect(attempt(file(data), applyBackup)).toEqual({ ok: false, reason: 'unreadable' });
    expect(collectBackupData()).toEqual(before);
  });

  it.each([
    ['a record', { zephyr_focus_streak: { count: 9, lastDate: 'Fri Dec 18 2026' } }],
    ['a number', { zephyr_focus_streak: 9 }],
    ['null', { theme: null }],
    ['a list', { focusTimerPresets: [] }],
  ])('refuses a Zephyr key that holds %s instead of stored text', (_, data) => {
    const before = collectBackupData();
    expect(attempt(file(data), applyBackup)).toEqual({ ok: false, reason: 'unreadable' });
    expect(collectBackupData()).toEqual(before);
  });

  it('still reads a file that holds other keys beside its own', () => {
    expect(readBackup(file({ zephyr_tasks: '{"tasks":[]}', someoneElse: { any: 'shape' } })).ok).toBe(true);
  });
});

describe('a backup whose streak cannot be read', () => {
  beforeEach(() => {
    seed();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['null', 'null'],
    ['a list', '[3]'],
    ['a count that is text', '{"count":"many","lastDate":"Sat Jan 01 2999"}'],
    ['a count below zero', '{"count":-2,"lastDate":"Sat Jan 01 2999"}'],
    ['a count no number can hold', '{"count":1e400,"lastDate":"Sat Jan 01 2999"}'],
    ['a last day that is not text', '{"count":9,"lastDate":4102444800000}'],
  ])('refuses %s, and Merge keeps the streak on this device', (_, streak) => {
    expect(attempt(file({ zephyr_focus_streak: streak }), mergeBackup)).toEqual({ ok: false, reason: 'unreadable' });
    expect(localStorageService.getFocusStreak()).toEqual({ count: 3, lastDate: 'Thu Dec 17 2026' });
  });

  it('reads a stored count that is not a number as none', () => {
    localStorage.setItem('zephyr_focus_streak', '{"count":"many","lastDate":5}');
    expect(localStorageService.getFocusStreak()).toEqual({ count: 0, lastDate: null });
  });

  it('exports a stored streak it cannot read as the app reads it', () => {
    localStorage.setItem('zephyr_focus_streak', '{"count":"many","lastDate":"Thu Dec 17 2026"}');
    const result = readBackup(file(collectBackupData()));
    expect(result.ok).toBe(true);
    expect(JSON.parse(result.backup.data.zephyr_focus_streak)).toEqual({ count: 0, lastDate: 'Thu Dec 17 2026' });
  });
});
