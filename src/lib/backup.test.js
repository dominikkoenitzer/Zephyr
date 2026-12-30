import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BACKUP_VERSION, applyBackup, backupCounts, backupFileName, collectBackupData, deleteAllData, isBackupKey, isValidBackup,
  lastBackupLabel, mergeBackup, mergeSessions, mergeSummary, mergeTaskRecords, readBackup, requestPersistentStorage,
  downloadBackup, resetPersistRequest, restoreSummary, shouldAskPersist, splitFileName, wipeAllData,
} from './backup';
import { localStorageService } from '../services/localStorage';

beforeEach(() => {
  localStorage.clear();
});

describe('isBackupKey', () => {
  it('claims Zephyr keys and the three unprefixed ones', () => {
    ['zephyr_tasks', 'zephyrSettings', 'focusTimerPresets', 'selectedFocusPreset', 'theme']
      .forEach((k) => expect(isBackupKey(k)).toBe(true));
  });

  it('leaves out the keys that describe this browser', () => {
    ['zephyr_last_backup', 'zephyr_storage_persist_asked'].forEach((k) => expect(isBackupKey(k)).toBe(false));
  });

  it('leaves other sites on the origin alone', () => {
    ['sentry-session', 'token', '', null, undefined].forEach((k) => expect(isBackupKey(k)).toBe(false));
  });
});

describe('collectBackupData', () => {
  it('copies our keys verbatim and skips the rest', () => {
    localStorage.setItem('zephyr_tasks', '{"tasks":[]}');
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('someone-elses-key', 'nope');

    localStorage.setItem('zephyr_last_backup', '2026-09-28T10:00:00.000Z');

    const data = collectBackupData();
    expect(Object.keys(data).sort()).toEqual(['theme', 'zephyr_tasks']);
    expect(data.zephyr_tasks).toBe('{"tasks":[]}');
  });

  it('copies a stored list of sessions verbatim', () => {
    localStorage.setItem('zephyr_focus_sessions', '[ {"id":"s1"} ]');
    expect(collectBackupData().zephyr_focus_sessions).toBe('[ {"id":"s1"} ]');
  });

  it('writes stored sessions an import would refuse as the pages read them', () => {
    const one = { id: 's1', date: '2026-10-02T08:00:00.000Z', type: 'work' };
    const backupOf = (stored) => {
      localStorage.setItem('zephyr_focus_sessions', stored);
      return readBackup(JSON.stringify({ app: 'zephyr', version: 1, data: collectBackupData() }));
    };
    const listed = backupOf(JSON.stringify([null, one, 5, 'work', []]));
    expect(listed.ok).toBe(true);
    expect(JSON.parse(listed.backup.data.zephyr_focus_sessions)).toEqual([one]);
    ['null', '{"id":"s1"}', '5'].forEach((stored) => {
      const read = backupOf(stored);
      expect(read.ok).toBe(true);
      expect(read.backup.data.zephyr_focus_sessions).toBe('[]');
    });
  });

  const one = { id: 'n1', title: 'Task due today', read: false, createdAt: '2026-10-02T08:00:00.000Z' };
  const two = { id: 'n2', title: 'Task overdue', read: true, createdAt: '2026-10-03T08:00:00.000Z' };
  const notificationsBackupOf = (stored) => {
    localStorage.setItem('zephyr_notifications', stored);
    return readBackup(JSON.stringify({ app: 'zephyr', version: 1, data: collectBackupData() }));
  };

  it.each([
    ['[null, record]', [null, one], [one]],
    ['[record, 5, record]', [one, 5, two], [one, two]],
    ['a non-list', { id: 'n1' }, []],
  ])('writes stored notifications %s as the app reads them', (_, stored, read) => {
    const backup = notificationsBackupOf(JSON.stringify(stored));
    expect(backup.ok).toBe(true);
    expect(JSON.parse(backup.backup.data.zephyr_notifications)).toEqual(read);
  });

  it('copies a stored list of notifications verbatim', () => {
    expect(notificationsBackupOf('[]').backup.data.zephyr_notifications).toBe('[]');
    const clean = JSON.stringify([one, two], null, 1);
    expect(notificationsBackupOf(clean).backup.data.zephyr_notifications).toBe(clean);
  });

  it('writes other stored values an import would refuse as the app reads them', () => {
    const entry = { id: 't1', completedAt: '2026-10-02T08:00:00.000Z', clearedAt: '2026-10-03T08:00:00.000Z' };
    const cases = [
      ['zephyr_tasks', 'null', { tasks: [], cleared: [] }],
      ['zephyr_tasks', '{oops', { tasks: [], cleared: [] }],
      ['zephyr_tasks', JSON.stringify({ tasks: null, cleared: [entry] }), { tasks: [], cleared: [entry] }],
      ['zephyr_notifications', '[null]', []],
      ['zephyr_settings', '[]', localStorageService.getSettings()],
      ['zephyr_view_prefs', 'null', {}],
      ['zephyr_focus_sessions', '{oops', []],
    ];
    cases.forEach(([key, stored, expected]) => {
      localStorage.clear();
      localStorage.setItem(key, stored);
      const read = readBackup(JSON.stringify({ app: 'zephyr', version: 1, data: collectBackupData() }));
      expect(read.ok, `${key} ${stored}`).toBe(true);
      expect(JSON.parse(read.backup.data[key])).toEqual(expected);
    });
  });

  it('keeps a stored value it cannot make readable as it is', () => {
    const stored = '{"tasks":[{"id":"t1","title":5}],"cleared":[],"lastUpdated":1}';
    localStorage.setItem('zephyr_tasks', stored);
    expect(collectBackupData().zephyr_tasks).toBe(stored);
  });

  it('copies a readable value verbatim when another one is refused', () => {
    const tasks = '{"tasks":[{"id":"t1","title":"Write"}],"cleared":[],"lastUpdated":1}';
    localStorage.setItem('zephyr_tasks', tasks);
    localStorage.setItem('zephyr_settings', '[]');
    expect(collectBackupData().zephyr_tasks).toBe(tasks);
  });
});

describe('isValidBackup', () => {
  it('accepts our envelope and rejects anything else', () => {
    expect(isValidBackup({ app: 'zephyr', data: {} })).toBe(true);
    expect(isValidBackup({ app: 'other', data: {} })).toBe(false);
    expect(isValidBackup({ app: 'zephyr', data: null })).toBe(false);
    expect(isValidBackup({ app: 'zephyr' })).toBe(false);
    expect(isValidBackup(null)).toBe(false);
  });
});

