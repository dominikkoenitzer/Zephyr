// Stored presets and a stored timer that hold the wrong types.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PRESETS_KEY, finishExpiredPhase, readPresets } from './focusTimer';

const mine = { id: 'custom-1', name: 'Mine', color: '#eb5f24', workTime: 1800, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };

describe('stored presets with entries that are not records', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('keeps the presets around them', () => {
    localStorage.setItem(PRESETS_KEY, JSON.stringify([null, mine, 5, 'text', [mine]]));
    const presets = readPresets();
    expect(presets.find((preset) => preset.id === 'custom-1')).toMatchObject({ name: 'Mine', workTime: 1800 });
    expect(presets.every((preset) => typeof preset?.id === 'string')).toBe(true);
  });
});

describe('a stored running timer whose end is not a time', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each([
    ['a save time that is text', { isRunning: true, lastSaved: 'yesterday', timeLeft: 60 }],
    ['a save time that is a list', { isRunning: true, lastSaved: [1], timeLeft: 60 }],
    ['a save time far out of range', { isRunning: true, lastSaved: -1e300, timeLeft: 60 }],
    ['time left far out of range', { isRunning: true, lastSaved: 1, timeLeft: -1e300 }],
  ])('finishes nothing and logs no session for %s', (_, state) => {
    localStorage.setItem('zephyr_timer_state', JSON.stringify(state));
    expect(finishExpiredPhase()).toBe(false);
    expect(localStorage.getItem('zephyr_focus_sessions')).toBeNull();
  });
});
