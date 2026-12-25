import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notificationService } from './notificationService';

const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe('a browser that shows notifications only through the service worker', () => {
  let shown;
  let made;
  const registration = { showNotification: vi.fn((title, options) => { shown.push([title, options.body]); return Promise.resolve(); }) };
  const worker = (getRegistration) =>
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: getRegistration && { getRegistration } });
  const constructorThat = (work) => vi.stubGlobal('Notification', class {
    static permission = 'granted';
    constructor(title) { made.push(title); work(); }
  });
  const refuse = () => { throw new TypeError('Illegal constructor.'); };

  beforeEach(() => {
    localStorage.clear();
    shown = [];
    made = [];
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    delete navigator.serviceWorker;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('gets the title and the text once', async () => {
    constructorThat(refuse);
    worker(() => Promise.resolve(registration));
    notificationService.showOsNotification('timer', 'Session complete', 'Time for a break.');
    await settle();
    expect(shown).toEqual([['Session complete', 'Time for a break.']]);
  });

  it('is not asked where the constructor works', async () => {
    constructorThat(() => {});
    const getRegistration = vi.fn();
    worker(getRegistration);
    notificationService.showOsNotification('timer', 'Break over', 'Back to it.');
    await settle();
    expect(made).toEqual(['Break over']);
    expect(getRegistration).not.toHaveBeenCalled();
  });

  it.each([
    ['no service worker', undefined],
    ['no registration', () => Promise.resolve(undefined)],
    ['a refused registration', () => Promise.reject(new Error('No.'))],
    ['a refused notification', () => Promise.resolve({ showNotification: () => Promise.reject(new TypeError('No.')) })],
  ])('shows nothing and throws nothing with %s', async (_, getRegistration) => {
    constructorThat(refuse);
    worker(getRegistration);
    await expect(notificationService.showThroughWorker('Break over', '')).resolves.toBeUndefined();
    expect(() => notificationService.showOsNotification('timer', 'Break over', '')).not.toThrow();
    await settle();
    expect(shown).toEqual([]);
  });

  it('stays silent when notifications are off', async () => {
    constructorThat(refuse);
    worker(() => Promise.resolve(registration));
    notificationService.saveSettings({ ...notificationService.getSettings(), enabled: false });
    notificationService.showOsNotification('timer', 'Break over', '');
    await settle();
    expect([made, shown]).toEqual([[], []]);
  });
});
