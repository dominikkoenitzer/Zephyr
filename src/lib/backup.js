// Backup file handling, shared by the Settings page and the ⌘K palette.
// A backup is every Zephyr-owned localStorage key, verbatim, wrapped in a
// small envelope so a foreign JSON file can be rejected before it overwrites
// anything.

import { keepQuickDraft } from './quickDraft';
import { DEFAULT_PRESETS } from '../components/FocusTimer/presets';
import { PRESETS_KEY, readPresets } from '../services/focusTimer';
import {
  DEVICE_KEYS, EXTRA_BACKUP_KEYS, STORAGE_KEYS, isBackupKey, isSession, localStorageService, keepDamagedData, readTaskRecord, setAsideDamaged,
} from '../services/localStorage';
import { NOTIFICATIONS_KEY, isNotificationList, notificationService } from '../services/notificationService';
import { EDITABLE_PRESET_FIELDS } from './presets';

// Which keys a backup carries is decided next to STORAGE_KEYS, because the
// storage size in Settings counts the same keys and localStorage.js cannot
// import this file back.
export { EXTRA_BACKUP_KEYS, DEVICE_KEYS, isBackupKey };

export const BACKUP_VERSION = 1;

// How the app reads each value the import checks whole.
const appReaders = {
  [STORAGE_KEYS.TASKS]: () => ({ ...readTaskRecord(localStorage.getItem(STORAGE_KEYS.TASKS)), tasks: localStorageService.getTasks() }),
  [NOTIFICATIONS_KEY]: () => notificationService.readStored(),
  [STORAGE_KEYS.FOCUS_SESSIONS]: () => localStorageService.getFocusSessions(),
  [STORAGE_KEYS.FOCUS_STREAK]: () => localStorageService.getFocusStreak(),
  [STORAGE_KEYS.SETTINGS]: () => localStorageService.getSettings(),
  [STORAGE_KEYS.VIEW_PREFS]: () => localStorageService.getViewPrefs(),
};

/** Every backup-worthy key and its raw stored string. */
export function collectBackupData() {
  const data = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (isBackupKey(key)) data[key] = localStorage.getItem(key);
  }
  // A stored value an import would refuse goes out as the app reads it, when the import takes that reading.
  Object.entries(appReaders).forEach(([key, read]) => {
    if (data[key] === undefined || hasReadableData({ [key]: data[key] })) return;
    const value = JSON.stringify(read());
    if (hasReadableData({ [key]: value })) data[key] = value;
  });
  return data;
}

