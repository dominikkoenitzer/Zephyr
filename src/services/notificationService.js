import { localStorageService, emitChange } from './localStorage';

const STORAGE_KEYS = {
  NOTIFICATIONS: 'zephyr_notifications',
  NOTIFICATION_SETTINGS: 'zephyr_notification_settings'
};

const DEFAULT_SETTINGS = {
  enabled: true,
  soundEnabled: true,
  tasks: {
    enabled: true,
    dueDateReminder: 1, // days before due date
    overdue: true
  },
  timer: {
    enabled: true
  }
};

// A chime that could not sound within this long after it was asked for is dropped, not played late.
const CHIME_LATE_MS = 7000;

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const pad = (n) => String(n).padStart(2, '0');
/** Local day key. Reminders fire once per task per day, not once per poll. */
const dayKey = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const NOTIFICATIONS_KEY = STORAGE_KEYS.NOTIFICATIONS;

// What the list shows and compares of an entry; a record or a list there cannot be printed or read as a date.
const SHOWN_FIELDS = ['id', 'type', 'title', 'message', 'createdAt', 'dedupeKey'];

/** The stored list must be records; a backup can bring in any shape. */
const isNotification = (n) =>
  isPlainObject(n) && SHOWN_FIELDS.every((key) => n[key] == null || typeof n[key] !== 'object');

export const isNotificationList = (value) => Array.isArray(value) && value.every(isNotification);

/** The task and day of an overdue reminder's key, `task:<id>:overdue:<day>`; null for a key of any other form. */
const overdueOf = (key) => {
  const match = typeof key === 'string' ? /^task:(.*):overdue:(\d{4}-\d{2}-\d{2})$/s.exec(key) : null;
  return match ? { task: match[1], day: match[2] } : null;
};

/** Each task keeps only its newest overdue reminder, with that entry's own state; every other entry stays. */
const newestOverdue = (all) => {
  // A day after tomorrow or later was written while the clock was wrong; it would keep the task quiet until then.
  const limit = new Date();
  limit.setDate(limit.getDate() + 1);
  const last = dayKey(limit);
  const list = all.filter((n) => !(overdueOf(n.dedupeKey)?.day > last));
  const newest = new Map();
  list.forEach((n) => {
    const overdue = overdueOf(n.dedupeKey);
    if (overdue && !(newest.get(overdue.task)?.day >= overdue.day)) newest.set(overdue.task, { day: overdue.day, n });
  });
  return list.filter((n) => {
    const overdue = overdueOf(n.dedupeKey);
    return !overdue || newest.get(overdue.task).n === n;
  });
};

/** The keys in a list and each task's last overdue day, gathered once, so a check of many tasks does not walk the list for each. */
const announcedIn = (list) => {
  const keys = new Set();
  const lastDay = new Map();
  list.forEach(({ dedupeKey }) => {
    keys.add(dedupeKey);
    const overdue = overdueOf(dedupeKey);
    if (overdue && !(lastDay.get(overdue.task) >= overdue.day)) lastDay.set(overdue.task, overdue.day);
  });
  return { keys, lastDay };
};

class NotificationService {
  constructor() {
    this.checkInterval = null;
    // One AudioContext, reused. Browsers cap a page at six, and the old code
    // built a new one per chime and never closed it, so the seventh
    // notification threw and every chime after it was silent.
    this.audioContext = null;
    // The context and its time until which the last chime sounds, and the wall time it began.
    this.chimeContext = null;
    this.chimeUntil = 0;
    this.chimedAt = 0;
    // Keys whose record storage refused, so a full storage does not chime them again on every poll.
    this.unsaved = new Set();
    // While a due-date check runs: the list read once at its start, what is announced in it, and the keys added, written once at its end.
    this.pass = null;
  }

