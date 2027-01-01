// localStorage service for data persistence
export const STORAGE_KEYS = {
  TIMER_STATE: 'zephyr_timer_state',
  TASKS: 'zephyr_tasks',
  FOCUS_SESSIONS: 'zephyr_focus_sessions',
  FOCUS_STREAK: 'zephyr_focus_streak',
  SETTINGS: 'zephyr_settings',
  WELLNESS: 'zephyr_wellness',
  // Notes, the calendar, the journal and task folders were all removed from
  // the app. Their keys stay listed so clearAllData still wipes old data and
  // a backup still carries it. No code left in the app reads them.
  CALENDAR_EVENTS: 'zephyr_calendar_events',
  TASK_FOLDERS: 'zephyr_task_folders',
  NOTES: 'zephyr_notes',
  JOURNAL_ENTRIES: 'zephyr_journal_entries',
  ONBOARDING: 'zephyr_onboarding',
  LAST_SESSION: 'zephyr_last_focus_session',
  VIEW_PREFS: 'zephyr_view_prefs',
  // Facts about this browser rather than the user's data, so lib/backup
  // leaves them out of an export and out of an import (DEVICE_KEYS).
  LAST_BACKUP: 'zephyr_last_backup',
  PERSIST_ASKED: 'zephyr_storage_persist_asked',
};

// Keys that belong to the app but aren't `zephyr`-prefixed.
export const EXTRA_BACKUP_KEYS = ['focusTimerPresets', 'selectedFocusPreset', 'theme'];

/**
 * Zephyr's keys that describe this browser, not the user's data: when this
 * browser last exported, when it last asked to keep its storage, the timer as
 * it stands right now, and the last break end it chimed (services/focusTimer).
 * They stay out of a backup, so importing an old file cannot make the last
 * export look older or newer than it was, nor
 * bring back a session that was running when the file was made, which the
 * timer would then find long expired and log as finished. "Delete my data"
 * still removes them.
 */
export const DEVICE_KEYS = [
  STORAGE_KEYS.LAST_BACKUP, STORAGE_KEYS.PERSIST_ASKED, STORAGE_KEYS.TIMER_STATE, 'focusTimerBreakChimed',
];

export const isBackupKey = (key) =>
  typeof key === 'string'
  && !DEVICE_KEYS.includes(key)
  && (key.startsWith('zephyr') || EXTRA_BACKUP_KEYS.includes(key));

// Custom event broadcast on every write so views in the same tab can react
// instantly (the native `storage` event only fires in other tabs).
export const CHANGE_EVENT = 'zephyr:change';

export function emitChange(key) {
  try {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { key } }));
  } catch {
    // Non-browser or SSR, so nothing to broadcast.
  }
}

export const DEFAULT_SETTINGS = {
  workDuration: 25,
  shortBreakDuration: 5,
  longBreakDuration: 15,
  sessionsUntilLongBreak: 4,
  soundEnabled: true,
  notificationsEnabled: true,
  theme: 'system',
  // Whether the next phase starts by itself when one runs out (lib/timer).
  autoStartBreaks: false,
  autoStartFocus: false,
};

/**
 * A collision-proof id.
 *
 * Tasks and focus sessions used to be identified by `Date.now().toString()`
 * alone, so two created inside the same millisecond shared an id, and since
 * every lookup, update and delete matches on id, deleting one of them deleted
 * both. Quick-adding two tasks in a row is enough to hit it.
 */