const pad = (n) => String(n).padStart(2, '0');
// The day on this device's calendar, the one "Last backup" counts in.
export const backupFileName = (date = new Date()) =>
  `zephyr-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;

/**
 * Hand the browser a backup file to save.
 * @returns {{ fileName: string, keys: number }}
 */
export function downloadBackup() {
  // What does not read goes into the file as its copy.
  keepDamagedData();
  const data = collectBackupData();
  const backup = {
    app: 'zephyr',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  );
  const fileName = backupFileName();
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  localStorageService.saveLastBackup();
  return { fileName, keys: Object.keys(data).length };
}

/** True when a parsed object actually looks like one of our backups. */
export const isValidBackup = (backup) =>
  !!backup && backup.app === 'zephyr' && typeof backup.data === 'object' && backup.data !== null;

const parseJson = (value) => {
  try {
    return { ok: true, value: JSON.parse(value) };
  } catch {
    return { ok: false };
  }
};

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string';

// The app prints, compares or reads these as dates and numbers; a record or a list there stops the page that shows it.
const areSingle = (record, keys) => keys.every((key) => record[key] == null || typeof record[key] !== 'object');
const TASK_FIELDS = ['priority', 'completedAt', 'createdAt', 'updatedAt'];
const SESSION_FIELDS = ['id', 'date', 'duration', 'type'];
const LAST_SESSION_FIELDS = ['presetId', 'duration', 'completedAt'];

// The task readers call list and text methods on the tags, the title and the description.
const isReadableTask = (task) =>
  isObject(task) &&
  isText(task.id) &&
  areSingle(task, TASK_FIELDS) &&
  (task.tags == null || (Array.isArray(task.tags) && task.tags.every(isText))) &&
  (task.title == null || isText(task.title)) &&
  (task.description == null || isText(task.description));

// The task a session was for is shown by its title; older sessions may hold none, or plain text.
const hasTextTitle = (task) => !isObject(task) || task.title == null || isText(task.title);

/**
 * The tasks, notifications, sessions, settings and view preferences inside
 * a backup are checked before anything is written, so a damaged file is
 * refused whole instead of replacing a working list with one the app cannot
 * read.
 */
function hasReadableData(data) {
  // An export writes every value as the stored text, so a list of data or any other value under a Zephyr key is not one.
  if (Array.isArray(data) || Object.entries(data).some(([key, value]) => isBackupKey(key) && typeof value !== 'string')) return false;
  const tasks = data[STORAGE_KEYS.TASKS];
  if (tasks !== undefined) {
    const parsed = typeof tasks === 'string' ? parseJson(tasks) : { ok: false };
    if (!parsed.ok || !isObject(parsed.value) || !Array.isArray(parsed.value.tasks)) return false;
    if (!parsed.value.tasks.every(isReadableTask)) return false;
    if (!readTaskRecord(tasks).cleared.every((entry) => areSingle(entry, ['clearedAt', 'completedAt']))) return false;
  }
  const notifications = data[NOTIFICATIONS_KEY];
  if (notifications !== undefined) {
    const parsed = typeof notifications === 'string' ? parseJson(notifications) : { ok: false };
    if (!parsed.ok || !isNotificationList(parsed.value)) return false;
  }
  const sessions = data[STORAGE_KEYS.FOCUS_SESSIONS];
  if (sessions !== undefined) {
    const parsed = typeof sessions === 'string' ? parseJson(sessions) : { ok: false };
    if (!parsed.ok || !Array.isArray(parsed.value)) return false;
    if (!parsed.value.every((session) => isObject(session) && areSingle(session, SESSION_FIELDS) && hasTextTitle(session.task))) return false;
  }
  // The streak is counted by its number and compared by its last day.
  const streak = data[STORAGE_KEYS.FOCUS_STREAK];
  if (streak !== undefined) {
    const parsed = parseJson(streak);
    if (!parsed.ok || !isObject(parsed.value)) return false;
    const { count, lastDate } = parsed.value;
    if (count != null && !(Number.isFinite(count) && count >= 0)) return false;
    if (lastDate != null && !isText(lastDate)) return false;
  }
  // Resume hands the last session's task to the timer, whose title the sidebar and Home show.
  const last = parseJson(data[STORAGE_KEYS.LAST_SESSION]);
  if (last.ok && isObject(last.value) && !(areSingle(last.value, LAST_SESSION_FIELDS) && hasTextTitle(last.value.task))) return false;
  const settings = data[STORAGE_KEYS.SETTINGS];
  if (settings !== undefined) {
    const parsed = typeof settings === 'string' ? parseJson(settings) : { ok: false };
    if (!parsed.ok || !isObject(parsed.value)) return false;
  }
  const prefs = data[STORAGE_KEYS.VIEW_PREFS];
  if (prefs !== undefined) {
    const parsed = typeof prefs === 'string' ? parseJson(prefs) : { ok: false };
    if (!parsed.ok || !isObject(parsed.value)) return false;
    if (!areSingle(parsed.value, ['taskView', 'taskTag'])) return false;
  }
  // The Focus page shows each preset's name and counts with its lengths.
  const presets = parseJson(data[PRESETS_KEY]);
  if (presets.ok && Array.isArray(presets.value)) {
    if (presets.value.some((p) => isObject(p) && !(areSingle(p, ['id', ...EDITABLE_PRESET_FIELDS]) && (p.name == null || isText(p.name))))) return false;
  }
  return true;
}

/**
 * Read a picked file's text as a backup.
 * @returns {{ ok: true, backup: object } | { ok: false, reason: 'unreadable' | 'foreign' }}
 */
export function readBackup(text) {
  const parsed = parseJson(text);
  if (!parsed.ok) return { ok: false, reason: 'unreadable' };
  if (!isValidBackup(parsed.value)) return { ok: false, reason: 'foreign' };
  // A later version may lay its data out in a way this one would misread.
  if (typeof parsed.value.version === 'number' && parsed.value.version > BACKUP_VERSION) return { ok: false, reason: 'unreadable' };
  // A version that is there but not a whole number of at least 1 says nothing about the layout.
  if ('version' in parsed.value && (!Number.isInteger(parsed.value.version) || parsed.value.version < 1)) return { ok: false, reason: 'unreadable' };
  if (!hasReadableData(parsed.value.data)) return { ok: false, reason: 'unreadable' };
  // A file without a version is read as version 1.
  return { ok: true, backup: 'version' in parsed.value ? parsed.value : { ...parsed.value, version: 1 } };
}

/** How many tasks and sessions a set of stored values holds, for the import dialog. */
export function backupCounts(data) {
  const tasks = readTaskRecord(data[STORAGE_KEYS.TASKS]).tasks.length;
  const parsed = parseJson(data[STORAGE_KEYS.FOCUS_SESSIONS] ?? '[]');
  const sessions = parsed.ok && Array.isArray(parsed.value) ? parsed.value.filter(isSession).length : 0;
  return { tasks, sessions };
}

/**
 * A file name in two parts for a line that may be cut short: the end keeps
 * the extension and whatever sets one backup apart from the next, so the
 * cut lands in the middle of the name instead of at its end. The tail
 * starts after a separator where one is near, so the cut never splits a
 * word and a default name keeps its date whole.
 */
export function splitFileName(name, keep = 12, most = 20) {
  if (name.length <= keep) return { head: '', tail: name };
  let at = name.length - keep;
  const separator = Math.max(...['-', '_', ' ', '.'].map((c) => name.lastIndexOf(c, at)));
  if (separator > 0 && name.length - separator - 1 <= most) at = separator + 1;
  return { head: name.slice(0, at), tail: name.slice(at) };
}

const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** One line for the toast after a merge: what the file added, zeros left out. */
export function mergeSummary({ added, updated, removed, sessions, presets, presetsUpdated, other }) {
  const parts = [];
  if (added) parts.push(`${count(added, 'new task')}`);
  if (updated) parts.push(added ? `${updated} updated` : `${count(updated, 'task')} updated`);
  if (removed) parts.push(added || updated ? `${removed} removed` : `${count(removed, 'task')} removed`);
  if (sessions) parts.push(count(sessions, 'new session'));
  if (presets) parts.push(count(presets, 'new preset'));
  if (presetsUpdated) parts.push(presets ? `${presetsUpdated} updated` : `${count(presetsUpdated, 'preset')} updated`);
  if (parts.length) return `${parts.join(', ')}.`;
  return other ? 'Other data from the file added.' : 'Nothing new in the file.';
}

/** One line for the toast after a Replace: the tasks and sessions now here, zeros left out. */
export function restoreSummary({ tasks, sessions }) {
  const parts = [];
  if (tasks) parts.push(count(tasks, 'task'));
  if (sessions) parts.push(count(sessions, 'session'));
  return parts.length ? `${parts.join(', ')}.` : 'No tasks or sessions in the file.';
}

const time = (value) => {
  const t = Date.parse(value);
  return Number.isNaN(t) ? 0 : t;
};

/** When a task last changed: edited, finished or made, whichever is latest. */
export const taskStamp = (task) =>
  Math.max(time(task?.updatedAt), time(task?.completedAt), time(task?.createdAt));

/**
 * Two task records as one. Tasks are matched by id; where both sides have
 * one, the later change wins and a tie keeps this device's. A cleared entry
 * takes part too: a task cleared after its last change elsewhere stays
 * cleared, and one changed after it was cleared comes back. This device's
 * order is kept, the file's new tasks follow in the file's order.
 *
 * @returns {{ tasks: object[], cleared: object[], added: number, updated: number, removed: number }}
 */
export function mergeTaskRecords(local, incoming) {
  const best = new Map();
  const offer = (id, candidate) => {
    const current = best.get(id);
    if (!current || candidate.stamp > current.stamp) best.set(id, candidate);
  };
  local.tasks.forEach((task) => offer(task?.id, { kind: 'task', item: task, stamp: taskStamp(task) }));
  local.cleared.forEach((entry) => offer(entry.id, { kind: 'cleared', item: entry, stamp: time(entry.clearedAt) }));
  incoming.tasks.forEach((task) => offer(task.id, { kind: 'task', item: task, stamp: taskStamp(task) }));
  incoming.cleared.forEach((entry) => offer(entry.id, { kind: 'cleared', item: entry, stamp: time(entry.clearedAt) }));

  // Local tasks that share an id (ids were once a bare timestamp) all stay as
  // they are, and the file cannot replace them: there is no telling which one
  // its copy means.
  const seen = new Set();
  const shared = new Set();
  local.tasks.forEach((task) => {
    if (seen.has(task?.id)) shared.add(task?.id);
    seen.add(task?.id);
  });

  // In the file, tasks that share an id are told apart by their title.
  const inFile = new Map();
  incoming.tasks.forEach((task) => inFile.set(task.id, (inFile.get(task.id) ?? 0) + 1));
  const twins = new Set([...inFile.keys()].filter((id) => inFile.get(id) > 1));
  const clearedAt = new Map([...local.cleared, ...incoming.cleared].map((entry) => [entry.id, time(entry.clearedAt)]));

  const tasks = [];
  const placed = new Set();
  let added = 0;
  let updated = 0;
  let removed = 0;
  local.tasks.forEach((task) => {
    if (typeof task?.id !== 'string' || shared.has(task.id) || twins.has(task.id)) {
      tasks.push(task);
      placed.add(task?.id);
      return;
    }
    placed.add(task.id);
    const winner = best.get(task.id);
    if (winner.kind === 'task') tasks.push(winner.item);
    if (winner.kind === 'cleared') removed += 1;
    else if (winner.item !== task) updated += 1;
  });
  incoming.tasks.forEach((task) => {
    if (twins.has(task.id)) {
      const at = tasks.findIndex((t) => t?.id === task.id && t.title === task.title);
      if (at < 0) {
        if (!placed.has(task.id) && clearedAt.get(task.id) >= taskStamp(task)) return;
        tasks.push(task);
        added += 1;
      } else if (!shared.has(task.id) && taskStamp(task) > taskStamp(tasks[at])) {
        if (local.tasks.includes(tasks[at])) updated += 1;
        tasks[at] = task;
      }
      return;
    }
    if (placed.has(task.id)) return;
    const winner = best.get(task.id);
    if (winner.item !== task) return;
    placed.add(task.id);
    tasks.push(task);
    added += 1;
  });

  const listed = new Set(tasks.map((task) => task?.id));
  const cleared = [...best.entries()]
    .filter(([id, winner]) => winner.kind === 'cleared' && !listed.has(id))
    .map(([, winner]) => winner.item);
  return { tasks, cleared, added, updated, removed };
}

/** Sessions from both sides, matched by id (or start time), oldest first. */
export function mergeSessions(local, incoming) {
  // A session with neither is matched by its whole content.
  const keyOf = (s) => s?.id ?? s?.date ?? JSON.stringify(s);
  const seen = new Set(local.map(keyOf));
  const fresh = incoming.filter((s) => {
    const key = keyOf(s);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const sessions = [...local, ...fresh].sort((a, b) => time(a?.date) - time(b?.date));
  return { sessions, added: fresh.length };
}

const readJson = (raw, fallback) => {
  const parsed = raw == null ? { ok: false } : parseJson(raw);
  return parsed.ok ? parsed.value : fallback;
};

// Calendar days from one date to another, midnight to midnight and rounded, as updateStreak counts them.
const calendarDays = (from, to) => Math.round((new Date(to).setHours(0, 0, 0, 0) - new Date(from).setHours(0, 0, 0, 0)) / 86_400_000);

/** Two streaks as one run, when the older reaches the day before the newer begins or into it and the run grows; else null. */
function joinStreaks(a, b) {
  if (!isObject(a) || !isObject(b) || !time(a.lastDate) || !time(b.lastDate)) return null;
  const [older, newer] = time(a.lastDate) <= time(b.lastDate) ? [a, b] : [b, a];
  const olderCount = Number(older.count) || 0;
  const newerCount = Number(newer.count) || 0;
  // A last day after today, left by a clock that ran ahead, reads as today, as in updateStreak.
  const gap = calendarDays(Math.min(time(older.lastDate), Date.now()), Math.min(time(newer.lastDate), Date.now()));
  if (olderCount < 1 || newerCount < 1 || gap < 1 || gap > newerCount) return null;
  const count = Math.max(newerCount, gap + olderCount);
  return count > newerCount ? { ...newer, count } : null;
}

/**
 * Add a validated backup to what this device already has. Tasks and sessions
 * are merged (mergeTaskRecords, mergeSessions); the streak and the last
 * session keep whichever is later, but two streak runs that meet count as
 * one. The file's own presets join the ones here, matched by id. Settings,
 * the theme and every other key are written only where this device has
 * none, so a merge never changes a choice made here.
 *
 * @returns {{ added: number, updated: number, removed: number, sessions: number, presets: number, presetsUpdated?: number, other?: number }} tasks
 *   added, updated and removed, sessions and presets added, and only when not zero: built-in presets the file
 *   changed here and other keys it wrote.
 */
export function mergeBackup(backup) {
  const data = Object.fromEntries(
    Object.entries(backup.data).filter(([key, value]) => isBackupKey(key) && typeof value === 'string')
  );
  const writes = {};
  let added = 0;
  let updated = 0;
  let removed = 0;
  let sessions = 0;

  if (data[STORAGE_KEYS.TASKS] !== undefined) {
    const raw = localStorage.getItem(STORAGE_KEYS.TASKS);
    // A stored list that does not read is kept aside, as every task save does, before the merge writes over it.
    setAsideDamaged(STORAGE_KEYS.TASKS, raw);
    const merged = mergeTaskRecords(readTaskRecord(raw), readTaskRecord(data[STORAGE_KEYS.TASKS]));
    writes[STORAGE_KEYS.TASKS] = JSON.stringify({ tasks: merged.tasks, cleared: merged.cleared, lastUpdated: Date.now() });
    added += merged.added;
    updated += merged.updated;
    removed += merged.removed;
  }

  if (data[STORAGE_KEYS.FOCUS_SESSIONS] !== undefined) {
    setAsideDamaged(STORAGE_KEYS.FOCUS_SESSIONS, localStorage.getItem(STORAGE_KEYS.FOCUS_SESSIONS));
    const local = readJson(localStorage.getItem(STORAGE_KEYS.FOCUS_SESSIONS), []);
    const merged = mergeSessions(Array.isArray(local) ? local : [], readJson(data[STORAGE_KEYS.FOCUS_SESSIONS], []));
    writes[STORAGE_KEYS.FOCUS_SESSIONS] = JSON.stringify(merged.sessions);
    sessions = merged.added;
  }

  let presets = 0;
  let builtInsFromFile = false;
  if (data[PRESETS_KEY] !== undefined) {
    const stored = localStorage.getItem(PRESETS_KEY);
    const mine = stored === null ? [] : readJson(stored, null);
    const theirs = readJson(data[PRESETS_KEY], []);
    // A stored list that does not read is left alone, as the merge cannot add to it.
    if (Array.isArray(mine) && Array.isArray(theirs)) {
      const taken = new Set([...DEFAULT_PRESETS, ...mine].map((p) => p?.id));
      const fresh = theirs.filter((p) => p?.id && !taken.has(p.id));
      presets = fresh.length;
      // An edit to a built-in comes only where this device has no presets of its own.
      builtInsFromFile = stored === null;
      if (stored === null) writes[PRESETS_KEY] = data[PRESETS_KEY];
      else if (fresh.length) writes[PRESETS_KEY] = JSON.stringify([...mine, ...fresh]);
    }
  }

  const later = (key, stampOf, tieBreak = () => false) => {
    if (data[key] === undefined) return;
    const mine = readJson(localStorage.getItem(key), null);
    const theirs = readJson(data[key], null);
    if (!theirs) return;
    const diff = mine ? time(stampOf(theirs)) - time(stampOf(mine)) : 1;
    if (diff > 0 || (diff === 0 && tieBreak(theirs, mine))) writes[key] = data[key];
  };
  const joined = joinStreaks(readJson(localStorage.getItem(STORAGE_KEYS.FOCUS_STREAK), null), readJson(data[STORAGE_KEYS.FOCUS_STREAK], null));
  if (joined) writes[STORAGE_KEYS.FOCUS_STREAK] = JSON.stringify(joined);
  else later(STORAGE_KEYS.FOCUS_STREAK, (s) => s?.lastDate, (a, b) => (Number(a?.count) || 0) > (Number(b?.count) || 0));
  later(STORAGE_KEYS.LAST_SESSION, (s) => s?.completedAt);

  const merged = new Set([STORAGE_KEYS.TASKS, STORAGE_KEYS.FOCUS_SESSIONS, STORAGE_KEYS.FOCUS_STREAK, STORAGE_KEYS.LAST_SESSION, PRESETS_KEY]);
  Object.entries(data).forEach(([key, value]) => {
    if (!merged.has(key) && localStorage.getItem(key) === null) writes[key] = value;
  });

  // Tasks, sessions and presets are counted above; any other key written changes something here too.
  const counted = [STORAGE_KEYS.TASKS, STORAGE_KEYS.FOCUS_SESSIONS, PRESETS_KEY];
  const other = Object.keys(writes).filter((key) => !counted.includes(key) && writes[key] !== localStorage.getItem(key)).length;
  writeAll(writes);
  // The app reads a built-in edit in the written list over the built-in, so that preset changed here.
  const presetsUpdated = builtInsFromFile
    ? readPresets().filter((preset, i) => i < DEFAULT_PRESETS.length && EDITABLE_PRESET_FIELDS.some((key) => preset[key] !== DEFAULT_PRESETS[i][key])).length
    : 0;
  return { added, updated, removed, sessions, presets, ...(presetsUpdated && { presetsUpdated }), ...(other && { other }) };
}

/**
 * All or nothing: if the browser refuses a write (storage full), the keys
 * already written go back to what they were and the error is thrown on.
 * The keys in `removals` go first, so their room is free for the writes.
 */
function writeAll(writes, removals = []) {
  const before = [...removals, ...Object.keys(writes)].map((key) => [key, localStorage.getItem(key)]);
  try {
    removals.forEach((key) => localStorage.removeItem(key));
    Object.entries(writes).forEach(([key, value]) => localStorage.setItem(key, value));
  } catch (error) {
    // Every new value goes before any old one comes back, so the old ones fit as they did before.
    before.forEach(([key]) => localStorage.removeItem(key));
    before.forEach(([key, value]) => {
      try {
        if (value !== null) localStorage.setItem(key, value);
      } catch {
        // The old values all fit before the writes, so this should not fail.
      }
    });
    throw error;
  }
}

/**
 * Write a validated backup back into localStorage, all of it or none.
 * @returns {number} how many keys were restored.
 */
export function applyBackup(backup) {
  const writes = Object.fromEntries(
    Object.entries(backup.data).filter(([key, value]) => isBackupKey(key) && typeof value === 'string')
  );
  // What the file lacks goes too, or Replace would keep this device's sessions, settings and presets.
  const removals = Object.keys(collectBackupData()).filter((key) => !(key in writes));
  writeAll(writes, removals);
  return Object.keys(writes).length;
}

/** Keys from long-dead versions that no longer appear in STORAGE_KEYS. */
export const LEGACY_KEYS = ['gardenTheme'];

/**
 * Remove every key Zephyr owns, and nothing else.
 *
 * The Settings page used to finish its wipe with `localStorage.clear()`, which
 * empties the whole origin. It happens to be harmless on zephyr-izanagi.vercel.app today,
 * but "delete my data" should never mean "delete everything anyone stored here".
 *
 * @returns {number} how many keys were removed.
 */
export function wipeAllData() {
  const doomed = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (isBackupKey(key) || DEVICE_KEYS.includes(key) || LEGACY_KEYS.includes(key)) doomed.push(key);
  }
  doomed.forEach((key) => localStorage.removeItem(key));
  keepQuickDraft('');
  return doomed.length;
}

/**
 * "Delete all data" in Settings: every Zephyr key goes, and the count is of
 * what was really there. Settings used to clear the keys first and count
 * afterwards, so it always reported "Cleared 0 stored items".
 *
 * @returns {number} how many keys were removed.
 */
export function deleteAllData() {
  const removed = wipeAllData();
  try {
    window.dispatchEvent(new CustomEvent('zephyr:change', { detail: { key: null } }));
  } catch {
    // Outside a browser there is nothing listening.
  }
  return removed;
}

const startOfDay = (date) => new Date(date).setHours(0, 0, 0, 0);

/**
 * "Last backup" in Settings: how long ago the last export was, in calendar
 * days (rounded, so a clock change does not add one), or "Never".
 */
export function lastBackupLabel(at, now = new Date()) {
  const then = at ? new Date(at) : null;
  if (!then || Number.isNaN(then.getTime())) return 'Never';
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

export const PERSIST_ASK_EVERY_DAYS = 30;

/**
 * Whether to ask the browser to keep Zephyr's storage through a clean-up.
 * Not when it already does, not when the answer was no, and not more than
 * once a month otherwise: Chromium decides quietly and may say yes later,
 * but Firefox asks the person, and a prompt on every visit is spam.
 */
export function shouldAskPersist({ persisted, permission, askedAt, now = new Date() }) {
  if (persisted || permission === 'denied') return false;
  const asked = askedAt ? new Date(askedAt).getTime() : NaN;
  if (Number.isNaN(asked)) return true;
  return new Date(now).getTime() - asked >= PERSIST_ASK_EVERY_DAYS * 86_400_000;
}

let persistRequest = null;

/**
 * Ask the browser once per visit, and within shouldAskPersist's limits, not
 * to clear Zephyr's storage when space runs low. Everything lives in this
 * browser, so an eviction would be the whole list gone.
 *
 * @returns {Promise<boolean>} whether the storage is kept.
 */
export function requestPersistentStorage({
  storage = globalThis.navigator?.storage,
  permissions = globalThis.navigator?.permissions,
  now = new Date(),
} = {}) {
  if (!persistRequest) {
    persistRequest = (async () => {
      if (typeof storage?.persist !== 'function' || typeof storage?.persisted !== 'function') return false;
      try {
        if (await storage.persisted()) return true;
        let permission;
        try {
          permission = (await permissions?.query?.({ name: 'persistent-storage' }))?.state;
        } catch {
          // Not every browser knows this permission's name.
        }
        const askedAt = localStorageService.getPersistAsked();
        if (!shouldAskPersist({ persisted: false, permission, askedAt, now })) return false;
        localStorageService.savePersistAsked(now);
        return Boolean(await storage.persist());
      } catch {
        return false;
      }
    })();
  }
  return persistRequest;
}

/** For tests: forget this visit's request. */
export const resetPersistRequest = () => {
  persistRequest = null;
};
