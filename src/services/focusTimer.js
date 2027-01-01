// What happens when a focus timer phase runs out, wherever the app is when it
// does. The Focus page counts down itself; every other page leaves the timer
// to the shell, which finishes the phase through the same function, so a
// session is logged, chimed and streaked whether or not Focus is open.
import { toast } from 'sonner';
import { localStorageService } from './localStorage';
import { warnStorageFull } from '../lib/taskActions';
import { notificationService } from './notificationService';
import { DEFAULT_PRESETS, normalizePresetColor } from '../components/FocusTimer/presets';
import { focusToday } from '../lib/dashboard';
import { mergeStoredPresets, presetsToStore } from '../lib/presets';
import { longBreakDue, nextPhase, nextStamp, stampOf } from '../lib/timer';

export const PRESETS_KEY = 'focusTimerPresets';
export const SELECTED_PRESET_KEY = 'selectedFocusPreset';

// Ends closer together than this are one session seen twice: a session is at
// least a minute long, so two real ones never end nearer than that.
const SAME_SESSION_MS = 60_000;

// The last break end chimed in any tab, as { key, at }. Not `zephyr`-prefixed, so a backup leaves it out.
const BREAK_CHIMED_KEY = 'focusTimerBreakChimed';
export const BREAK_END_CHANNEL = 'zephyr:break-end';

// Without Web Locks, tabs announce the break end they chime on one channel.
const breakChannel =
  typeof navigator !== 'undefined' && !navigator.locks && typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel(BREAK_END_CHANNEL)
    : null;
let heardBreakEnd = null;
if (breakChannel) breakChannel.onmessage = (event) => { heardBreakEnd = { key: event.data, at: Date.now() }; };

// One break is chimed again only after a minute, as no break is shorter: a count reused after a skipped session or cleared data still chimes.
const sameBreakEnd = (seen, key) =>
  Boolean(seen) && seen.key === key && Math.abs(Date.now() - (Number(seen.at) || 0)) < SAME_SESSION_MS;

const readBreakChimed = () => {
  try {
    return JSON.parse(localStorage.getItem(BREAK_CHIMED_KEY));
  } catch {
    return null;
  }
};

/** Claims the chime for the break end `key` in the stored marker; false when some tab already gave it. */
const claimBreakEnd = (key) => {
  if (sameBreakEnd(readBreakChimed(), key)) return false;
  try {
    localStorage.setItem(BREAK_CHIMED_KEY, JSON.stringify({ key, at: Date.now() }));
  } catch {
    // A full storage still chimes, as before the marker.
  }
  return true;
};

/** Runs `chime` once per break end across tabs: under a Web Lock, else after the channel, else as it always did. */
const chimeOncePerBreakEnd = (key, chime) => {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    navigator.locks
      .request(`${BREAK_END_CHANNEL}:${key}`, { ifAvailable: true }, (lock) => {
        if (lock && claimBreakEnd(key)) chime();
      })
      .catch((error) => console.error('Failed to chime the break end:', error));
    return;
  }
  if (breakChannel) {
    if (sameBreakEnd(heardBreakEnd, key) || !claimBreakEnd(key)) return;
    breakChannel.postMessage(key);
  }
  chime();
};

const LENGTH_KEYS = ['workTime', 'shortBreak', 'longBreak'];
const isLength = (value) => Number(value) > 0 && Number.isFinite(Number(value));

// A length that is not a positive number, which a backup can bring in, reads as the built-in one, or Pomodoro's.
const withLengths = (preset) => {
  if (LENGTH_KEYS.every((key) => isLength(preset[key]))) return preset;
  const builtIn = DEFAULT_PRESETS.find((d) => d.id === preset.id) || DEFAULT_PRESETS[0];
  const fixed = { ...preset };
  LENGTH_KEYS.forEach((key) => {
    if (!isLength(fixed[key])) fixed[key] = builtIn[key];
  });
  return fixed;
};

/** Saved presets: the built-ins with any stored edits, then the custom ones. */
export function readPresets() {
  try {
    // Inside the try: a browser that blocks site data throws on the read itself.
    const saved = localStorage.getItem(PRESETS_KEY);
    if (!saved) return [...DEFAULT_PRESETS];
    // An entry that is not a record is skipped, so the presets around it still load.
    const parsed = JSON.parse(saved)
      .filter((p) => !!p && typeof p === 'object' && !Array.isArray(p))
      .map((p) => ({
        ...p,
        color: normalizePresetColor(p.color),
      }));
    return mergeStoredPresets(parsed, DEFAULT_PRESETS).map(withLengths);
  } catch (error) {
    console.error('Failed to load presets:', error);
    return [...DEFAULT_PRESETS];
  }
}

/** Stores the presets worth keeping. False if the browser did not take them. */
export const savePresets = (presets) =>
  localStorageService.saveValue(PRESETS_KEY, JSON.stringify(presetsToStore(presets, DEFAULT_PRESETS)));