describe('applyBackup', () => {
  it('restores our keys and ignores smuggled ones', () => {
    const restored = applyBackup({
      app: 'zephyr',
      data: { zephyr_tasks: '{"tasks":[1]}', theme: 'dark', evil: 'payload', nested: { a: 1 } },
    });

    expect(restored).toBe(2);
    expect(localStorage.getItem('zephyr_tasks')).toBe('{"tasks":[1]}');
    expect(localStorage.getItem('evil')).toBeNull();
    expect(localStorage.getItem('nested')).toBeNull();
  });

  it('keeps the last export date of this browser when an old file comes in', () => {
    localStorage.setItem('zephyr_last_backup', '2026-09-28T10:00:00.000Z');
    applyBackup({ app: 'zephyr', data: { zephyr_last_backup: '2026-01-01T10:00:00.000Z' } });
    expect(localStorage.getItem('zephyr_last_backup')).toBe('2026-09-28T10:00:00.000Z');
  });
});

describe('the running timer', () => {
  const running = JSON.stringify({ timeLeft: 600, isRunning: true, isBreak: false, lastSaved: 1 });

  it('stays out of an export', () => {
    localStorage.setItem('zephyr_timer_state', running);
    localStorage.setItem('zephyr_tasks', '{"tasks":[]}');
    expect(Object.keys(collectBackupData())).toEqual(['zephyr_tasks']);
  });

  it('is not imported, so an old file cannot finish a session that ran long ago', () => {
    const restored = applyBackup({ app: 'zephyr', data: { zephyr_timer_state: running } });
    expect(restored).toBe(0);
    expect(localStorage.getItem('zephyr_timer_state')).toBeNull();
  });

  it('still goes with "Delete my data"', () => {
    localStorage.setItem('zephyr_timer_state', running);
    wipeAllData();
    expect(localStorage.getItem('zephyr_timer_state')).toBeNull();
  });
});

describe('wipeAllData', () => {
  it('removes every key Zephyr owns and nothing else', () => {
    localStorage.setItem('zephyr_tasks', '1');
    localStorage.setItem('zephyr_notes', '1');
    localStorage.setItem('focusTimerPresets', '1');
    localStorage.setItem('gardenTheme', '1');
    localStorage.setItem('unrelated-app', 'keep me');

    localStorage.setItem('zephyr_last_backup', '1');

    expect(wipeAllData()).toBe(5);
    expect(localStorage.getItem('zephyr_last_backup')).toBeNull();
    expect(localStorage.getItem('zephyr_tasks')).toBeNull();
    expect(localStorage.getItem('gardenTheme')).toBeNull();
    expect(localStorage.getItem('unrelated-app')).toBe('keep me');
  });
});

describe('backupFileName', () => {
  it('is dated so two exports never collide in a downloads folder', () => {
    expect(backupFileName(new Date('2026-08-21T10:00:00Z'))).toBe('zephyr-backup-2026-08-21.json');
  });

  it('uses the local calendar day', () => {
    const tz = globalThis.process.env.TZ;
    globalThis.process.env.TZ = 'America/New_York';
    try {
      expect(backupFileName(new Date(2026, 9, 20, 21, 0))).toBe('zephyr-backup-2026-10-20.json');
      expect(backupFileName(new Date(2026, 9, 20, 0, 30))).toBe('zephyr-backup-2026-10-20.json');
    } finally {
      if (tz === undefined) delete globalThis.process.env.TZ; else globalThis.process.env.TZ = tz;
    }
  });
});

describe('deleteAllData', () => {
  it('counts what was stored before it goes, not what is left after', () => {
    localStorage.setItem('zephyr_tasks', '1');
    localStorage.setItem('zephyr_focus_sessions', '1');
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('unrelated-app', 'keep me');

    expect(deleteAllData()).toBe(3);
    expect(localStorage.getItem('zephyr_tasks')).toBeNull();
    expect(localStorage.getItem('unrelated-app')).toBe('keep me');
  });

  it('takes the break chime marker too, though a backup leaves it out', () => {
    localStorage.setItem('focusTimerBreakChimed', JSON.stringify({ key: 'break-1', at: 1 }));

    deleteAllData();
    expect(localStorage.getItem('focusTimerBreakChimed')).toBeNull();
  });

  it('tells the open views that everything changed', () => {
    const seen = [];
    const listen = (e) => seen.push(e.detail.key);
    window.addEventListener('zephyr:change', listen);
    deleteAllData();
    window.removeEventListener('zephyr:change', listen);
    expect(seen).toEqual([null]);
  });
});

describe('lastBackupLabel', () => {
  const now = new Date(2026, 8, 29, 14, 0);

  it('says Never without a date', () => {
    expect(lastBackupLabel(null, now)).toBe('Never');
    expect(lastBackupLabel('not a date', now)).toBe('Never');
  });

  it('counts calendar days, not 24-hour stretches', () => {
    expect(lastBackupLabel(new Date(2026, 8, 29, 9, 0).toISOString(), now)).toBe('Today');
    expect(lastBackupLabel(new Date(2026, 8, 28, 23, 50).toISOString(), now)).toBe('Yesterday');
    expect(lastBackupLabel(new Date(2026, 8, 26, 20, 0).toISOString(), now)).toBe('3 days ago');
  });

  it('keeps a day a day across the October clock change', () => {
    const after = new Date(2026, 9, 26, 0, 30);
    expect(lastBackupLabel(new Date(2026, 9, 25, 0, 30).toISOString(), after)).toBe('Yesterday');
  });

  it('moves to weeks and then months', () => {
    expect(lastBackupLabel(new Date(2026, 8, 16).toISOString(), now)).toBe('13 days ago');
    expect(lastBackupLabel(new Date(2026, 8, 15).toISOString(), now)).toBe('2 weeks ago');
    expect(lastBackupLabel(new Date(2026, 5, 1).toISOString(), now)).toBe('4 months ago');
  });

  it('treats a date ahead of the clock as today', () => {
    expect(lastBackupLabel(new Date(2026, 9, 2).toISOString(), now)).toBe('Today');
  });
});

