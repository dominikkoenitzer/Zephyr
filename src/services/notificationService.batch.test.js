import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localStorageService } from './localStorage';
import { notificationService } from './notificationService';

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (offset) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// A made-up Web Audio context: it records every oscillator started, and stays suspended until `click()` when asked to.
let contexts;
let started;
const makeContext = ({ locked }) =>
  class FakeAudioContext {
    constructor() {
      this.state = locked ? 'suspended' : 'running';
      this.currentTime = 0;
      this.destination = {};
      this.waiting = [];
      contexts.push(this);
    }
    resume() {
      if (this.state === 'running') return Promise.resolve();
      return new Promise((resolve) => this.waiting.push(resolve));
    }
    click() {
      this.state = 'running';
      this.waiting.splice(0).forEach((resolve) => resolve());
    }
    createGain() {
      const gain = { value: null, setValueAtTime: (v) => { gain.value = v; }, exponentialRampToValueAtTime: () => {} };
      return { gain, connect: () => {} };
    }
    createOscillator() {
      const ctx = this;
      return {
        frequency: { setValueAtTime: () => {} },
        connect: () => {},
        start: (at) => started.push({ at, wall: Date.now(), ctx }),
        stop: () => {},
      };
    }
  };

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const addOverdue = (n) => {
  for (let i = 0; i < n; i += 1) localStorageService.addTask({ title: `Made-up task ${i + 1}`, dueDate: dayKey(-2) });
};

beforeEach(() => {
  localStorage.clear();
  contexts = [];
  started = [];
  notificationService.audioContext = null;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 4, 12, 9, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  notificationService.audioContext = null;
});

describe('a batch of reminders with the sound open', () => {
  beforeEach(() => vi.stubGlobal('AudioContext', makeContext({ locked: false })));

  it('sounds one chime for twelve overdue tasks, and shows all twelve notices', () => {
    addOverdue(12);
    notificationService.checkTaskDueDates();
    expect(notificationService.getNotifications()).toHaveLength(12);
    expect(started).toHaveLength(1);
  });

  it('still chimes a later reminder and a session end', () => {
    addOverdue(12);
    notificationService.checkTaskDueDates();
    contexts[0].currentTime = 60;
    localStorageService.addTask({ title: 'Made-up later task', dueDate: dayKey(0) });
    notificationService.checkTaskDueDates();
    expect(started).toHaveLength(2);
    contexts[0].currentTime = 120;
    notificationService.createNotification('timer', 'Session complete', '1 session today.', null, {}, 'timer:complete:1');
    expect(started).toHaveLength(3);
    expect(started.map((s) => s.at)).toEqual([0, 60, 120]);
  });

  it('chimes again after the context was suspended right after a chime', () => {
    notificationService.createNotification('timer', 'Session complete', '1 session today.', null, {}, 'timer:complete:3');
    // Suspended a tenth of a second in, its time stays there until the next resume.
    contexts[0].currentTime = 0.1;
    vi.setSystemTime(new Date(2026, 4, 12, 9, 1, 0));
    notificationService.createNotification('timer', 'Session complete', '2 sessions today.', null, {}, 'timer:complete:4');
    expect(started).toHaveLength(2);
  });

  it('chimes two batches a poll apart once each', () => {
    addOverdue(3);
    notificationService.checkTaskDueDates();
    contexts[0].currentTime = 60;
    vi.setSystemTime(new Date(2026, 4, 13, 9, 0, 0));
    notificationService.checkTaskDueDates();
    // Each task keeps only its newest overdue reminder, the second day's.
    const shown = notificationService.getNotifications();
    expect(shown).toHaveLength(3);
    expect(shown.every((n) => n.dedupeKey.endsWith(`:overdue:${dayKey(0)}`))).toBe(true);
    expect(started).toHaveLength(2);
  });
});

describe('chimes asked for before any click', () => {
  beforeEach(() => vi.stubGlobal('AudioContext', makeContext({ locked: true })));

  it('does not sound an old batch of reminders late at the first Start', async () => {
    addOverdue(12);
    notificationService.checkTaskDueDates();
    await flush();
    expect(started).toHaveLength(0);
    vi.setSystemTime(new Date(2026, 4, 12, 9, 10, 0));
    notificationService.unlockSound();
    contexts[0].click();
    await flush();
    expect(notificationService.getNotifications()).toHaveLength(12);
    expect(started).toHaveLength(0);
  });

  it('does not sound a session end from before a reload at the first Start', async () => {
    notificationService.createNotification('timer', 'Session complete', '1 session today.', null, {}, 'timer:complete:1');
    vi.setSystemTime(new Date(2026, 4, 12, 9, 3, 0));
    notificationService.unlockSound();
    contexts[0].click();
    await flush();
    expect(started).toHaveLength(0);
  });

  it('still chimes when a headset needs a few seconds to open', async () => {
    notificationService.createNotification('timer', 'Session complete', '1 session today.', null, {}, 'timer:complete:3');
    vi.setSystemTime(new Date(2026, 4, 12, 9, 0, 5));
    contexts[0].click();
    await flush();
    expect(started).toHaveLength(1);
  });

  it('still chimes once the sound is open, and when the resume comes at once', async () => {
    notificationService.unlockSound();
    contexts[0].click();
    await flush();
    contexts[0].currentTime = 5;
    notificationService.createNotification('timer', 'Session complete', '1 session today.', null, {}, 'timer:complete:2');
    expect(started).toHaveLength(1);
    // A browser that lets the page play: the context starts suspended and the resume settles straight away.
    contexts[0].state = 'suspended';
    contexts[0].currentTime = 60;
    addOverdue(4);
    notificationService.checkTaskDueDates();
    contexts[0].click();
    await flush();
    expect(started).toHaveLength(2);
  });
});
