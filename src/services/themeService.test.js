import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { themeService } from './themeService';

const fakeMedia = (matches) => {
  const listeners = new Set();
  return {
    matches,
    listeners,
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
  };
};

beforeEach(() => {
  localStorage.clear();
  themeService.mediaQuery = null;
  themeService.onSystemChange = null;
});

afterEach(() => vi.unstubAllGlobals());

describe('themeService', () => {
  it('reads an unknown stored theme as system', () => {
    localStorage.setItem('theme', 'blue');
    expect(themeService.getPreference()).toBe('system');
  });

  it('gives the browser bar the colour of the painted theme', () => {
    document.head.innerHTML =
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f0eeea" />' +
      '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0b0a10" />';
    themeService.setPreference('dark');
    const colours = [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content'));
    expect(colours).toEqual(['#0b0a10', '#0b0a10']);
    document.head.innerHTML = '';
  });

  it('stores an unknown preference as system', () => {
    expect(themeService.setPreference('blue').preference).toBe('system');
    expect(localStorage.getItem('theme')).toBe('system');
  });

  it('resolves system to the colour scheme the device prefers', () => {
    vi.stubGlobal('matchMedia', () => fakeMedia(true));
    expect(themeService.resolve('system')).toBe('dark');
    vi.stubGlobal('matchMedia', () => fakeMedia(false));
    expect(themeService.resolve('system')).toBe('light');
  });

  it('cycles light, dark, system and back to light', () => {
    themeService.setPreference('light');
    expect([1, 2, 3].map(() => themeService.cyclePreference().preference)).toEqual(['dark', 'system', 'light']);
  });

  it('keeps one listener on the media query however often it starts', () => {
    const media = fakeMedia(false);
    vi.stubGlobal('matchMedia', () => media);
    themeService.initialize();
    themeService.initialize();
    expect(media.listeners.size).toBe(1);
  });
});

describe('themeService painting', () => {
  it('paints light after dark, class and colour scheme both', () => {
    themeService.applyColorMode('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    themeService.applyColorMode('light');
    expect(themeService.getCurrentColorMode()).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('leaves a chosen theme alone when the device scheme changes', () => {
    const media = fakeMedia(false);
    vi.stubGlobal('matchMedia', () => media);
    themeService.setPreference('light');
    themeService.initialize();
    media.matches = true;
    media.listeners.forEach((fn) => fn());
    expect(themeService.getCurrentColorMode()).toBe('light');
  });
});

describe('themeService in a browser that blocks site data', () => {
  it('keeps the chosen theme for the visit, so the next press moves on from it', () => {
    const blocked = () => { throw new DOMException('No.', 'SecurityError'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    try {
      themeService.setPreference('light');
      expect(themeService.getPreference()).toBe('light');
      expect(themeService.cyclePreference().preference).toBe('dark');
      expect(themeService.getCurrentColorMode()).toBe('dark');
    } finally {
      vi.restoreAllMocks();
      themeService.setPreference('system');
    }
  });

  it('gives way to a theme another tab stored', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full.', 'QuotaExceededError'); });
    try {
      themeService.setPreference('dark');
      expect(themeService.getPreference()).toBe('dark');
      set.mockRestore();
      localStorage.setItem('theme', 'light');
      themeService.followStored();
      expect(themeService.getPreference()).toBe('light');
      expect(themeService.getCurrentColorMode()).toBe('light');
    } finally {
      vi.restoreAllMocks();
      themeService.setPreference('system');
    }
  });
});