describe('shouldAskPersist', () => {
  const now = new Date('2026-09-29T12:00:00Z');

  it('asks when it has never asked', () => {
    expect(shouldAskPersist({ persisted: false, permission: 'prompt', askedAt: null, now })).toBe(true);
    expect(shouldAskPersist({ persisted: false, askedAt: 'garbage', now })).toBe(true);
  });

  it('does not ask when the storage is already kept or the answer was no', () => {
    expect(shouldAskPersist({ persisted: true, askedAt: null, now })).toBe(false);
    expect(shouldAskPersist({ persisted: false, permission: 'denied', askedAt: null, now })).toBe(false);
  });

  it('asks again only after a month', () => {
    expect(shouldAskPersist({ persisted: false, askedAt: '2026-09-10T12:00:00Z', now })).toBe(false);
    expect(shouldAskPersist({ persisted: false, askedAt: '2026-08-30T12:00:00Z', now })).toBe(true);
  });
});

describe('requestPersistentStorage', () => {
  const fakeStorage = ({ persisted = false, grant = true } = {}) => {
    const calls = { persist: 0 };
    return {
      calls,
      persisted: async () => persisted,
      persist: async () => {
        calls.persist += 1;
        return grant;
      },
    };
  };

  beforeEach(() => resetPersistRequest());

  it('asks once, remembers it, and does not ask again this month', async () => {
    const storage = fakeStorage();
    expect(await requestPersistentStorage({ storage, now: new Date('2026-09-29T12:00:00Z') })).toBe(true);
    expect(localStorage.getItem('zephyr_storage_persist_asked')).toBe('2026-09-29T12:00:00.000Z');

    resetPersistRequest();
    expect(await requestPersistentStorage({ storage, now: new Date('2026-10-05T12:00:00Z') })).toBe(false);
    expect(storage.calls.persist).toBe(1);
  });

  it('asks only once however often the page calls it', async () => {
    const storage = fakeStorage();
    await Promise.all([requestPersistentStorage({ storage }), requestPersistentStorage({ storage })]);
    expect(storage.calls.persist).toBe(1);
  });

  it('does not ask when the storage is already kept or the answer was no', async () => {
    const kept = fakeStorage({ persisted: true });
    expect(await requestPersistentStorage({ storage: kept })).toBe(true);
    expect(kept.calls.persist).toBe(0);

    resetPersistRequest();
    const storage = fakeStorage();
    const permissions = { query: async () => ({ state: 'denied' }) };
    expect(await requestPersistentStorage({ storage, permissions })).toBe(false);
    expect(storage.calls.persist).toBe(0);
  });

  it('does nothing where the browser has no storage manager', async () => {
    expect(await requestPersistentStorage({ storage: undefined })).toBe(false);
  });
});

