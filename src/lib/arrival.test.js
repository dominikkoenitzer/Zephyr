import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { actedSinceNavigation, watchArrival } from './arrival';

let router;
let stop;

beforeEach(() => {
  const listeners = new Set();
  router = {
    state: { location: { key: 'first' } },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    tell(key) {
      router.state = { location: { key } };
      for (const fn of listeners) fn(router.state);
    },
  };
  stop = watchArrival(router);
});

afterEach(() => stop());

const key = (init) => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
const point = () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));

describe('actedSinceNavigation', () => {
  it('is false until a key or the pointer is pressed', () => {
    expect(actedSinceNavigation()).toBe(false);
    key({ key: 'Tab' });
    expect(actedSinceNavigation()).toBe(true);
  });

  it('sees the press of a screen reader, which is a click alone', () => {
    document.body.click();
    expect(actedSinceNavigation()).toBe(true);
  });

  it('does not count the click that navigates', () => {
    const go = () => router.tell('second');
    document.body.addEventListener('click', go);
    document.body.click();
    document.body.removeEventListener('click', go);
    expect(actedSinceNavigation()).toBe(false);
  });

  it('starts over with each navigation, so the press that navigates does not count', () => {
    point();
    router.tell('second');
    expect(actedSinceNavigation()).toBe(false);
    point();
    expect(actedSinceNavigation()).toBe(true);
  });

  it('keeps what it knows when the router only says that it is loading', () => {
    point();
    router.tell('first');
    expect(actedSinceNavigation()).toBe(true);
  });

  it('ignores a held key and a modifier alone', () => {
    key({ key: 'Enter', repeat: true });
    key({ key: 'Shift' });
    expect(actedSinceNavigation()).toBe(false);
  });

  it('sees a press whose handler stops it', () => {
    const swallow = (event) => event.stopPropagation();
    document.body.addEventListener('keydown', swallow);
    key({ key: 'Escape' });
    document.body.removeEventListener('keydown', swallow);
    expect(actedSinceNavigation()).toBe(true);
  });
});
