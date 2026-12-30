import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useAppShortcuts } from './useAppShortcuts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let handlers;

const Harness = () => {
  useAppShortcuts(handlers);
  return null;
};

// What a layout sends: the letter it types in `key`, the physical key in `code`.
const press = (key, code, extra = {}) =>
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...extra }));
  });

// The keys K, G, N, T and H as Russian and Greek layouts send them.
const LAYOUTS = {
  Russian: { k: 'л', g: 'п', n: 'т', t: 'е', h: 'р', f: 'а', s: 'ы' },
  Greek: { k: 'κ', g: 'γ', n: 'ν', t: 'τ', h: 'η', f: 'φ', s: 'σ' },
};

describe('useAppShortcuts on layouts without Latin letters', () => {
  beforeEach(() => {
    handlers = {
      onOpenPalette: vi.fn(),
      onOpenShortcuts: vi.fn(),
      onNewTask: vi.fn(),
      onToggleTheme: vi.fn(),
      onNavigate: vi.fn(),
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each(Object.entries(LAYOUTS))('opens the palette with Ctrl+K on a %s layout', (_, keys) => {
    press(keys.k, 'KeyK', { ctrlKey: true });
    expect(handlers.onOpenPalette).toHaveBeenCalledTimes(1);
  });

  it.each(Object.entries(LAYOUTS))('takes N and T on a %s layout, with Shift too', (_, keys) => {
    press(keys.n, 'KeyN');
    press(keys.n.toUpperCase(), 'KeyN', { shiftKey: true });
    press(keys.t, 'KeyT');
    expect(handlers.onNewTask).toHaveBeenCalledTimes(2);
    expect(handlers.onToggleTheme).toHaveBeenCalledTimes(1);
  });

  it.each(Object.entries(LAYOUTS))('goes places with G and a second key on a %s layout', (_, keys) => {
    press(keys.g, 'KeyG');
    press(keys.t, 'KeyT');
    press(keys.g, 'KeyG');
    press(keys.h, 'KeyH');
    press(keys.g, 'KeyG');
    press(keys.f, 'KeyF');
    press(keys.g, 'KeyG');
    press(keys.s, 'KeyS');
    expect(handlers.onNavigate.mock.calls.map(([path]) => path)).toEqual(['/tasks', '/', '/focus', '/settings']);
  });

  it('keeps the letter printed on the cap where a layout types Latin letters elsewhere', () => {
    // Dvorak: the cap T sits where QWERTY has K, and the cap K where QWERTY has V.
    press('t', 'KeyK');
    expect(handlers.onToggleTheme).toHaveBeenCalledTimes(1);
    press('k', 'KeyV', { ctrlKey: true });
    expect(handlers.onOpenPalette).toHaveBeenCalledTimes(1);
    // AZERTY: the cap A sits where QWERTY has Q, and the comma where it has M; neither is a shortcut.
    press('a', 'KeyQ');
    press(',', 'KeyM');
    expect(handlers.onNewTask).not.toHaveBeenCalled();
    expect(handlers.onToggleTheme).toHaveBeenCalledTimes(1);
  });

  it('leaves a Latin letter with a mark, and a sign, as they are', () => {
    // Czech types ě and č on the number row, and a Latin letter with a mark is no fallback.
    press('ě', 'Digit2');
    press('č', 'KeyN');
    press(';', 'KeyT');
    expect(handlers.onNewTask).not.toHaveBeenCalled();
    expect(handlers.onToggleTheme).not.toHaveBeenCalled();
  });
});