const T = (id, extra = {}) => ({ id, title: id, completed: false, createdAt: '2026-10-01T08:00:00.000Z', ...extra });
const record = (tasks, cleared) => JSON.stringify(cleared ? { tasks, cleared, lastUpdated: 1 } : { tasks, lastUpdated: 1 });
const file = (data) => ({ app: 'zephyr', version: 1, data });
const stored = () => JSON.parse(localStorage.getItem('zephyr_tasks'));
const snapshot = () => {
  const all = {};
  for (let i = 0; i < localStorage.length; i += 1) all[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
  return all;
};

describe('readBackup', () => {
  it('refuses a file whose notifications are not a list of records', () => {
    ['{broken', '{}', '"text"', '[null]', '[1, 2]', '[{"id":"n1"}, "x"]', ['n1']].forEach((notifications) =>
      expect(readBackup(JSON.stringify(file({ zephyr_notifications: notifications })))).toEqual({
        ok: false,
        reason: 'unreadable',
      })
    );
  });

  it('accepts a file whose notifications are a list of records', () => {
    ['[]', '[{"id":"n1","title":"Task due today"}]'].forEach((notifications) =>
      expect(readBackup(JSON.stringify(file({ zephyr_notifications: notifications }))).ok).toBe(true)
    );
  });

  it('accepts an export of this app', () => {
    const text = JSON.stringify(file({ zephyr_tasks: record([T('a')]), zephyr_focus_sessions: '[]' }));
    expect(readBackup(text)).toEqual({ ok: true, backup: JSON.parse(text) });
  });

  it('refuses text that is not JSON, a foreign file, and a file whose tasks cannot be read', () => {
    expect(readBackup('{oops')).toEqual({ ok: false, reason: 'unreadable' });
    expect(readBackup(JSON.stringify({ app: 'other', data: {} }))).toEqual({ ok: false, reason: 'foreign' });
    [
      { zephyr_tasks: '{broken' },
      { zephyr_tasks: JSON.stringify({ tasks: 'nope' }) },
      { zephyr_tasks: JSON.stringify({ tasks: [{ title: 'no id' }] }) },
      { zephyr_tasks: { tasks: [] } },
      { zephyr_focus_sessions: '{"not":"a list"}' },
      { zephyr_focus_sessions: '[1, 2]' },
    ].forEach((data) => expect(readBackup(JSON.stringify(file(data)))).toEqual({ ok: false, reason: 'unreadable' }));
  });

  it('refuses a backup from a newer version and still reads version 1 or none', () => {
    const tasks = JSON.stringify({ tasks: [{ id: 'a', title: 'a', completed: false }], lastUpdated: 1 });
    expect(readBackup(JSON.stringify({ app: 'zephyr', version: 99, data: { zephyr_tasks: tasks } })))
      .toEqual({ ok: false, reason: 'unreadable' });
    expect(readBackup(JSON.stringify({ app: 'zephyr', version: 1, data: { zephyr_tasks: tasks } })).ok).toBe(true);
    expect(readBackup(JSON.stringify({ app: 'zephyr', data: { zephyr_tasks: tasks } })).ok).toBe(true);
  });

  it('refuses a backup from the version right after this one as unreadable', () => {
    const tasks = record([T('a')]);
    expect(readBackup(JSON.stringify({ app: 'zephyr', version: BACKUP_VERSION + 1, data: { zephyr_tasks: tasks } })))
      .toEqual({ ok: false, reason: 'unreadable' });
    expect(readBackup(JSON.stringify({ app: 'zephyr', version: BACKUP_VERSION, data: { zephyr_tasks: tasks } })).ok).toBe(true);
  });

  it('refuses a file whose version is present but not a whole number', () => {
    const tasks = record([T('a')]);
    ['2', null, 1.5, true, { major: 1 }, [1]].forEach((version) =>
      expect(readBackup(JSON.stringify({ app: 'zephyr', version, data: { zephyr_tasks: tasks } })))
        .toEqual({ ok: false, reason: 'unreadable' })
    );
  });

  it('refuses a file whose version is a whole number below 1', () => {
    const tasks = record([T('a')]);
    [0, -1].forEach((version) =>
      expect(readBackup(JSON.stringify({ app: 'zephyr', version, data: { zephyr_tasks: tasks } })))
        .toEqual({ ok: false, reason: 'unreadable' })
    );
  });

  it('reads a file with no version as version 1 with all its tasks', () => {
    const result = readBackup(JSON.stringify({ app: 'zephyr', data: { zephyr_tasks: record([T('a'), T('b')]) } }));
    expect(result.ok).toBe(true);
    expect(result.backup.version).toBe(1);
    expect(JSON.parse(result.backup.data.zephyr_tasks).tasks.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('imports a file in the first export format in full', () => {
    const tasks = [
      { id: '1696150800000', title: 'Water the ferns', createdAt: '2023-10-01T09:00:00.000Z', completed: false, priority: 'medium' },
      { id: '1696154400000', title: 'Book a dentist visit', createdAt: '2023-10-01T10:00:00.000Z', completed: false, priority: 'medium' },
      {
        id: '1696158000000', title: 'Return library books', createdAt: '2023-10-01T11:00:00.000Z', completed: true,
        priority: 'medium', completedAt: '2023-10-02T08:00:00.000Z',
      },
      { id: '1696161600000', title: 'Sketch the garden plan', createdAt: '2023-10-01T12:00:00.000Z', completed: false, priority: 'medium' },
    ];
    const first = {
      app: 'zephyr',
      version: 1,
      exportedAt: '2023-10-02T09:00:00.000Z',
      data: {
        zephyr_tasks: JSON.stringify({ tasks, lastUpdated: 1696237200000 }),
        zephyr_notes: JSON.stringify([{ id: 'n1', content: 'Seed list' }]),
        zephyr_journal_entries: JSON.stringify([{ id: 'j1', text: 'Quiet morning' }]),
        zephyr_task_folders: JSON.stringify([{ id: 'f1', name: 'Home' }]),
        zephyr_calendar_events: JSON.stringify([{ id: 'e1', title: 'Market day' }]),
        zephyr_wellness: JSON.stringify({ water: 3 }),
        focusTimerPresets: JSON.stringify([{ id: 'pomodoro', name: 'Pomodoro', workTime: 25, shortBreak: 5, longBreak: 15 }]),
        selectedFocusPreset: 'pomodoro',
        theme: 'dark',
      },
    };
    const { version, ...unversioned } = first;
    expect(version).toBe(1);
    const titles = () => stored().tasks.map((t) => t.title);
    [first, unversioned].forEach((shape) => {
      const result = readBackup(JSON.stringify(shape));
      expect(result.ok).toBe(true);

      localStorage.clear();
      applyBackup(result.backup);
      expect(titles()).toEqual(tasks.map((t) => t.title));

      localStorage.clear();
      mergeBackup(result.backup);
      expect(titles()).toEqual(tasks.map((t) => t.title));
    });
  });

  it('refuses a file whose settings are not an object', () => {
    ['null', '[]', '5', '{broken', { autoStartBreaks: true }].forEach((settings) =>
      expect(readBackup(JSON.stringify(file({ zephyr_settings: settings })))).toEqual({ ok: false, reason: 'unreadable' })
    );
    expect(readBackup(JSON.stringify(file({ zephyr_settings: JSON.stringify({ autoStartBreaks: true }) }))).ok).toBe(true);
  });

  it('refuses a file whose view preferences are not an object', () => {
    ['null', '[]', '5', '{broken', { taskView: 'today' }].forEach((prefs) =>
      expect(readBackup(JSON.stringify(file({ zephyr_view_prefs: prefs })))).toEqual({ ok: false, reason: 'unreadable' })
    );
    expect(readBackup(JSON.stringify(file({ zephyr_view_prefs: JSON.stringify({ taskView: 'today' }) }))).ok).toBe(true);
  });

  it('refuses a file with a focus preset whose name is not text', () => {
    const presets = (name) => JSON.stringify([{ id: 'custom-1', name, workTime: 30, shortBreak: 5, longBreak: 15 }]);
    [{ text: 'Deep' }, ['Deep', {}]].forEach((name) =>
      expect(readBackup(JSON.stringify(file({ focusTimerPresets: presets(name) })))).toEqual({ ok: false, reason: 'unreadable' })
    );
    [presets('Deep'), JSON.stringify([{ id: 'pomodoro', workTime: 30 }])].forEach((value) =>
      expect(readBackup(JSON.stringify(file({ focusTimerPresets: value }))).ok).toBe(true)
    );
  });

  it('refuses a task whose tags are not a list of text or whose title is not text', () => {
    [
      T('a', { tags: 'work' }),
      T('a', { tags: { work: true } }),
      T('a', { tags: [5] }),
      T('a', { title: { text: 'A' } }),
      T('a', { title: 5 }),
    ].forEach((task) =>
      expect(readBackup(JSON.stringify(file({ zephyr_tasks: record([task]) })))).toEqual({ ok: false, reason: 'unreadable' })
    );
    [T('a'), T('a', { tags: [] }), T('a', { tags: ['work'] }), T('a', { tags: null })].forEach((task) =>
      expect(readBackup(JSON.stringify(file({ zephyr_tasks: record([task]) }))).ok).toBe(true)
    );
  });

  it('refuses a task whose description is not text', () => {
    [T('a', { description: 5 }), T('a', { description: { text: 'B' } })].forEach((task) =>
      expect(readBackup(JSON.stringify(file({ zephyr_tasks: record([task]) })))).toEqual({ ok: false, reason: 'unreadable' })
    );
    [T('a', { description: '' }), T('a', { description: 'B' }), T('a', { description: null })].forEach((task) =>
      expect(readBackup(JSON.stringify(file({ zephyr_tasks: record([task]) }))).ok).toBe(true)
    );
  });

  it('refuses a session whose task title is not text', () => {
    const session = (task) => JSON.stringify([{ date: '2026-10-01T08:00:00.000Z', duration: 1500, type: 'work', task }]);
    [{ id: 'a', title: { text: 'A' } }, { title: ['A', {}] }].forEach((task) =>
      expect(readBackup(JSON.stringify(file({ zephyr_focus_sessions: session(task) })))).toEqual({ ok: false, reason: 'unreadable' })
    );
    [null, undefined, 'A', { id: 'a', title: 'A' }, { id: null, title: null }].forEach((task) =>
      expect(readBackup(JSON.stringify(file({ zephyr_focus_sessions: session(task) }))).ok).toBe(true)
    );
  });

  it('refuses a last session whose task title is not text', () => {
    const last = (task) => JSON.stringify({ presetId: 'pomodoro', duration: 1500, task, completedAt: '2026-10-01T08:00:00.000Z' });
    [{ id: 'a', title: { text: 'A' } }, { id: null, title: 5 }].forEach((task) =>
      expect(readBackup(JSON.stringify(file({ zephyr_last_focus_session: last(task) })))).toEqual({ ok: false, reason: 'unreadable' })
    );
    [last(null), last({ id: 'a', title: 'A' }), 'null'].forEach((value) =>
      expect(readBackup(JSON.stringify(file({ zephyr_last_focus_session: value }))).ok).toBe(true)
    );
  });
});

describe('splitFileName', () => {
  it('keeps the end of the name whole, from the nearest separator, and hands the rest to the part that may be cut', () => {
    expect(splitFileName('zephyr-backup-2026-10-20-from-the-old-laptop (2).json')).toEqual({
      head: 'zephyr-backup-2026-10-20-from-the-old-',
      tail: 'laptop (2).json',
    });
    expect(splitFileName('zephyr-backup-2026-10-20.json')).toEqual({ head: 'zephyr-backup-', tail: '2026-10-20.json' });
    expect(splitFileName(`a-${'b'.repeat(30)}.json`)).toEqual({ head: `a-${'b'.repeat(23)}`, tail: 'bbbbbbb.json' });
    expect(splitFileName('short.json')).toEqual({ head: '', tail: 'short.json' });
    expect(splitFileName('exactly-12ch', 12)).toEqual({ head: '', tail: 'exactly-12ch' });
  });
});

describe('mergeSummary', () => {
  it('names only what the file brought, in the singular or plural', () => {
    expect(mergeSummary({ added: 1, updated: 1, sessions: 0 })).toBe('1 new task, 1 updated.');
    expect(mergeSummary({ added: 2, updated: 0, sessions: 3 })).toBe('2 new tasks, 3 new sessions.');
    expect(mergeSummary({ added: 0, updated: 1, sessions: 0 })).toBe('1 task updated.');
    expect(mergeSummary({ added: 0, updated: 4, sessions: 1 })).toBe('4 tasks updated, 1 new session.');
    expect(mergeSummary({ added: 0, updated: 0, sessions: 0 })).toBe('Nothing new in the file.');
    expect(mergeSummary({ added: 0, updated: 0, removed: 1, sessions: 0 })).toBe('1 task removed.');
    expect(mergeSummary({ added: 0, updated: 0, removed: 2, sessions: 1 })).toBe('2 tasks removed, 1 new session.');
    expect(mergeSummary({ added: 1, updated: 0, removed: 1, sessions: 0 })).toBe('1 new task, 1 removed.');
    expect(mergeSummary({ added: 2, updated: 0, removed: 3, sessions: 0 })).toBe('2 new tasks, 3 removed.');
    expect(mergeSummary({ added: 0, updated: 1, removed: 1, sessions: 0 })).toBe('1 task updated, 1 removed.');
    expect(mergeSummary({ added: 1, updated: 2, removed: 2, sessions: 2 })).toBe('1 new task, 2 updated, 2 removed, 2 new sessions.');
    expect(mergeSummary({ added: 0, updated: 0, removed: 0, sessions: 0 })).toBe('Nothing new in the file.');
    expect(mergeSummary({ added: 0, updated: 0, removed: 0, sessions: 0, presets: 2 })).toBe('2 new presets.');
  });
});

describe('restoreSummary', () => {
  it('names the tasks and sessions a Replace put in place, zeros left out', () => {
    expect(restoreSummary({ tasks: 2, sessions: 1 })).toBe('2 tasks, 1 session.');
    expect(restoreSummary({ tasks: 1, sessions: 0 })).toBe('1 task.');
    expect(restoreSummary({ tasks: 0, sessions: 3 })).toBe('3 sessions.');
    expect(restoreSummary({ tasks: 0, sessions: 0 })).toBe('No tasks or sessions in the file.');
  });
});

describe('backupCounts', () => {
  it('counts tasks and sessions, and reads missing or damaged values as none', () => {
    expect(backupCounts({ zephyr_tasks: record([T('a'), T('b')]), zephyr_focus_sessions: '[{},{},{}]' }))
      .toEqual({ tasks: 2, sessions: 3 });
    expect(backupCounts({})).toEqual({ tasks: 0, sessions: 0 });
    expect(backupCounts({ zephyr_focus_sessions: '{bad' })).toEqual({ tasks: 0, sessions: 0 });
  });

  it('counts only the stored entries that are sessions, as the pages do', () => {
    expect(backupCounts({ zephyr_focus_sessions: '[null, {}, 5, "work", [], {}]' })).toEqual({ tasks: 0, sessions: 2 });
  });
});

describe('mergeTaskRecords', () => {
  const none = { tasks: [], cleared: [] };

  it('adds the tasks this device does not have, after its own', () => {
    const merged = mergeTaskRecords({ tasks: [T('a')], cleared: [] }, { tasks: [T('b'), T('c')], cleared: [] });
    expect(merged.tasks.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect([merged.added, merged.updated]).toEqual([2, 0]);
  });

  it("keeps the newer copy when both sides have an id, in this device's place", () => {
    const mine = { tasks: [T('a', { title: 'old', updatedAt: '2026-10-02T08:00:00.000Z' }), T('b')], cleared: [] };
    const theirs = { tasks: [T('a', { title: 'new', updatedAt: '2026-10-03T08:00:00.000Z' })], cleared: [] };
    const merged = mergeTaskRecords(mine, theirs);
    expect(merged.tasks.map((t) => [t.id, t.title])).toEqual([['a', 'new'], ['b', 'b']]);
    expect([merged.added, merged.updated]).toEqual([0, 1]);

    const back = mergeTaskRecords(theirs, mine);
    expect(back.tasks.map((t) => t.title)).toEqual(['new', 'b']);
    expect([back.added, back.updated]).toEqual([1, 0]);
  });

  it('uses the time a task was finished when it was never edited', () => {
    const mine = { tasks: [T('a')], cleared: [] };
    const theirs = { tasks: [T('a', { completed: true, completedAt: '2026-10-05T08:00:00.000Z' })], cleared: [] };
    expect(mergeTaskRecords(mine, theirs).tasks[0].completed).toBe(true);
  });

  it("keeps this device's copy on a tie", () => {
    const merged = mergeTaskRecords({ tasks: [T('a', { title: 'mine' })], cleared: [] }, { tasks: [T('a', { title: 'theirs' })], cleared: [] });
    expect(merged.tasks[0].title).toBe('mine');
    expect(merged.updated).toBe(0);
  });

  it('takes one copy of an id the file holds twice, the newer one', () => {
    const theirs = {
      tasks: [T('a', { title: 'older' }), T('a', { title: 'newer', updatedAt: '2026-10-09T08:00:00.000Z' })],
      cleared: [],
    };
    const merged = mergeTaskRecords(none, theirs);
    expect(merged.tasks.map((t) => t.title)).toEqual(['newer']);
    expect(merged.added).toBe(1);
  });

  it('leaves two local tasks that share an id both in place', () => {
    const merged = mergeTaskRecords({ tasks: [T('a', { title: 'one' }), T('a', { title: 'two' })], cleared: [] }, none);
    expect(merged.tasks.map((t) => t.title)).toEqual(['one', 'two']);
  });

  it('keeps both, unchanged, when the second of two local tasks with one id is newer', () => {
    const mine = {
      tasks: [T('a', { title: 'one' }), T('a', { title: 'two', updatedAt: '2026-10-09T08:00:00.000Z' }), T('b')],
      cleared: [],
    };
    const theirs = { tasks: [T('a', { title: 'theirs', updatedAt: '2026-10-10T08:00:00.000Z' })], cleared: [] };
    const merged = mergeTaskRecords(mine, theirs);
    expect(merged.tasks.map((t) => t.title)).toEqual(['one', 'two', 'b']);
    expect([merged.added, merged.updated]).toEqual([0, 0]);
  });

  it('does not list a task as cleared while local tasks with its id stay in the list', () => {
    const mine = { tasks: [T('a', { title: 'one', completed: true, completedAt: '2026-10-04T08:00:00.000Z' }), T('a', { title: 'two' })], cleared: [] };
    const theirs = { tasks: [], cleared: [{ id: 'a', completedAt: '2026-10-04T08:00:00.000Z', clearedAt: '2026-10-09T08:00:00.000Z' }] };
    const merged = mergeTaskRecords(mine, theirs);
    expect(merged.tasks.map((t) => t.title)).toEqual(['one', 'two']);
    expect(merged.cleared).toEqual([]);
  });

  it('leaves a stored task that is null in place', () => {
    const merged = mergeTaskRecords({ tasks: [null, T('a')], cleared: [] }, none);
    expect(merged.tasks).toEqual([null, T('a')]);
    expect([merged.added, merged.updated]).toEqual([0, 0]);
  });

  it('weighs a cleared task by when it was cleared', () => {
    const cleared = { id: 'a', completedAt: '2026-10-04T08:00:00.000Z', clearedAt: '2026-10-05T08:00:00.000Z' };
    const olderCopy = T('a', { completed: true, completedAt: '2026-10-04T08:00:00.000Z' });
    const stays = mergeTaskRecords({ tasks: [], cleared: [cleared] }, { tasks: [olderCopy], cleared: [] });
    expect(stays.tasks).toEqual([]);
    expect(stays.cleared).toEqual([cleared]);

    const reopened = T('a', { updatedAt: '2026-10-06T08:00:00.000Z' });
    const back = mergeTaskRecords({ tasks: [], cleared: [cleared] }, { tasks: [reopened], cleared: [] });
    expect(back.tasks).toEqual([reopened]);
    expect(back.cleared).toEqual([]);
  });

  it('counts a task cleared in the file as removed, not updated', () => {
    const mine = { tasks: [{ id: 'a', title: 'a', completed: false, createdAt: '2026-10-01T08:00:00.000Z' }], cleared: [] };
    const theirs = { tasks: [], cleared: [{ id: 'a', completedAt: '2026-10-02T08:00:00.000Z', clearedAt: '2026-10-03T08:00:00.000Z' }] };
    const merged = mergeTaskRecords(mine, theirs);
    expect(merged.tasks).toEqual([]);
    expect(merged.updated).toBe(0);
    expect(merged.removed).toBe(1);
    expect(mergeSummary({ added: 0, updated: 0, removed: 1, sessions: 0 })).toBe('1 task removed.');
  });

  it('brings over the cleared tasks of the other device once', () => {
    const entry = { id: 'z', completedAt: '2026-10-04T08:00:00.000Z', clearedAt: '2026-10-05T08:00:00.000Z' };
    const other = { id: 'y', completedAt: null, clearedAt: '2026-10-06T08:00:00.000Z' };
    const merged = mergeTaskRecords({ tasks: [], cleared: [entry] }, { tasks: [], cleared: [entry, other] });
    expect(merged.cleared.map((c) => c.id)).toEqual(['z', 'y']);
  });
});

describe('mergeSessions', () => {
  it('adds the sessions this device lacks, by id or by start time, oldest first', () => {
    const mine = [{ id: 's1', date: '2026-10-02T08:00:00.000Z' }, { date: '2026-10-03T08:00:00.000Z' }];
    const theirs = [
      { id: 's1', date: '2026-10-02T08:00:00.000Z' },
      { date: '2026-10-03T08:00:00.000Z' },
      { id: 's0', date: '2026-10-01T08:00:00.000Z' },
    ];
    const merged = mergeSessions(mine, theirs);
    expect(merged.added).toBe(1);
    expect(merged.sessions.map((s) => s.id ?? s.date)).toEqual(['s0', 's1', '2026-10-03T08:00:00.000Z']);
  });

  it('matches a session with neither id nor start time by its content', () => {
    const merged = mergeSessions([{ duration: 1500 }, null], [{ duration: 1500 }, { duration: 300 }]);
    expect(merged.added).toBe(1);
    expect(mergeSessions(merged.sessions, [{ duration: 300 }]).added).toBe(0);
  });

  it.each([
    ['with an id', { id: 's9', date: '2026-10-04T08:00:00.000Z', duration: 1500, type: 'work' }],
    ['without an id', { date: '2026-10-04T08:00:00.000Z', duration: 1500, type: 'work' }],
  ])('adds a session the file holds twice, %s, once to an empty log', (_label, session) => {
    expect(mergeBackup(file({ zephyr_focus_sessions: JSON.stringify([session, { ...session }]) })).sessions).toBe(1);
    expect(JSON.parse(localStorage.getItem('zephyr_focus_sessions'))).toEqual([session]);
    const other = { date: '2026-10-05T08:00:00.000Z', duration: 300, type: 'work' };
    expect(mergeSessions([], [session, other, { ...session }])).toMatchObject({ added: 2, sessions: [session, other] });
  });
});

describe('Replace and Merge', () => {
  const mine = () => {
    localStorage.setItem('zephyr_tasks', record([T('a', { title: 'mine' }), T('b')]));
    localStorage.setItem('zephyr_focus_sessions', JSON.stringify([{ id: 's1', date: '2026-10-02T08:00:00.000Z' }]));
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('zephyr_settings', '{"workDuration":50}');
  };
  const theirs = file({
    zephyr_tasks: record([T('a', { title: 'theirs', updatedAt: '2026-10-08T08:00:00.000Z' }), T('c')]),
    zephyr_focus_sessions: JSON.stringify([{ id: 's2', date: '2026-10-03T08:00:00.000Z' }]),
    theme: 'light',
    zephyr_settings: '{"workDuration":25}',
    focusTimerPresets: '[{"id":"custom-1"}]',
  });

  it('Replace puts the file in place of the list, settings included', () => {
    mine();
    applyBackup(theirs);
    expect(stored().tasks.map((t) => t.id)).toEqual(['a', 'c']);
    expect(localStorage.getItem('theme')).toBe('light');
    expect(localStorage.getItem('zephyr_settings')).toBe('{"workDuration":25}');
  });

  it('Replace takes out what the file does not have, and keeps what describes this browser', () => {
    mine();
    localStorage.setItem('zephyr_timer_state', '{"isRunning":true}');
    localStorage.setItem('zephyr_last_backup', '2026-10-01T08:00:00.000Z');
    applyBackup(file({ zephyr_tasks: record([T('c')]) }));
    expect(stored().tasks.map((t) => t.id)).toEqual(['c']);
    expect(localStorage.getItem('zephyr_focus_sessions')).toBeNull();
    expect(localStorage.getItem('zephyr_settings')).toBeNull();
    expect(localStorage.getItem('theme')).toBeNull();
    expect(localStorage.getItem('zephyr_timer_state')).toBe('{"isRunning":true}');
    expect(localStorage.getItem('zephyr_last_backup')).toBe('2026-10-01T08:00:00.000Z');
  });

  it("Merge adds and updates tasks and sessions but keeps this device's settings", () => {
    mine();
    expect(mergeBackup(theirs)).toEqual({ added: 1, updated: 1, removed: 0, sessions: 1, presets: 1 });
    expect(stored().tasks.map((t) => [t.id, t.title])).toEqual([['a', 'theirs'], ['b', 'b'], ['c', 'c']]);
    expect(localStorageService.getFocusSessions().map((s) => s.id)).toEqual(['s1', 's2']);
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(localStorage.getItem('zephyr_settings')).toBe('{"workDuration":50}');
    // A key this device never wrote is taken from the file.
    expect(localStorage.getItem('focusTimerPresets')).toBe('[{"id":"custom-1"}]');
  });

  it('Merge takes out a task the file cleared after its last change here, and counts it as removed', () => {
    mine();
    const entry = { id: 'b', completedAt: '2026-10-02T08:00:00.000Z', clearedAt: '2026-10-03T08:00:00.000Z' };
    expect(mergeBackup(file({ zephyr_tasks: record([], [entry]) }))).toEqual({ added: 0, updated: 0, removed: 1, sessions: 0, presets: 0 });
    expect(stored().tasks.map((t) => [t.id, t.title])).toEqual([['a', 'mine']]);
    expect(stored().cleared).toEqual([entry]);
  });

  it('Merge twice changes nothing the second time', () => {
    mine();
    mergeBackup(theirs);
    const sessions = localStorage.getItem('zephyr_focus_sessions');
    const tasks = stored().tasks;
    expect(mergeBackup(theirs)).toEqual({ added: 0, updated: 0, removed: 0, sessions: 0, presets: 0 });
    expect(stored().tasks).toEqual(tasks);
    expect(localStorage.getItem('zephyr_focus_sessions')).toBe(sessions);
  });

  it("Merge brings the file's own presets and leaves the ones here as they are", () => {
    const here = [{ id: 'pomodoro', workTime: 3000 }, { id: 'custom-1', name: 'Mine' }];
    localStorage.setItem('focusTimerPresets', JSON.stringify(here));
    const presets = JSON.stringify([{ id: 'pomodoro', workTime: 60 }, { id: 'short', workTime: 60 }, { id: 'custom-1', name: 'Theirs' }, { id: 'custom-2', name: 'New' }]);
    expect(mergeBackup(file({ focusTimerPresets: presets })).presets).toBe(1);
    expect(JSON.parse(localStorage.getItem('focusTimerPresets'))).toEqual([...here, { id: 'custom-2', name: 'New' }]);
    expect(mergeBackup(file({ focusTimerPresets: presets })).presets).toBe(0);
  });

  it('Merge leaves a stored preset list that does not read alone', () => {
    localStorage.setItem('focusTimerPresets', '[{"id":');
    mergeBackup(file({ focusTimerPresets: '[{"id":"custom-2"}]' }));
    expect(localStorage.getItem('focusTimerPresets')).toBe('[{"id":');
  });

  it('Merge keeps the later streak and the later last session', () => {
    localStorage.setItem('zephyr_focus_streak', '{"count":3,"lastDate":"2026-10-05"}');
    localStorage.setItem('zephyr_last_focus_session', '{"completedAt":"2026-10-09T08:00:00.000Z"}');
    mergeBackup(file({
      zephyr_focus_streak: '{"count":9,"lastDate":"2026-10-07"}',
      zephyr_last_focus_session: '{"completedAt":"2026-10-01T08:00:00.000Z"}',
    }));
    expect(localStorage.getItem('zephyr_focus_streak')).toBe('{"count":9,"lastDate":"2026-10-07"}');
    expect(localStorage.getItem('zephyr_last_focus_session')).toBe('{"completedAt":"2026-10-09T08:00:00.000Z"}');
  });

  it('Merge breaks a streak tie on the same day by the longer count', () => {
    localStorage.setItem('zephyr_focus_streak', '{"count":3,"lastDate":"2026-10-07"}');
    mergeBackup(file({ zephyr_focus_streak: '{"count":5,"lastDate":"2026-10-07"}' }));
    expect(localStorage.getItem('zephyr_focus_streak')).toBe('{"count":5,"lastDate":"2026-10-07"}');
    mergeBackup(file({ zephyr_focus_streak: '{"count":2,"lastDate":"2026-10-07"}' }));
    expect(localStorage.getItem('zephyr_focus_streak')).toBe('{"count":5,"lastDate":"2026-10-07"}');
  });

  it('Merge writes nothing when the browser refuses one of its writes', () => {
    mine();
    const before = snapshot();
    const setItem = Storage.prototype.setItem;
    let calls = 0;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function failing(key, value) {
      calls += 1;
      if (calls === 2) throw new Error('QuotaExceededError');
      return setItem.call(this, key, value);
    });
    try {
      expect(() => mergeBackup(theirs)).toThrow('QuotaExceededError');
    } finally {
      spy.mockRestore();
    }
    expect(snapshot()).toEqual(before);
  });

  it('Replace writes nothing when the browser refuses one of its writes', () => {
    mine();
    const before = snapshot();
    // A key this device does not have goes first, so it has to be taken out again.
    const replacing = file({
      focusTimerPresets: '[{"id":"custom-1"}]',
      zephyr_tasks: record([T('c')]),
      theme: 'light',
      zephyr_settings: '{"workDuration":25}',
    });
    const setItem = Storage.prototype.setItem;
    let calls = 0;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function failing(key, value) {
      calls += 1;
      if (calls === 4) throw new Error('QuotaExceededError');
      return setItem.call(this, key, value);
    });
    try {
      expect(() => applyBackup(replacing)).toThrow('QuotaExceededError');
    } finally {
      spy.mockRestore();
    }
    expect(snapshot()).toEqual(before);
  });

  it('Replace puts back a value it shrank when a later write takes the room it freed', () => {
    localStorage.setItem('zephyr_settings', JSON.stringify({ workDuration: 50, note: 'x'.repeat(400) }));
    const before = snapshot();
    const size = (all) => Object.entries(all).reduce((n, [key, value]) => n + key.length + value.length, 0);
    const quota = size(before) + 100;
    const setItem = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function full(key, value) {
      if (size({ ...snapshot(), [key]: String(value) }) > quota) throw new Error('QuotaExceededError');
      return setItem.call(this, key, value);
    });
    // The settings shrink, the theme fills the room they freed, and the presets do not fit.
    const replacing = file({
      zephyr_settings: '{"workDuration":25}',
      theme: 'y'.repeat(380),
      focusTimerPresets: 'z'.repeat(500),
    });
    try {
      expect(() => applyBackup(replacing)).toThrow('QuotaExceededError');
    } finally {
      spy.mockRestore();
    }
    expect(snapshot()).toEqual(before);
  });

  it('Merge leaves out the keys that describe a browser, like Replace', () => {
    mergeBackup(file({ zephyr_timer_state: '{"isRunning":true}', zephyr_last_backup: '2026-01-01T00:00:00.000Z' }));
    expect(localStorage.getItem('zephyr_timer_state')).toBeNull();
    expect(localStorage.getItem('zephyr_last_backup')).toBeNull();
  });

  it('Merge keeps the tasks cleared on this device in the Done count', () => {
    localStorage.setItem('zephyr_tasks', record([], [{ id: 'x', completedAt: '2026-10-04T08:00:00.000Z', clearedAt: '2026-10-04T09:00:00.000Z' }]));
    mergeBackup(file({ zephyr_tasks: record([T('y', { completed: true, completedAt: '2026-10-05T08:00:00.000Z' })]) }));
    expect(localStorageService.getClearedTasks().map((c) => c.id)).toEqual(['x']);
    expect(localStorageService.getTasks().map((t) => t.id)).toEqual(['y']);
  });

  it('a damaged file is refused and nothing on this device changes', () => {
    mine();
    const before = snapshot();
    const result = readBackup(JSON.stringify(file({ zephyr_tasks: '{"tasks":[{"title":"no id"}]}', theme: 'light' })));
    expect(result.ok).toBe(false);
    expect(snapshot()).toEqual(before);
  });
});

describe('backup edges', () => {
  it('moves a tail of exactly the longest length to its separator', () => {
    expect(splitFileName(`a-${'x'.repeat(15)}.json`)).toEqual({ head: 'a-', tail: `${'x'.repeat(15)}.json` });
  });

  it('matches sessions without an id by their start time', () => {
    const date = '2026-10-01T08:00:00.000Z';
    const merged = mergeSessions([{ date, duration: 1500 }], [{ date, duration: 1500, type: 'work' }]);
    expect(merged.added).toBe(0);
  });

  it('Merge takes the last session from the file when this device has none', () => {
    mergeBackup(file({ zephyr_last_focus_session: '{"completedAt":"2026-10-01T08:00:00.000Z"}' }));
    expect(localStorage.getItem('zephyr_last_focus_session')).toBe('{"completedAt":"2026-10-01T08:00:00.000Z"}');
  });

  it('calls sixty days two months', () => {
    const now = new Date(2026, 8, 29, 12, 0);
    expect(lastBackupLabel(new Date(2026, 6, 31, 12, 0).toISOString(), now)).toBe('2 months ago');
  });

  it('gives every caller of one visit the same answer', async () => {
    resetPersistRequest();
    const storage = { persisted: async () => false, persist: async () => true };
    const answers = await Promise.all([requestPersistentStorage({ storage }), requestPersistentStorage({ storage })]);
    expect(answers).toEqual([true, true]);
    resetPersistRequest();
  });

  it('records when the backup was exported', () => {
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      downloadBackup();
    } finally {
      Object.assign(URL, { createObjectURL, revokeObjectURL });
      click.mockRestore();
    }
    expect(localStorage.getItem('zephyr_last_backup')).not.toBeNull();
  });
});