// The end of the last session that could not be saved.
let unsavedEnd = null;
// The end of the last break announced while the timer could not be saved.
let unsavedBreakEnd = null;
// The end of the last session whose day the streak could not take.
let unsavedStreakEnd = null;

/** Counts the day the session ended on, which is not always today. */
const updateStreak = (endedAt) => {
  const day = new Date(endedAt);
  const existing = localStorageService.getFocusStreak();
  let last = existing.lastDate ? new Date(existing.lastDate) : null;
  // A last day after today, left by a clock that ran ahead, reads as today, as in activeStreak.
  const now = new Date();
  if (last && new Date(last).setHours(0, 0, 0, 0) > new Date(now).setHours(0, 0, 0, 0)) last = now;
  let count = 1;

  if (last) {
    // Calendar days between the two dates, from midnight to midnight and
    // rounded, so the 25-hour day in October does not count as two.
    const diff = Math.round(
      (new Date(day).setHours(0, 0, 0, 0) - new Date(last).setHours(0, 0, 0, 0)) / 86400000
    );
    if (diff <= 0) {
      // Never let a late-arriving earlier session move the streak backwards.
      if (diff < 0) return;
      count = existing.count || 1;
    } else if (diff === 1) {
      count = (existing.count || 0) + 1;
    }
  }

  // A streak that stays as it is is not written again, so no tab hears a change that is none.
  if (count === existing.count && day.toDateString() === existing.lastDate) return;
  if (localStorageService.saveFocusStreak({ count, lastDate: day.toDateString() })) return;
  // Said once per session, as the shell comes back every second while the timer is not saved either.
  if (unsavedStreakEnd === endedAt) return;
  unsavedStreakEnd = endedAt;
  warnStorageFull();
};

/**
 * Finishes the phase that ran out at `endedAt` and saves where the timer goes
 * next, before anything renders, so a page change in between can never finish
 * the same phase twice. Returns the next phase for the Focus page to show.
 */