  /**
   * Get notification settings
   */
  getSettings() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.NOTIFICATION_SETTINGS);
      if (data) {
        const settings = { ...DEFAULT_SETTINGS, ...JSON.parse(data) };
        // A backup can bring in any shape; a section the readers cannot index falls back to its default.
        for (const section of ['tasks', 'timer']) {
          if (!isPlainObject(settings[section])) settings[section] = DEFAULT_SETTINGS[section];
        }
        // Compared with a number of days on every page; a record there would stop the whole app.
        const { dueDateReminder } = settings.tasks;
        if (dueDateReminder !== null && typeof dueDateReminder === 'object') {
          settings.tasks = { ...settings.tasks, dueDateReminder: DEFAULT_SETTINGS.tasks.dueDateReminder };
        }
        return settings;
      }
      return DEFAULT_SETTINGS;
    } catch (error) {
      console.error('Failed to get notification settings:', error);
      return DEFAULT_SETTINGS;
    }
  }

  /**
   * Save notification settings
   */
  saveSettings(settings) {
    try {
      localStorage.setItem(STORAGE_KEYS.NOTIFICATION_SETTINGS, JSON.stringify(settings));
      return true;
    } catch (error) {
      console.error('Failed to save notification settings:', error);
      return false;
    }
  }

  /**
   * Everything stored, deleted reminders included. Only the service itself
   * reads this; everyone else gets getNotifications().
   */
  readStored() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.NOTIFICATIONS);
      const parsed = data ? JSON.parse(data) : [];
      // One bad entry drops only itself, not the records around it; a log from before shows each task's newest overdue entry only.
      return Array.isArray(parsed) ? newestOverdue(parsed.filter(isNotification)) : [];
    } catch (error) {
      console.error('Failed to get notifications:', error);
      return [];
    }
  }

  /**
   * Get all notifications
   */
  getNotifications() {
    return this.readStored().filter((n) => !n.deleted);
  }

  /**
   * Save notifications
   */
  saveNotifications(notifications) {
    try {
      // Keep only last 30 days
      const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
      const filtered = newestOverdue(notifications).filter(n => new Date(n.createdAt).getTime() > thirtyDaysAgo);
      localStorage.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(filtered));
      emitChange(STORAGE_KEYS.NOTIFICATIONS);
      return true;
    } catch (error) {
      console.error('Failed to save notifications:', error);
      return false;
    }
  }

  /**
   * Create a new notification
   */
  /**
   * Whether an alert of this type may reach the user at all: the main switch
   * and the switch for its type. Everything that alerts asks this, so a chime
   * or a system notification cannot slip past a switch the list respects.
   */
  allows(type, settings = this.getSettings()) {
    if (!settings.enabled) return false;
    if (type === 'task' && !settings.tasks?.enabled) return false;
    if (type === 'timer' && !settings.timer?.enabled) return false;
    return true;
  }

  createNotification(type, title, message, action = null, metadata = {}, dedupeKey = null) {
    const settings = this.getSettings();
    if (!this.allows(type, settings)) return null;

    const notification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      title,
      message,
      action,
      metadata,
      dedupeKey,
      read: false,
      createdAt: new Date().toISOString()
    };

    const notifications = this.pass ? this.pass.list : this.readStored();

    // A caller that supplies a key owns its own identity: one notification per
    // key, ever (within the 30-day retention). Task reminders key on the task
    // and the day, so a task due today is announced once today instead of
    // once per poll. The old guard compared type and title inside a 60s window,
    // which the 60s polling interval stepped straight over, and which also
    // collapsed two different tasks due on the same day into one alert.
    // An overdue reminder replaces the task's older ones when saved, so one kept for a later day keeps today quiet too.
    const overdue = overdueOf(dedupeKey);
    const known = dedupeKey ? this.pass?.known ?? announcedIn(notifications) : null;
    if (dedupeKey && (this.unsaved.has(dedupeKey) || known.keys.has(dedupeKey) || known.lastDay.get(overdue?.task) > overdue?.day)) return null;

    if (!dedupeKey) {
      const isDuplicate = notifications.some(
        (n) =>
          !n.deleted &&
          n.type === type &&
          n.title === title &&
          !n.read &&
          Date.now() - new Date(n.createdAt).getTime() < 60000
      );
      if (isDuplicate) return null;
    }

    notifications.unshift(notification);
    if (this.pass) {
      this.pass.added.push(dedupeKey);
      this.pass.known.keys.add(dedupeKey);
    }
    else if (!this.saveNotifications(notifications) && dedupeKey) this.unsaved.add(dedupeKey);

    // Play sound if enabled
    if (settings.soundEnabled) {
      this.playNotificationSound();
    }

    return notification;
  }

  /**
   * A chime for an event the user should hear on its own account, whether or
   * not a notification record was written for it. The focus timer's break
   * completion writes no record but still has to be audible, unless its
   * type is switched off.
   */
  playChime(type) {
    const settings = this.getSettings();
    if (!this.allows(type, settings) || !settings.soundEnabled) return;
    this.playNotificationSound();
  }

  /** A system notification, if its type is on and the browser allows one. */
  showOsNotification(type, title, body) {
    if (!this.allows(type)) return;
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(title, { body, icon: '/favicon.ico' });
      }
    } catch {
      this.showThroughWorker(title, body);
    }
  }

  /** Chrome on Android refuses the constructor and shows a notification only through the service worker. */
  async showThroughWorker(title, body) {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      await registration?.showNotification(title, { body, icon: '/android-icon-192x192.png' });
    } catch (error) {
      console.error('Failed to show system notification:', error);
    }
  }

  /** Opens the sound on the click that starts a session: Safari keeps a sound first made outside a click silent. */
  unlockSound() {
    if (!this.allows('timer') || !this.getSettings().soundEnabled) return;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      if (!this.audioContext) this.audioContext = new Ctor();
      if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => {});
    } catch (error) {
      console.error('Failed to open the sound:', error);
    }
  }

  /**
   * Play notification sound
   */
  playNotificationSound() {
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      if (!this.audioContext) this.audioContext = new Ctor();
      const audioContext = this.audioContext;
      // `resume()` is asynchronous and a suspended context's `currentTime` does
      // not advance. Scheduling the chime before the resume had settled put the
      // whole 0.3s envelope in the past, so nothing was audible. That is why
      // the beep only played some of the time.
      if (audioContext.state === 'suspended') {
        // Before any click the resume waits for one; a chime it would sound that late belongs to an alert long gone.
        const askedAt = Date.now();
        audioContext.resume().then(() => {
          if (Math.abs(Date.now() - askedAt) < CHIME_LATE_MS) this.emitChime();
        }).catch(() => {});
        return;
      }
      this.emitChime();
    } catch (error) {
      console.error('Failed to play notification sound:', error);
    }
  }

  /** The chime itself, against a context that is known to be running. */
  emitChime() {
    try {
      const audioContext = this.audioContext;
      if (!audioContext) return;
      // Alerts that arrive while a chime still sounds share it, so a batch of reminders is one chime, not one each.
      // The wall time as well, as a context suspended right after a chime keeps its time where it stopped.
      if (this.chimeContext === audioContext && audioContext.currentTime < this.chimeUntil && Math.abs(Date.now() - this.chimedAt) < 300) return;
      this.chimeContext = audioContext;
      this.chimeUntil = audioContext.currentTime + 0.3;
      this.chimedAt = Date.now();

      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      // Pleasant two-tone chime
      oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
      oscillator.frequency.setValueAtTime(1000, audioContext.currentTime + 0.1);

      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.3);

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.3);
    } catch (error) {
      console.error('Failed to play notification sound:', error);
    }
  }

  /**
   * Mark notification as read
   */
  markAsRead(notificationId) {
    const notifications = this.readStored();
    const index = notifications.findIndex(n => n.id === notificationId);
    if (index !== -1) {
      notifications[index].read = true;
      this.saveNotifications(notifications);
      return true;
    }
    return false;
  }

  /**
   * Mark all notifications as read
   */
  markAllAsRead() {
    const notifications = this.readStored();
    notifications.forEach(n => n.read = true);
    this.saveNotifications(notifications);
    return true;
  }

  /**
   * Delete notification
   */
  deleteNotification(notificationId) {
    // A keyed reminder leaves a tombstone behind. Removing it outright let the
    // next poll find its key free and announce the same task again, chime
    // and all, a minute after it was dismissed. The tombstone keeps its
    // createdAt, so the 30-day retention prunes it like any other record.
    const notifications = this.readStored()
      .map((n) =>
        n.id === notificationId && n.dedupeKey
          ? { id: n.id, dedupeKey: n.dedupeKey, createdAt: n.createdAt, read: true, deleted: true }
          : n
      )
      .filter((n) => n.deleted || n.id !== notificationId);
    this.saveNotifications(notifications);
    return true;
  }

  /**
   * Get unread count
   */
  getUnreadCount() {
    const notifications = this.getNotifications();
    return notifications.filter(n => !n.read).length;
  }

  /**
   * Check tasks for due date notifications
   */
  checkTaskDueDates() {
    const settings = this.getSettings();
    if (!settings.enabled || !settings.tasks.enabled) return;

    const tasks = localStorageService.getTasks();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = dayKey(today);

    const list = this.readStored();
    this.pass = { list, known: announcedIn(list), added: [] };
    try {
      this.remindDue(tasks, today, todayKey, settings);
    } finally {
      const { added } = this.pass;
      this.pass = null;
      if (added.length && !this.saveNotifications(list)) this.saveThoseThatFit(list, added.length);
    }
  }

  /**
   * After a refused write of the whole pass, as many of its reminders as fit are kept, the shortest first.
   * Their number is found by halving: a write for each one froze the page when a list held thousands.
   */
  saveThoseThatFit(list, added) {
    const kept = list.slice(added);
    const waiting = list.slice(0, added).reverse()
      .map((n) => ({ n, size: JSON.stringify(n).length }))
      .sort((a, b) => a.size - b.size)
      .map(({ n }) => n);
    let fit = 0;
    let refused = waiting.length;
    while (refused - fit > 1) {
      const tried = Math.floor((fit + refused) / 2);
      const chosen = new Set(waiting.slice(0, tried));
      if (this.saveNotifications([...list.slice(0, added).filter((n) => chosen.has(n)), ...kept])) fit = tried;
      else refused = tried;
    }
    waiting.slice(fit).forEach(({ dedupeKey }) => dedupeKey && this.unsaved.add(dedupeKey));
  }

  /** One reminder for each due task, added to the list of the check under way. */
  remindDue(tasks, today, todayKey, settings) {
    tasks.forEach(task => {
      if (!task.dueDate || task.completed) return;

      const dueDateParts = task.dueDate.split('T')[0].split('-').map(Number);
      const dueDate = new Date(dueDateParts[0], dueDateParts[1] - 1, dueDateParts[2]);
      dueDate.setHours(0, 0, 0, 0);

      // Rounded: across the spring clock change a day is 23 hours long, and
      // flooring made a task due tomorrow count as due today.
      const daysUntilDue = Math.round((dueDate - today) / (1000 * 60 * 60 * 24));

      // Overdue
      if (settings.tasks.overdue && daysUntilDue < 0) {
        this.createNotification(
          'task',
          'Task overdue',
          `${task.title} was due ${Math.abs(daysUntilDue)} day${Math.abs(daysUntilDue) !== 1 ? 's' : ''} ago`,
          { type: 'navigate', path: '/tasks' },
          { taskId: task.id },
          `task:${task.id}:overdue:${todayKey}`
        );
      }
      // Due today
      else if (daysUntilDue === 0) {
        this.createNotification(
          'task',
          'Task due today',
          `${task.title} is due today`,
          { type: 'navigate', path: '/tasks' },
          { taskId: task.id },
          `task:${task.id}:due-today:${todayKey}`
        );
      }
      // Due soon
      else if (daysUntilDue > 0 && daysUntilDue <= settings.tasks.dueDateReminder) {
        this.createNotification(
          'task',
          'Task due soon',
          `${task.title} is due in ${daysUntilDue} day${daysUntilDue !== 1 ? 's' : ''}`,
          { type: 'navigate', path: '/tasks' },
          { taskId: task.id },
          `task:${task.id}:due-soon:${todayKey}`
        );
      }
    });
  }

  /**
   * Start checking for notifications at intervals
   */
  startChecking() {
    // Never stack intervals: a second start would orphan the first handle and
    // leave a checker running that nothing can stop.
    this.stopChecking();

    // No early return when reminders are off: each check reads the switch, so one turned on in another tab is followed.
    // Check immediately
    this.checkTaskDueDates();

    // Then check every minute
    this.checkInterval = setInterval(() => {
      this.checkTaskDueDates();
    }, 60000); // 1 minute
  }

  /**
   * Stop checking for notifications
   */
  stopChecking() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }
}

export const notificationService = new NotificationService();
export default notificationService;

