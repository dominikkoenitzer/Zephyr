import { beforeEach, describe, expect, it } from 'vitest';
import { mergeBackup, mergeSummary } from './backup';
import { readPresets } from '../services/focusTimer';

const task = { id: 'a', title: 'Water the plants', completed: false, createdAt: '2026-10-01T08:00:00.000Z' };
const tasks = JSON.stringify({ tasks: [task], lastUpdated: 1 });
const file = (data) => ({ app: 'zephyr', version: 1, data: { zephyr_tasks: tasks, ...data } });
const merge = (backup) => mergeSummary(mergeBackup(backup));
const pomodoro = () => readPresets().find((p) => p.id === 'pomodoro');

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('zephyr_tasks', tasks);
  localStorage.setItem('zephyr_settings', '{"autoStartBreaks":true}');
  localStorage.setItem('theme', 'dark');
});

describe('the sentence after a merge', () => {
  it('names a built-in preset the file changed on a device that never edited its own', () => {
    const backup = file({ focusTimerPresets: JSON.stringify([{ id: 'pomodoro', name: 'Pomodoro', workTime: 3000 }]) });
    expect(pomodoro().workTime).toBe(1500);
    expect(merge(backup)).toBe('1 preset updated.');
    expect(pomodoro().workTime).toBe(3000);
    // The second time the device has presets of its own, so nothing comes.
    expect(merge(backup)).toBe('Nothing new in the file.');
    expect(pomodoro().workTime).toBe(3000);
  });

  it('counts two changed built-ins next to a new preset', () => {
    const backup = file({ focusTimerPresets: JSON.stringify([
      { id: 'short', workTime: 600 }, { id: 'custom-1', name: 'Reading', workTime: 1200 }, { id: 'long', longBreak: 1800 },
    ]) });
    expect(merge(backup)).toBe('1 new preset, 2 updated.');
  });

  it('does not count a built-in the file holds as it is', () => {
    expect(merge(file({ focusTimerPresets: JSON.stringify([{ id: 'pomodoro', workTime: 1500 }]) }))).toBe('Nothing new in the file.');
  });

  it('does not say nothing came when the file wrote a later streak or values this device had none of', () => {
    localStorage.setItem('zephyr_focus_streak', '{"count":2,"lastDate":"2026-10-05"}');
    const streak = file({ zephyr_focus_streak: '{"count":6,"lastDate":"2026-10-07"}' });
    expect(merge(streak)).toBe('Other data from the file added.');
    expect(localStorage.getItem('zephyr_focus_streak')).toBe('{"count":6,"lastDate":"2026-10-07"}');
    expect(merge(streak)).toBe('Nothing new in the file.');

    localStorage.removeItem('zephyr_settings');
    const settings = file({ zephyr_settings: '{"workDuration":50}', theme: 'light' });
    expect(merge(settings)).toBe('Other data from the file added.');
    expect(localStorage.getItem('zephyr_settings')).toBe('{"workDuration":50}');
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(merge(settings)).toBe('Nothing new in the file.');
  });

  it("keeps this device's settings and says nothing came when they are all the file has", () => {
    expect(merge(file({ zephyr_settings: '{"workDuration":50}', theme: 'light' }))).toBe('Nothing new in the file.');
    expect(localStorage.getItem('zephyr_settings')).toBe('{"autoStartBreaks":true}');
  });
});
