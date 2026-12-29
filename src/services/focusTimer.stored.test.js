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

describe('stored presets whose lengths are not numbers', () => {
  beforeEach(() => localStorage.clear());

  it.each([
    ['a length that is text', { id: 'custom-1', name: 'X', workTime: 'abc', shortBreak: 300, longBreak: 900 }],
    ['no lengths at all', { id: 'custom-1', name: 'X' }],
    ['a length of null', { id: 'custom-1', name: 'X', workTime: null, shortBreak: 300, longBreak: 900 }],
    ['a length of zero', { id: 'custom-1', name: 'X', workTime: 0, shortBreak: 300, longBreak: 900 }],
    ['a negative length', { id: 'custom-1', name: 'X', workTime: -60, shortBreak: 300, longBreak: 900 }],
    ['a built-in edited to null', { id: 'pomodoro', workTime: null, shortBreak: null }],
  ])('reads %s as a length the timer can count down', (_, stored) => {
    localStorage.setItem(PRESETS_KEY, JSON.stringify([stored]));
    const preset = readPresets().find((p) => p.id === stored.id);
    ['workTime', 'shortBreak', 'longBreak'].forEach((key) => {
      expect(Number.isFinite(preset[key]) && preset[key] > 0).toBe(true);
    });
  });

  it('keeps lengths that are numbers', () => {
    localStorage.setItem(PRESETS_KEY, JSON.stringify([mine, { id: 'pomodoro', workTime: 3000 }]));
    const presets = readPresets();
    expect(presets.find((p) => p.id === 'custom-1')).toMatchObject({ workTime: 1800, shortBreak: 300, longBreak: 900 });
    expect(presets.find((p) => p.id === 'pomodoro')).toMatchObject({ workTime: 3000, shortBreak: 300, longBreak: 900 });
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