const makeId = (prefix) =>
  (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? `${prefix}-${crypto.randomUUID()}`
    : `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// Always hand callers a fresh copy so they can't mutate the shared defaults.
const clone = (value) => JSON.parse(JSON.stringify(value));

const isText = (value) => typeof value === 'string';

// A stored task is a record; anything else in the list is not one the readers can use.
const isRecord = (entry) => !!entry && typeof entry === 'object' && !Array.isArray(entry);

/**
 * The stored task record, read leniently. `cleared` holds the finished tasks
 * that have left the list (Clear completed, or a delete), as
 * `{ id, completedAt, clearedAt }`, so the Done figures keep counting them.
 * Records written before it existed have no `cleared` and read as none.
 */
export function readTaskRecord(raw) {
  let parsed = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  const tasks = Array.isArray(parsed?.tasks) ? parsed.tasks : [];
  const cleared = Array.isArray(parsed?.cleared)
    ? parsed.cleared.filter((entry) => entry && typeof entry.id === 'string')
    : [];
  return { tasks, cleared };
}

// A stored session entry that is not an object, which an import before backups were checked could leave, is skipped.
export const isSession = (entry) => !!entry && typeof entry === 'object' && !Array.isArray(entry);

/**
 * The cleared list after a save: finished tasks that left the list are added,
 * and any task that is back in the list (an Undo) is taken out again, so one
 * task is never counted twice.
 */
export function nextCleared(previous, tasks, now = new Date()) {
  const ids = new Set(tasks.map((task) => task?.id));
  const at = new Date(now).toISOString();
  // An unfinished task that left was deleted: it is recorded too, so a merge does not bring it back.
  const left = previous.tasks
    .filter((task) => typeof task?.id === 'string' && !ids.has(task.id))
    .map((task) => (task.completed
      ? { id: task.id, completedAt: task.completedAt || null, clearedAt: at }
      : { id: task.id, deleted: true, clearedAt: at }));
  const byId = new Map();
  [...previous.cleared, ...left].forEach((entry) => {
    if (!ids.has(entry.id)) byId.set(entry.id, entry);
  });
  return [...byId.values()];
}

/**
 * Where a task is in the list. Ids were once a bare timestamp, so two tasks can
 * share one; then `original`, the task as the caller read it, says which is meant,
 * and failing an exact match the one with its title.
 */
export function indexOfTask(tasks, taskId, original) {
  const same = original ? JSON.stringify(original) : null;
  const exact = same === null ? -1 : tasks.findIndex((task) => task.id === taskId && JSON.stringify(task) === same);
  if (exact !== -1) return exact;
  const titled = original ? tasks.findIndex((task) => task.id === taskId && task.title === original.title) : -1;
  return titled !== -1 ? titled : tasks.findIndex((task) => task.id === taskId);
}

const PRESETS_KEY = 'focusTimerPresets';

const isList = (value, isEntry) => Array.isArray(value) && value.every((entry) => entry === null || isEntry(entry));

/** What the person made, how each value should read, and where a copy goes when it does not. All copies travel in a backup. */
const KEPT = {
  [STORAGE_KEYS.TASKS]: { copy: `${STORAGE_KEYS.TASKS}_damaged`, reads: (value) => Array.isArray(value?.tasks) && value.tasks.every(isRecord) },
  // A bare null holds nothing to keep.
  [STORAGE_KEYS.FOCUS_SESSIONS]: { copy: `${STORAGE_KEYS.FOCUS_SESSIONS}_damaged`, reads: (value) => value === null || isList(value, isSession) },
  [PRESETS_KEY]: { copy: 'zephyr_focus_presets_damaged', reads: (value) => value === null || isList(value, isRecord) },
};

const readsWell = (key, raw) => {
  try {
    return KEPT[key].reads(JSON.parse(raw));
  } catch {
    return false;
  }
};

/**
 * A stored value that does not read is set aside, not overwritten: each one
 * once, beside any earlier copy. On its own: storage too full for the copy
 * must not stop the save itself, or every later save would fail with it.
 *
 * @returns {boolean} false when the value is damaged and no copy could be kept.
 */
export const setAsideDamaged = (key, raw) => {
  if (!raw || readsWell(key, raw)) return true;
  const { copy } = KEPT[key];
  let slot = copy;
  for (let n = 2; localStorage.getItem(slot) !== null; n += 1) {
    if (localStorage.getItem(slot) === raw) return true;
    slot = `${copy}_${n}`;
  }
  try {
    localStorage.setItem(slot, raw);
    return true;
  } catch (error) {
    console.error(`Failed to set the damaged ${key} aside:`, error);
    return false;
  }
};

/** Sets every damaged value aside. Null when all of them read, else whether each has its copy. */
export function keepDamagedData() {
  try {
    const damaged = Object.keys(KEPT)
      .map((key) => [key, localStorage.getItem(key)])
      .filter(([key, raw]) => raw && !readsWell(key, raw));
    return damaged.length ? { kept: damaged.map(([key, raw]) => setAsideDamaged(key, raw)).every(Boolean) } : null;
  } catch {
    // A browser that blocks site data has nothing stored to look at.
    return null;
  }
}

class LocalStorageService {
  // Timer state management
  saveTimerState(state) {
    try {
      localStorage.setItem(STORAGE_KEYS.TIMER_STATE, JSON.stringify({
        ...state,
        lastSaved: Date.now()
      }));
      emitChange(STORAGE_KEYS.TIMER_STATE);
      return true;
    } catch (error) {
      this.writeRefused = error?.name === 'SecurityError';
      console.error('Failed to save timer state:', error);
      return false;
    }
  }

  getTimerState() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.TIMER_STATE);
      if (!data) return null;

      // Returned exactly as stored. The caller applies the elapsed-time
      // correction, because it also needs the uncorrected timeLeft to tell
      // whether the session ran out while the tab was closed.
      return JSON.parse(data);
    } catch (error) {
      console.error('Failed to get timer state:', error);
      return null;
    }
  }

  clearTimerState() {
    try {
      localStorage.removeItem(STORAGE_KEYS.TIMER_STATE);
      emitChange(STORAGE_KEYS.TIMER_STATE);
      return true;
    } catch (error) {
      console.error('Failed to clear timer state:', error);
      return false;
    }
  }

  /** True when the browser blocks site data, so nothing here can be read or kept. */
  isBlocked() {
    try {
      localStorage.getItem(STORAGE_KEYS.TASKS);
      return false;
    } catch {
      return true;
    }
  }

  /** Writes a value under a key that has no save of its own. False if it was not kept. */
  saveValue(key, value) {
    try {
      if (Object.hasOwn(KEPT, key)) setAsideDamaged(key, localStorage.getItem(key));
      localStorage.setItem(key, value);
      this.writeRefused = false;
      return true;
    } catch (error) {
      console.error(`Failed to save ${key}:`, error);
      this.writeRefused = error?.name === 'SecurityError';
      return false;
    }
  }

  // Tasks management
  saveTasks(tasks) {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.TASKS);
      setAsideDamaged(STORAGE_KEYS.TASKS, raw);
      const previous = readTaskRecord(raw);
      localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify({
        tasks,
        cleared: nextCleared(previous, tasks),
        lastUpdated: Date.now()
      }));
      this.writeRefused = false;
      emitChange(STORAGE_KEYS.TASKS);
      return true;
    } catch (error) {
      console.error('Failed to save tasks:', error);
      // A browser that blocks site data refuses the write; that is not a full storage.
      this.writeRefused = error?.name === 'SecurityError';
      return false;
    }
  }

  getTasks() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.TASKS);
      if (!data) return [];

      const parsed = JSON.parse(data);
      // A due date that is not text reads as none, and tags keep only the
      // text in a list, so no reader trips over them.
      // An entry that is not a record is skipped, so the tasks around it still show.
      return (parsed.tasks || []).filter(isRecord).map((task) => {
        let read = task;
        if (task?.dueDate != null && typeof task.dueDate !== 'string') read = { ...read, dueDate: null };
        if (task?.tags != null && !(Array.isArray(task.tags) && task.tags.every(isText))) {
          read = { ...read, tags: Array.isArray(task.tags) ? task.tags.filter(isText) : [] };
        }
        return read;
      });
    } catch (error) {
      console.error('Failed to get tasks:', error);
      return [];
    }
  }

  // Finished tasks that are no longer in the list, for the Done figures.
  getClearedTasks() {
    try {
      return readTaskRecord(localStorage.getItem(STORAGE_KEYS.TASKS)).cleared.filter((entry) => !entry.deleted);
    } catch {
      return [];
    }
  }

  addTask(task) {
    const tasks = this.getTasks();
    const newTask = {
      id: makeId('task'),
      createdAt: new Date().toISOString(),
      completed: false,
      priority: 'medium',
      tags: [],
      dueDate: null,
      subtasks: [],
      ...task
    };
    tasks.push(newTask);
    return this.saveTasks(tasks) ? newTask : null;
  }

  updateTask(taskId, updates, original) {
    const tasks = this.getTasks();
    const taskIndex = indexOfTask(tasks, taskId, original);
    if (taskIndex !== -1) {
      const updatedTask = { ...tasks[taskIndex], ...updates, updatedAt: new Date().toISOString() };
      // Add completedAt timestamp when task is marked as completed
      if (updates.completed && !tasks[taskIndex].completed) {
        updatedTask.completedAt = new Date().toISOString();
      } else if (updates.completed === false && tasks[taskIndex].completed) {
        updatedTask.completedAt = null;
      }
      tasks[taskIndex] = updatedTask;
      return this.saveTasks(tasks) ? updatedTask : null;
    }
    return null;
  }

  deleteTask(taskId) {
    const tasks = this.getTasks();
    const filteredTasks = tasks.filter(task => task.id !== taskId);
    return this.saveTasks(filteredTasks);
  }

  // Focus sessions tracking
  saveFocusSession(session) {
    try {
      const existingSessions = this.getFocusSessions();
      setAsideDamaged(STORAGE_KEYS.FOCUS_SESSIONS, localStorage.getItem(STORAGE_KEYS.FOCUS_SESSIONS));
      const updatedSessions = [...existingSessions, {
        ...session,
        id: makeId('session'),
        date: new Date().toISOString()
      }];

      localStorage.setItem(STORAGE_KEYS.FOCUS_SESSIONS, JSON.stringify(updatedSessions));
      emitChange(STORAGE_KEYS.FOCUS_SESSIONS);
      return true;
    } catch (error) {
      console.error('Failed to save focus session:', error);
      return false;
    }
  }

  getFocusSessions() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.FOCUS_SESSIONS);
      if (!data) return [];

      const parsed = JSON.parse(data);
      // Anything but a list, such as a "null" an import brought in before backups were checked, reads as none.
      return Array.isArray(parsed) ? parsed.filter(isSession) : [];
    } catch (error) {
      console.error('Failed to get focus sessions:', error);
      return [];
    }
  }

  saveFocusSessions(sessions) {
    try {
      setAsideDamaged(STORAGE_KEYS.FOCUS_SESSIONS, localStorage.getItem(STORAGE_KEYS.FOCUS_SESSIONS));
      localStorage.setItem(STORAGE_KEYS.FOCUS_SESSIONS, JSON.stringify(sessions));
      this.writeRefused = false;
      emitChange(STORAGE_KEYS.FOCUS_SESSIONS);
      return true;
    } catch (error) {
      console.error('Failed to save focus sessions:', error);
      this.writeRefused = error?.name === 'SecurityError';
      return false;
    }
  }

  // Focus streak tracking
  saveFocusStreak(streak) {
    try {
      const normalized = {
        count: Math.max(0, streak?.count || 0),
        lastDate: streak?.lastDate || null
      };
      localStorage.setItem(STORAGE_KEYS.FOCUS_STREAK, JSON.stringify(normalized));
      this.writeRefused = false;
      emitChange(STORAGE_KEYS.FOCUS_STREAK);
      return normalized;
    } catch (error) {
      console.error('Failed to save focus streak:', error);
      this.writeRefused = error?.name === 'SecurityError';
      return null;
    }
  }

  getFocusStreak() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.FOCUS_STREAK);
      if (!data) return { count: 0, lastDate: null };

      const parsed = JSON.parse(data);
      // A count that is not a number reads as none, and a last day that is not text as no day.
      return {
        count: Number.isFinite(parsed.count) ? Math.max(0, parsed.count) : 0,
        lastDate: isText(parsed.lastDate) && parsed.lastDate ? parsed.lastDate : null
      };
    } catch (error) {
      console.error('Failed to get focus streak:', error);
      return { count: 0, lastDate: null };
    }
  }

  // Onboarding progress
  saveOnboarding(progress) {
    try {
      const existing = this.getOnboarding();
      const updated = { ...existing, ...progress, lastUpdated: Date.now() };
      localStorage.setItem(STORAGE_KEYS.ONBOARDING, JSON.stringify(updated));
      emitChange(STORAGE_KEYS.ONBOARDING);
      return updated;
    } catch (error) {
      console.error('Failed to save onboarding:', error);
      return null;
    }
  }

  getOnboarding() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ONBOARDING);
      return data ? JSON.parse(data) : {};
    } catch (error) {
      console.error('Failed to get onboarding:', error);
      return {};
    }
  }

  // Last focus session details
  saveLastSession(session) {
    try {
      const payload = {
        presetId: session?.presetId || 'pomodoro',
        duration: session?.duration || 0,
        task: session?.task || null,
        completedAt: session?.completedAt || new Date().toISOString()
      };
      localStorage.setItem(STORAGE_KEYS.LAST_SESSION, JSON.stringify(payload));
      emitChange(STORAGE_KEYS.LAST_SESSION);
      return payload;
    } catch (error) {
      console.error('Failed to save last session:', error);
      return null;
    }
  }

  // When this browser last exported a backup (an ISO string), for Settings.
  saveLastBackup(date = new Date()) {
    try {
      const at = new Date(date).toISOString();
      localStorage.setItem(STORAGE_KEYS.LAST_BACKUP, at);
      emitChange(STORAGE_KEYS.LAST_BACKUP);
      return at;
    } catch (error) {
      console.error('Failed to save last backup:', error);
      return null;
    }
  }

  getLastBackup() {
    try {
      return localStorage.getItem(STORAGE_KEYS.LAST_BACKUP);
    } catch {
      return null;
    }
  }

  // When this browser was last asked to keep Zephyr's storage (lib/backup).
  savePersistAsked(date = new Date()) {
    try {
      localStorage.setItem(STORAGE_KEYS.PERSIST_ASKED, new Date(date).toISOString());
      return true;
    } catch {
      return false;
    }
  }

  getPersistAsked() {
    try {
      return localStorage.getItem(STORAGE_KEYS.PERSIST_ASKED);
    } catch {
      return null;
    }
  }

  getLastSession() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.LAST_SESSION);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error('Failed to get last session:', error);
      return null;
    }
  }

  // View preferences: which filter chip and sort a list was left on, so a
  // reload doesn't drop you back into an unfiltered list. Deliberately kept
  // apart from SETTINGS: this is where you were, not what you chose.
  getViewPrefs() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.VIEW_PREFS);
      const parsed = data ? JSON.parse(data) : {};
      // Anything but an object, such as a "null" a backup brought in, reads as none.
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      console.error('Failed to get view preferences:', error);
      return {};
    }
  }

  saveViewPrefs(prefs) {
    try {
      const updated = { ...this.getViewPrefs(), ...prefs };
      localStorage.setItem(STORAGE_KEYS.VIEW_PREFS, JSON.stringify(updated));
      emitChange(STORAGE_KEYS.VIEW_PREFS);
      return updated;
    } catch (error) {
      console.error('Failed to save view preferences:', error);
      return null;
    }
  }

  // Settings management
  saveSettings(settings) {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify({
        ...settings,
        lastUpdated: Date.now()
      }));
      emitChange(STORAGE_KEYS.SETTINGS);
      return true;
    } catch (error) {
      console.error('Failed to save settings:', error);
      return false;
    }
  }

  getSettings() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!data) return clone(DEFAULT_SETTINGS);

      const parsed = JSON.parse(data);
      // Anything but an object, such as the "null" an old backup could bring in, reads as none.
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : clone(DEFAULT_SETTINGS);
    } catch (error) {
      console.error('Failed to get settings:', error);
      return clone(DEFAULT_SETTINGS);
    }
  }

  // Wellness data management
  saveWellnessData(data) {
    try {
      const existing = this.getWellnessData();
      const updated = { ...existing, ...data, lastUpdated: Date.now() };
      localStorage.setItem(STORAGE_KEYS.WELLNESS, JSON.stringify(updated));
      emitChange(STORAGE_KEYS.WELLNESS);
      return true;
    } catch (error) {
      console.error('Failed to save wellness data:', error);
      return false;
    }
  }

  getWellnessData() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.WELLNESS);
      if (!data) return {};

      return JSON.parse(data);
    } catch (error) {
      console.error('Failed to get wellness data:', error);
      return {};
    }
  }

  // Clear all data
  clearAllData() {
    try {
      Object.values(STORAGE_KEYS).forEach(key => {
        localStorage.removeItem(key);
      });
      emitChange(null);
      return true;
    } catch (error) {
      console.error('Failed to clear all data:', error);
      return false;
    }
  }

  // Get storage usage information
  getStorageInfo() {
    try {
      const info = {};
      let totalSize = 0;

      Object.entries(STORAGE_KEYS).forEach(([name, key]) => {
        const data = localStorage.getItem(key);
        info[name] = {
          size: data ? new Blob([data]).size : 0,
          hasData: !!data
        };
      });

      // The total is what an export carries, notifications and the
      // unprefixed keys included. Summing STORAGE_KEYS alone left them out.
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (isBackupKey(key)) totalSize += new Blob([localStorage.getItem(key)]).size;
      }

      return {
        ...info,
        totalSize,
        totalSizeFormatted: this.formatBytes(totalSize)
      };
    } catch (error) {
      console.error('Failed to get storage info:', error);
      return {};
    }
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}

export const localStorageService = new LocalStorageService();
export default localStorageService;