export function finishPhase({
  isBreak,
  completed,
  preset,
  selectedPreset,
  sessionTask,
  autoStartBreaks,
  autoStartFocus,
  endedAt = Date.now(),
  sessionLength,
  actedAt = 0,
}) {
  const { workTime, shortBreak: breakTime, longBreak: longBreakTime } = preset;
  // The ended focus session is logged at the length it ran; the next phase takes the preset's.
  const logged = sessionLength ?? workTime;
  const every = preset.sessionsUntilLongBreak || 4;
  const phase = nextPhase({
    isBreak,
    completed,
    every,
    workTime,
    breakTime,
    longBreakTime,
    autoStartBreaks,
    autoStartFocus,
    endedAt,
    now: Date.now(),
  });
  // `total` is the next phase's full length, which it keeps even when the
  // preset is edited while it runs; `longBreak` says which break it is.
  const longBreak = phase.isBreak && longBreakDue(phase.sessionsCompleted, every);
  // Read before the save below, which would hide that another tab already finished this break.
  const before = localStorageService.getTimerState();
  const next = {
    ...phase,
    longBreak,
    total: phase.isBreak ? (longBreak ? longBreakTime : breakTime) : workTime,
    // Stamped with the end itself, so a tab that notices it late cannot undo what was done since.
    actedAt: nextStamp(endedAt, stampOf(before), actedAt),
  };

  const saveNext = () => localStorageService.saveTimerState({
    timeLeft: next.timeLeft,
    isRunning: next.isRunning,
    isBreak: next.isBreak,
    pomodorosCompleted: next.sessionsCompleted,
    workTime,
    breakTime,
    longBreakTime,
    sessionTotal: next.total,
    longBreak,
    focusTask: sessionTask,
    actedAt: next.actedAt,
  });

  if (isBreak) {
    const kept = saveNext();
    // The other tab moved the timer on to focus and gave the chime already.
    if (before?.isBreak === false) return next;
    // A timer the full storage did not take brings the shell back here every second, and once is enough. The Focus
    // page and the shell read the same end a moment apart, and no break is shorter than a minute.
    if (unsavedBreakEnd !== null && Math.abs(unsavedBreakEnd - endedAt) < SAME_SESSION_MS) return next;
    if (!kept) unsavedBreakEnd = endedAt;
    // The break's count, from the stored timer every tab shares: the same for one break whatever each tab's clock says.
    const key = String(before?.pomodorosCompleted ?? completed);
    chimeOncePerBreakEnd(key, () => {
      notificationService.showOsNotification('timer', 'Break over', next.isRunning ? 'The next session has started.' : 'The next session is ready when you are.');
      // The break end writes no notification record, so its chime has to be
      // asked for directly or the timer simply goes quiet.
      notificationService.playChime('timer');
      // The system notification may be denied and the sound off, so the app says it too.
      toast.success('Break over', { description: next.isRunning ? 'The next session has started.' : 'The next session is ready when you are.' });
    });
    return next;
  }

  const endedIso = new Date(endedAt).toISOString();
  const sessions = localStorageService.getFocusSessions();
  // Two open tabs each see the same session run out, a moment apart. The
  // second finds it already logged and leaves the log and the chime to the
  // first; counting the logged session's day again changes nothing, and
  // mends a streak the first did not get to write. A session acted on after
  // the logged one is another one, whose end a clock put back made look the same.
  const alreadyLogged = sessions.find(
    (s) => s.type !== 'break' && Math.abs(new Date(s.date).getTime() - endedAt) < SAME_SESSION_MS && !(s.actedAt < actedAt)
  );
  // The timer moves on only after the session is logged, so a tab that ends in between leaves it for the next start to finish.
  if (alreadyLogged) {
    updateStreak(new Date(alreadyLogged.date).getTime());
    saveNext();
    return next;
  }
  sessions.push({ date: endedIso, duration: logged, type: 'work', task: sessionTask, actedAt });
  if (!localStorageService.saveFocusSessions(sessions)) {
    saveNext();
    // The session is not in the log, so nothing may count it or call it saved. A storage too full for the
    // timer itself brings the shell back here every second, and once is enough.
    if (unsavedEnd === endedAt) return next;
    unsavedEnd = endedAt;
    const reason = localStorageService.writeRefused
      ? 'This browser is not letting Zephyr save.'
      : 'Storage is full. Delete something so the next one is kept.';
    notificationService.createNotification('timer', 'Session not saved', reason, { type: 'navigate', path: '/focus' }, {}, `timer:complete:${endedAt}`);
    notificationService.showOsNotification('timer', 'Session not saved', reason);
    toast.error('Session not saved', { id: 'session-not-saved', description: reason, duration: 8000 });
    return next;
  }
  localStorageService.saveOnboarding({ focusStarted: true });
  updateStreak(endedAt);
  localStorageService.saveLastSession({
    presetId: selectedPreset,
    duration: logged,
    task: sessionTask,
    completedAt: endedIso,
  });
  saveNext();

  // Only a break that is still ahead is worth announcing. One that already
  // ran out while no one was looking is over, and the next session waits.
  const doneToday = focusToday(sessions).sessions;
  const after = next.isBreak ? 'Time for a break.' : 'Ready for the next one.';
  const summary = `${doneToday} session${doneToday !== 1 ? 's' : ''} today. ${after}`;

  notificationService.createNotification(
    'timer',
    'Session complete',
    summary,
    { type: 'navigate', path: '/focus' },
    {},
    // Every finished session is its own event. Without a key these fell
    // into the 60s same-title duplicate guard, which swallowed the record
    // and with it the chime whenever two sessions landed close together.
    `timer:complete:${endedAt}`
  );
  notificationService.showOsNotification('timer', 'Session complete', summary);

  // An in-app toast as well as the OS notification, which the browser may
  // have denied. When the session was tied to a task, finishing it is one
  // click from here instead of a trip back to the task list.
  if (sessionTask?.id) {
    toast.success('Session complete', {
      description: sessionTask.title,
      duration: 8000,
      action: {
        label: 'Mark done',
        // The task as focused picks it among old tasks sharing its id; a refused write says so and keeps the notice.
        onClick: (event) => {
          if (localStorageService.updateTask(sessionTask.id, { completed: true }, sessionTask)) return;
          if (!localStorageService.getTasks().some((t) => t.id === sessionTask.id)) return;
          warnStorageFull();
          event?.preventDefault();
        },
      },
    });
  } else {
    toast.success('Session complete', { description: after });
  }

  return next;
}

/**
 * Finishes a phase that ran out while the Focus page was not open, from the
 * saved timer alone. Returns true when it finished one.
 */
export function finishExpiredPhase(now = Date.now()) {
  const state = localStorageService.getTimerState();
  if (!state?.isRunning || !state.lastSaved) return false;
  const endedAt = state.lastSaved + (Number(state.timeLeft) || 0) * 1000;
  // A save time that is not a number, or an end no date can hold, is not a phase that ran out.
  if (typeof state.lastSaved !== 'number' || Number.isNaN(new Date(endedAt).getTime())) return false;
  if (endedAt > now) return false;

  const presets = readPresets();
  const selectedPreset = localStorage.getItem(SELECTED_PRESET_KEY) || 'pomodoro';
  const chosen = presets.find((p) => p.id === selectedPreset) || presets[0];
  // The lengths the running session was started with, which a preset edit
  // since then must not change.
  const preset = {
    ...chosen,
    workTime: state.isBreak ? (state.workTime ?? chosen.workTime) : chosen.workTime,
    shortBreak: state.breakTime ?? chosen.shortBreak,
    longBreak: state.longBreakTime ?? chosen.longBreak,
  };
  const settings = localStorageService.getSettings() || {};

  finishPhase({
    isBreak: Boolean(state.isBreak),
    completed: state.pomodorosCompleted || 0,
    preset,
    selectedPreset,
    sessionTask: state.focusTask || null,
    autoStartBreaks: Boolean(settings.autoStartBreaks),
    autoStartFocus: Boolean(settings.autoStartFocus),
    endedAt,
    sessionLength: state.isBreak ? undefined : (state.workTime ?? chosen.workTime),
    actedAt: stampOf(state),
  });
  return true;
}
