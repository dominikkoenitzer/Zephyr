import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn() },
}));

const { default: PomodoroTimer } = await import('./PomodoroTimer');
const { PRESETS_KEY, readPresets, savePresets } = await import('../../services/focusTimer');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
const labelled = (label) => document.querySelector(`button[aria-label="${label}"]`);
const storedPreset = (id) => readPresets().find((p) => p.id === id);

/** Another tab saves the preset list with `change` applied to one preset. */
const otherTabSaves = (id, change) => {
  act(() => {
    savePresets(readPresets().map((p) => (p.id === id ? { ...p, ...change } : p)));
    window.dispatchEvent(new StorageEvent('storage', { key: PRESETS_KEY }));
  });
};

const openEditor = (name) => act(() => labelled(`Edit ${name}`).click());
const save = () => act(() => button('Save preset').click());

describe('the preset editor, when another tab changed the preset while it was open', () => {
  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <MemoryRouter initialEntries={['/focus']}>
          <PomodoroTimer />
        </MemoryRouter>
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('keeps the other tab\'s focus length when Save is pressed with nothing changed here', () => {
    openEditor('Pomodoro');
    otherTabSaves('pomodoro', { workTime: 50 * 60 });
    save();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(storedPreset('pomodoro').workTime).toBe(50 * 60);
  });

  it('writes the field changed here and keeps the one changed there', () => {
    openEditor('Pomodoro');
    otherTabSaves('pomodoro', { workTime: 50 * 60 });
    act(() => labelled('Increase Short break').click());
    save();
    const preset = storedPreset('pomodoro');
    expect(preset.shortBreak).toBe(6 * 60);
    expect(preset.workTime).toBe(50 * 60);
  });

  it('keeps a name given there and a colour picked there when only the length changed here', () => {
    openEditor('Deep Work');
    otherTabSaves('long', { name: 'Long Haul', color: '#123456', sessionsUntilLongBreak: 5 });
    act(() => labelled('Increase Focus time').click());
    save();
    const preset = storedPreset('long');
    expect(preset.workTime).toBe(46 * 60);
    expect(preset.name).toBe('Long Haul');
    expect(preset.color).toBe('#123456');
    expect(preset.sessionsUntilLongBreak).toBe(5);
  });

  it('still saves a name typed here over the stored one', () => {
    openEditor('Pomodoro');
    otherTabSaves('pomodoro', { workTime: 50 * 60 });
    const name = document.getElementById('preset-name');
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(name, 'Classic');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    save();
    const preset = storedPreset('pomodoro');
    expect(preset.name).toBe('Classic');
    expect(preset.workTime).toBe(50 * 60);
  });
});
