import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Clock, Target, Timer as TimerIcon } from 'lucide-react';
import { localStorageService, STORAGE_KEYS } from '../../services/localStorage';
import { notificationService } from '../../services/notificationService';
import { DEFAULT_PRESETS, THEME_COLOR_OPTIONS, toHexColor } from './presets';
import { ROUTE_META } from '../../routes/meta';

import { formatTime } from '../../lib/time';
import { longBreakDue as isLongBreakDue, nextStamp, stampOf } from '../../lib/timer';
import { useStoreValue } from '../../hooks/useStore';
import { countdownTitle } from '../../hooks/useTimerTitle';
import { finishPhase, PRESETS_KEY, readPresets, savePresets, SELECTED_PRESET_KEY } from '../../services/focusTimer';
import { warnStorageFull } from '../../lib/taskActions';
import { shortcutKey } from '../../lib/utils';

// Re-exported so the Focus page keeps importing it from here.
export { formatTime };

// Read as booleans, so the timer's once-a-second save does not hand the
// component a fresh settings object and a second render each tick.
const readAutoStartBreaks = () => Boolean(localStorageService.getSettings()?.autoStartBreaks);
const readAutoStartFocus = () => Boolean(localStorageService.getSettings()?.autoStartFocus);

/** Asks once for system notifications, called only when a session is started, as browsers want a click or key press first. */
function askToNotify() {
  // Only the timer shows system notifications, so it asks only while Settings has them on.
  if (!notificationService.allows('timer')) return;
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}

/** The preset a timer runs on, or the first when its own is gone. */
const chosenPreset = ({ presets, selectedPreset }) => presets.find((p) => p.id === selectedPreset) || presets[0];

/** How long a phase of `preset` runs: focus, the short break or the long one. */
const lengthOf = (preset, isBreak, long) =>
  isBreak ? (long ? preset.longBreak : preset.shortBreak) : preset.workTime;

/**
 * The persisted timer, resolved against the wall clock so a session that ran
 * out while the tab was closed comes back finished rather than frozen.
 *
 * Read before the first render rather than from a mount effect: the effect
 * painted a default 25:00 first, and it restored the preset after the timer,
 * which made the preset-change effect below reset the clock it had just
 * restored.
 */
// Two tabs running one session show the same clock, give or take this many seconds.
const PAUSE_SPREAD = 5;

// The oldest version saves no phase length: a clock at one of its full lengths is a tab that never started, not a pause.
const idleLengths = (saved) => (saved.isBreak ? [saved.breakTime, saved.longBreakTime] : [saved.workTime]).map(Number);

// A browser that blocks site data throws on the read; the page then starts on the default preset.
const readSelectedPreset = () => {
  try {
    return localStorage.getItem(SELECTED_PRESET_KEY) || 'pomodoro';
  } catch {
    return 'pomodoro';
  }
};

/** The timer of a first visit: a full focus session of the chosen preset, at rest, with no task. */
function freshTimer() {
  const presets = readPresets();
  const selectedPreset = readSelectedPreset();
  const preset = presets.find((p) => p.id === selectedPreset) || presets[0];
  return {
    presets,
    selectedPreset,
    timeLeft: preset.workTime,
    isRunning: false,
    isBreak: false,
    sessionsCompleted: 0,
    sessionTask: null,
    expiredAt: null,
    phaseTotal: preset.workTime,
    longBreak: false,
    actedAt: 0,
  };
}

function readPersistedTimer() {
  const base = freshTimer();
  const preset = chosenPreset(base);

  const state = localStorageService.getTimerState();
  if (!state) return base;

  const isBreak = Boolean(state.isBreak);
  // Timers saved before the break kind was stored derive it from the count.
  const longBreak = isBreak && (typeof state.longBreak === 'boolean'
    ? state.longBreak
    : isLongBreakDue(state.pomodorosCompleted || 0, preset.sessionsUntilLongBreak || 4));
  const restored = {
    ...base,
    isBreak,
    sessionsCompleted: state.pomodorosCompleted || 0,
    sessionTask: state.focusTask || null,
    longBreak,
    // The length the saved phase started with, which a preset edit since then
    // does not change.
    phaseTotal: Number(state.sessionTotal) || lengthOf(preset, isBreak, longBreak),
    actedAt: stampOf(state),
  };

  if (state.isRunning && state.lastSaved) {
    // A save after now, left by a clock set back, takes nothing off, as in timerSnapshot.
    const elapsed = Math.max(0, Math.floor((Date.now() - state.lastSaved) / 1000));
    const timeLeft = Math.max(0, state.timeLeft - elapsed);
    return {
      ...restored,
      timeLeft,
      isRunning: timeLeft > 0,
      // When it ran out, so an automatic next phase starts from then.
      expiredAt: timeLeft === 0 && state.timeLeft > 0 ? state.lastSaved + state.timeLeft * 1000 : null,
    };
  }

  return { ...restored, timeLeft: state.timeLeft || preset.workTime };
}

/** The stored timer when someone acted on it after `actedAt`, in another tab or in the shell, else null. */
const readNewerTimer = (actedAt) =>
  stampOf(localStorageService.getTimerState()) > actedAt ? readPersistedTimer() : null;

/** A stamp for an act right now, above the stored one and the page's own. */
const stampNow = (actedAt) => nextStamp(Date.now(), stampOf(localStorageService.getTimerState()), actedAt);

/**
 * All of the focus timer's state and behaviour: the countdown, session
 * bookkeeping, persistence to localStorage, the tab title, the fullscreen flag
 * and preset CRUD. The component that calls this renders the result and does
 * nothing else.
 *
 * The countdown anchors to a wall-clock end time rather than counting down a
 * variable, because browsers throttle `setInterval` in background tabs. The
 * whole point of a focus timer is that it stays right while you are looking at
 * something else.
 */
export function usePomodoro() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state: arrival } = useLocation();
  const [restored] = useState(readPersistedTimer);
  const [timeLeft, setTimeLeft] = useState(restored.timeLeft);
  const [isRunning, setIsRunning] = useState(restored.isRunning);
  const [isBreak, setIsBreak] = useState(restored.isBreak);
  const [sessionsCompleted, setSessionsCompleted] = useState(
    restored.sessionsCompleted
  );
  const [selectedPreset, setSelectedPreset] = useState(restored.selectedPreset);
  const [presets, setPresets] = useState(restored.presets);
  const [sessionTask, setSessionTask] = useState(restored.sessionTask);
  // The full length of the phase under way, fixed when it starts. Editing the
  // preset mid-session changes the next phase, never this one: the countdown,
  // the sun and the logged duration all keep to the length it began with.
  const [phaseTotal, setPhaseTotal] = useState(restored.phaseTotal);
  // Whether the break under way is the long one. Kept rather than derived
  // from the count: a break reached by skipping a session is short, even when
  // the count still says the long break (the one just taken) is due.
  const [longBreak, setLongBreak] = useState(restored.longBreak);
  // When someone last acted on this timer. Every open Focus page follows the newest act.
  const [actedAt, setActedAt] = useState(restored.actedAt);
  // The end of a phase that ran out unseen, until it is finished.
  const [expiredAt, setExpiredAt] = useState(restored.expiredAt);
  // The preset chosen while a focus session is under way, until the question about it is answered.
  const [askedPreset, setAskedPreset] = useState(null);
  // A task arrived for while a focus session with time gone runs on another one, until that is answered.
  const [askedTask, setAskedTask] = useState(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [editingPreset, setEditingPreset] = useState(null);
  const [newPresetName, setNewPresetName] = useState('');
  const editingPresetHex = useMemo(
    () => toHexColor(editingPreset?.color || THEME_COLOR_OPTIONS[0]),
    [editingPreset]
  );
  // The colour picker's draft follows whichever preset is open. Reset during
  // render rather than from an effect, so the picker never shows the previous
  // preset's colour for a frame.
  const [presetColorDraft, setPresetColorDraft] = useState(editingPresetHex);
  const [colorDraftFor, setColorDraftFor] = useState(editingPresetHex);
  if (colorDraftFor !== editingPresetHex) {
    setColorDraftFor(editingPresetHex);
    setPresetColorDraft(editingPresetHex);
  }
  const timerContainerRef = useRef(null);
  const [circumference, setCircumference] = useState(2 * Math.PI * 180);
  const originalTitleRef = useRef(null);
  const [hasAutoStarted, setHasAutoStarted] = useState(false);
  // Counts finished phases, so the countdown re-anchors after every one, even
  // when an automatic start leaves it running in the same kind of phase.
  const [phaseCount, setPhaseCount] = useState(0);
  const [autoStartBreaks] = useStoreValue(readAutoStartBreaks);
  const [autoStartFocus] = useStoreValue(readAutoStartFocus);

  const currentPreset = chosenPreset({ presets, selectedPreset });
  // The preset as the list held it when the editor opened, so Save writes only what was changed here.
  const [presetOpened, setPresetOpened] = useState(null);
  if ((editingPreset?.id ?? null) !== (presetOpened?.id ?? null)) {
    setPresetOpened(editingPreset && (presets.find((p) => p.id === editingPreset.id) || editingPreset));
  }
  const workTime = currentPreset.workTime;
  const breakTime = currentPreset.shortBreak;
  const longBreakTime = currentPreset.longBreak;

  /** Shows a timer read from storage in place of this page's own. Not an act, so it makes no stamp. */
  const takeOver = (timer) => {
    setPresets(timer.presets);
    setSelectedPreset(timer.selectedPreset);
    setTimeLeft(timer.timeLeft);
    setIsRunning(timer.isRunning);
    setIsBreak(timer.isBreak);
    setSessionsCompleted(timer.sessionsCompleted);
    setSessionTask(timer.sessionTask);
    setPhaseTotal(timer.phaseTotal);
    setLongBreak(timer.longBreak);
    setActedAt(timer.actedAt);
    setExpiredAt(timer.expiredAt);
    // The question was about the timer shown until now.
    setAskedPreset(null);
    setAskedTask(null);
    // The countdown anchors again, or it would run on to the end it had.
    setPhaseCount((n) => n + 1);
  };

  /** Takes over a newer stored timer, if there is one, and returns it. */
  const followNewer = () => {
    const newer = readNewerTimer(actedAt);
    if (newer) takeOver(newer);
    return newer;
  };
  /** Lets go of the session when another tab deleted all data: the page stands as on a first visit, unless a newer timer was stored since. */
  const forget = () => followNewer() || takeOver({ ...freshTimer(), actedAt: stampNow(actedAt) });
  // Read by the effects below, which must not run again on every render.
  const followNewerRef = useRef(followNewer);
  const forgetRef = useRef(forget);
  useEffect(() => {
    followNewerRef.current = followNewer;
    forgetRef.current = forget;
  });

  // `endedAt` is when the phase really ran out, which a background tab or a
  // closed one learns late; lib/timer decides what comes next from it.
  const handleComplete = useCallback((endedAt = Date.now()) => {
    const next = finishPhase({
      isBreak,
      completed: sessionsCompleted,
      // A finished focus session is logged at the length it started with; the
      // next phase takes the preset as it is now.
      preset: currentPreset,
      sessionLength: isBreak ? undefined : phaseTotal,
      selectedPreset,
      sessionTask,
      autoStartBreaks,
      autoStartFocus,
      endedAt,
      actedAt,
    });
    setActedAt(next.actedAt);
    setExpiredAt(null);
    setAskedPreset(null);
    setAskedTask(null);
    setSessionsCompleted(next.sessionsCompleted);
    setIsBreak(next.isBreak);
    setTimeLeft(next.timeLeft);
    setPhaseTotal(next.total);
    setLongBreak(next.longBreak);
    setIsRunning(next.isRunning);
    setPhaseCount((n) => n + 1);
  }, [isBreak, sessionsCompleted, currentPreset, phaseTotal, selectedPreset, sessionTask, autoStartBreaks, autoStartFocus, actedAt]);

  // A session that ran out while the tab was closed still owes its completion
  // work: the streak, the session log and the notification. It is finished as
  // of when it ran out, so an automatic next phase has already been running.
  const finishedRef = useRef(null);
  useEffect(() => {
    if (!expiredAt || finishedRef.current === expiredAt) return;
    finishedRef.current = expiredAt;
    handleComplete(expiredAt);
  }, [expiredAt, handleComplete]);

  const toldUnsavedRef = useRef(false);
  // The phase under way is saved at the length it started with, so a preset
  // edit cannot change it for the shell either (finishExpiredPhase keeps the
  // saved lengths); the other phases carry the preset as it is now.
  useEffect(() => {
    // Another page acted since: its timer is shown, not written over.
    if (followNewerRef.current()) return;
    const longNow = isBreak && longBreak;
    const kept = localStorageService.saveTimerState({
      timeLeft,
      isRunning,
      isBreak,
      pomodorosCompleted: sessionsCompleted,
      workTime: isBreak ? workTime : phaseTotal,
      breakTime: isBreak && !longNow ? phaseTotal : breakTime,
      longBreakTime: longNow ? phaseTotal : longBreakTime,
      sessionTotal: phaseTotal,
      longBreak: longNow,
      focusTask: sessionTask,
      actedAt,
    });
    // Said once, not every second. A browser that blocks site data was named when the app opened.
    if (!kept && isRunning && !isBreak && !toldUnsavedRef.current && !localStorageService.writeRefused) {
      toldUnsavedRef.current = true;
      toast.error('Timer not saved', { id: 'timer-not-saved', description: 'Storage is full. Keep this page open, or delete something.', duration: 8000 });
    }
    if (kept) toldUnsavedRef.current = false;
  }, [timeLeft, isRunning, isBreak, longBreak, sessionsCompleted, workTime, breakTime, longBreakTime, phaseTotal, sessionTask, actedAt]);

  // Inbound intent (task -> focus, resume, auto-start). Answered during render
  // so the session name and a `start=1` countdown are already right in the
  // first paint after the navigation; handledIntent records which query string
  // this render answered so it runs once per arrival. The task comes in the
  // router's state, or by its id where a link can be opened in a new tab: its
  // title must never be part of an address.
  const intent = searchParams.toString();
  const [handledIntent, setHandledIntent] = useState(null);
  // A phase that ran out while the tab was closed is finished first, or `start=1` read an expired break as a waiting one.
  const expiryPending = expiredAt !== null;
  // An arrival is an act like any other, so what another page did since comes first.
  const arrivedOn = intent && intent !== handledIntent && !expiryPending ? readNewerTimer(actedAt) : null;
  if (arrivedOn) takeOver(arrivedOn);
  if (intent !== handledIntent && !expiryPending && !arrivedOn) {
    setHandledIntent(intent);

    const linked = searchParams.get('task');
    const task = arrival?.task ?? (linked && localStorageService.getTasks().find((t) => t.id === linked));
    const named = task?.title ? { id: task.id || null, title: task.title }
      : searchParams.get('resume') === '1' ? localStorageService.getLastSession()?.task : null;
    const other = named && sessionTask && (named.id || sessionTask.id ? named.id !== sessionTask.id : named.title !== sessionTask.title);
    // Focus time already gone on another task is not handed to this one unasked.
    const ask = other && !isBreak && (isRunning || timeLeft !== phaseTotal);

    if (ask) {
      setAskedTask(named);
    } else if (task?.title) {
      setSessionTask({
        id: task.id || null,
        title: task.title
      });
      setActedAt(stampNow(actedAt));
    } else if (searchParams.get('resume') === '1') {
      const last = localStorageService.getLastSession();
      if (last?.task) {
        setSessionTask(last.task);
        setActedAt(stampNow(actedAt));
      }
    }

    // "Start a focus session" means focus: a break that is only waiting (not
    // under way) gives way to it. Every arrival starts the timer, not just the
    // first one on this page, except one that waits on the question above.
    if (!ask && searchParams.get('start') === '1') {
      if (isBreak && !isRunning && timeLeft === phaseTotal) {
        setIsBreak(false);
        setLongBreak(false);
        setTimeLeft(workTime);
        setPhaseTotal(workTime);
      }
      setIsRunning(true);
      setActedAt(stampNow(actedAt));
      setHasAutoStarted(true);
    }
  }

  // Once answered, the intent leaves the address bar. Left there, `?start=1`
  // started the timer again on every reload.
  useEffect(() => {
    if (intent && !expiryPending) setSearchParams({}, { replace: true, preventScrollReset: true });
  }, [intent, expiryPending, setSearchParams]);

  // The onboarding flag is a write to storage, so it waits for the commit.
  useEffect(() => {
    if (!hasAutoStarted) return;
    localStorageService.saveOnboarding({ focusStarted: true });
    notificationService.unlockSound();
    askToNotify();
  }, [hasAutoStarted]);

  // Keep a ref of the latest timeLeft so the ticking effect can anchor to
  // wall-clock time without re-running on every second.
  const timeLeftRef = useRef(timeLeft);
  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  // Read by the tick, so a task or setting change mid-session never moves the end time.
  const handleCompleteRef = useRef(handleComplete);
  useEffect(() => {
    handleCompleteRef.current = handleComplete;
  }, [handleComplete]);

  const endAtRef = useRef(0);
  useEffect(() => {
    if (!isRunning) return undefined;

    // Anchor the session to a wall-clock end time. Browsers throttle
    // setInterval in background tabs, so remaining time is computed from
    // Date.now() on every tick instead of counted down, so there is no drift.
    let endAt = Date.now() + timeLeftRef.current * 1000;
    endAtRef.current = endAt;
    let lastTick = Date.now();
    let lastBeat = performance.now();
    let completed = false;
    const tick = () => {
      if (completed) return;
      // Ended, reset or started anew elsewhere: that timer is followed, and this countdown is over.
      if (followNewerRef.current()) return;
      const now = Date.now();
      const beat = performance.now();
      // A wall clock behind the page's own steady one was set back: the end moves back with it, so no time is added.
      const setBack = lastTick + (beat - lastBeat) - now;
      if (setBack > 1000) {
        endAt -= setBack;
        endAtRef.current = endAt;
      }
      lastTick = now;
      lastBeat = beat;
      const remaining = Math.max(0, Math.round((endAt - now) / 1000));
      setTimeLeft(remaining);
      if (remaining === 0) {
        completed = true;
        handleCompleteRef.current(endAt);
      }
    };

    const interval = setInterval(tick, 1000);
    // Resync the display the moment the tab becomes visible again, and on the
    // mini timer's unthrottled beat while the tab sits in the background.
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('zephyr:tick', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('zephyr:tick', tick);
    };
  }, [isRunning, phaseCount]);

  // The list follows another tab. A chosen preset that is gone gives way to the first one, for a timer at rest at once.
  const followPresets = () => {
    const stored = readPresets();
    setPresets(stored);
    if (stored.some((p) => p.id === selectedPreset)) return;
    setSelectedPreset(stored[0].id);
    if (!isRunning && timeLeft === phaseTotal) {
      const length = lengthOf(stored[0], isBreak, longBreak);
      setTimeLeft(length);
      setPhaseTotal(length);
    }
  };
  const followPresetsRef = useRef(followPresets);
  useEffect(() => {
    followPresetsRef.current = followPresets;
  });

  // What another page does to the timer shows here at once, or as soon as this tab is looked at again.
  useEffect(() => {
    const onStorage = (event) => {
      // Only Delete all data removes the stored timer.
      if (event.key === STORAGE_KEYS.TIMER_STATE && event.newValue === null) forgetRef.current();
      else if (event.key === STORAGE_KEYS.TIMER_STATE) followNewerRef.current();
      if (event.key === PRESETS_KEY) followPresetsRef.current();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') followNewerRef.current();
    };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // A tab still on the version before stamps nothing: its pause of this same phase holds here too, or this tab finished and logged the session the user paused.
  useEffect(() => {
    if (!isRunning) return undefined;
    const onStorage = (event) => {
      if (event.key !== STORAGE_KEYS.TIMER_STATE || !event.newValue) return;
      let saved = null;
      try {
        saved = JSON.parse(event.newValue);
      } catch {
        return;
      }
      if (!saved || 'actedAt' in saved || saved.isRunning !== false || Boolean(saved.isBreak) !== isBreak) return;
      if ((saved.pomodorosCompleted || 0) !== sessionsCompleted) return;
      // A tab that was not running this session saves too, when its preset or task changes: its clock stands elsewhere.
      const left = Number(saved.timeLeft);
      const here = (endAtRef.current - Date.now()) / 1000;
      if (saved.sessionTotal != null ? saved.sessionTotal !== phaseTotal : idleLengths(saved).includes(left)) return;
      if (!(left > 0) || Math.abs(left - here) > PAUSE_SPREAD) return;
      setIsRunning(false);
      setTimeLeft(left);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [isRunning, isBreak, sessionsCompleted, phaseTotal]);

  // Show the countdown in the browser tab while a session is running, so
  // the timer stays visible when you switch tabs to do the actual work.
  // Pausing puts back the Focus page's own title. It used to put back
  // whatever title was there when the countdown began, and arriving from Help
  // with a session running left the Focus page called "Help & FAQ".
  useEffect(() => {
    if (isRunning) {
      originalTitleRef.current = true;
      document.title = countdownTitle(timeLeft, isBreak);
    } else if (originalTitleRef.current) {
      document.title = ROUTE_META['/focus'].title;
      originalTitleRef.current = null;
    }
  }, [isRunning, timeLeft, isBreak]);

  useEffect(() => {
    const root = document.documentElement;
    if (isFullScreen) {
      document.body.style.overflow = 'hidden';
      root.dataset.fullscreen = '';
    } else {
      document.body.style.overflow = '';
      delete root.dataset.fullscreen;
    }
    return () => {
      document.body.style.overflow = '';
      delete root.dataset.fullscreen;
    };
  }, [isFullScreen]);

  // Calculate circumference based on container size
  useEffect(() => {
    const updateCircumference = () => {
      if (timerContainerRef.current) {
        const containerSize = timerContainerRef.current.offsetWidth;
        // Radius is 45% of container, so calculate: 2 * PI * (containerSize * 0.45)
        const radius = containerSize * 0.45;
        setCircumference(2 * Math.PI * radius);
      }
    };

    updateCircumference();
    window.addEventListener('resize', updateCircumference);
    return () => window.removeEventListener('resize', updateCircumference);
  }, []);

  /** The timer as it stands, after taking over what another page did since. Every act starts from it. */
  const standing = () =>
    followNewer() ?? { presets, selectedPreset, timeLeft, isRunning, isBreak, phaseTotal, longBreak, actedAt, expiredAt };

  /** Stamps an act on the timer `at`, as `standing` gave it. */
  const stampAct = (at) => setActedAt(stampNow(at.actedAt));

  /** True when the page showed a timer at rest while one runs, or ran out, elsewhere: the press meant what was shown. */
  const pressedOnStale = (at) => Boolean(at.expiredAt) || (!isRunning && at.isRunning);

  const toggleTimer = () => {
    const start = !isRunning;
    if (start) {
      localStorageService.saveOnboarding({ focusStarted: true });
      notificationService.unlockSound();
      askToNotify();
    }
    const at = standing();
    // The button said Start or Pause, and the timer may stand that way already.
    if (at.expiredAt || at.isRunning === start) return;
    stampAct(at);
    setIsRunning(start);
  };

  // A phase starting afresh takes the preset's length as it is now.
  const startPhaseAt = (length) => {
    setTimeLeft(length);
    setPhaseTotal(length);
  };

  const resetTimer = () => {
    const at = standing();
    if (pressedOnStale(at)) return;
    stampAct(at);
    setIsRunning(false);
    startPhaseAt(lengthOf(chosenPreset(at), at.isBreak, at.longBreak));
  };

  // Skipping is not finishing. It moves on to the next phase and records
  // nothing: no session in the log, no streak, no notification. It used to
  // call handleComplete, so five quick skips logged five 25-minute sessions.
  // A skipped session is not counted, so the long break it could fall on is
  // the one already taken: the break after it is always the short one.
  const skipSession = () => {
    const at = standing();
    if (pressedOnStale(at)) return;
    // A focus session that has not started has nothing to skip, from any button or key.
    if (!at.isBreak && at.timeLeft === at.phaseTotal) return;
    const preset = chosenPreset(at);
    stampAct(at);
    setIsRunning(false);
    setLongBreak(false);
    if (at.isBreak) {
      setIsBreak(false);
      startPhaseAt(preset.workTime);
    } else {
      setIsBreak(true);
      startPhaseAt(preset.shortBreak);
    }
  };

  /** Points the session at a task, or at none, and leaves the clock alone. */
  const chooseTask = (task) => {
    const at = standing();
    if (at.expiredAt) return;
    stampAct(at);
    setSessionTask(task);
  };

  const currentSessionTime = phaseTotal;
  const progress = ((currentSessionTime - timeLeft) / currentSessionTime) * 100;
  const strokeDashoffset = circumference - (progress / 100) * circumference;
  const getSessionType = () => {
    if (isBreak) {
      return longBreak
        ? { text: 'Long break', icon: Clock, color: 'text-night' }
        : { text: 'Short break', icon: Clock, color: 'text-night' };
    }
    return { text: 'Focus', icon: Target, color: 'text-primary' };
  };

  const sessionType = getSessionType();

  // The timer's own keys: Space start/pause, R reset, S skip, F full screen
  // (Esc leaves it). They stand down while you are typing, while a dialog is
  // open, and when a modifier is held so they never shadow a browser shortcut.
  // A key something else already handled (the second key of a `g` chord, a
  // choice in the open task list) is not theirs either.
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      // Esc leaves full screen whatever has focus there, its buttons included.
      if (e.key === 'Escape' && isFullScreen) {
        e.preventDefault();
        setIsFullScreen(false);
        return;
      }
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;
      // A closed select is a button that jumps to the option whose name is typed.
      if (e.target.getAttribute?.('role') === 'combobox') return;
      // A focused button answers Space and Enter itself; the letters are still
      // the timer's, or R, S and F died after any click on a control.
      if (tag === 'BUTTON' && (e.code === 'Space' || e.key === 'Enter')) return;
      // The bell's panel is not a Radix overlay, so it carries its own mark.
      if (document.querySelector('[role="dialog"][data-state="open"], [role="listbox"][data-state="open"], [data-notification-panel]')) return;

      if (e.code === 'Space') {
        e.preventDefault();
        toggleTimer();
        return;
      }

      switch (shortcutKey(e)) {
        case 'r':
          e.preventDefault();
          resetTimer();
          break;
        case 's':
          // A focus session that hasn't started has nothing to skip; a break
          // that is only waiting can be skipped straight to focus.
          if (!isBreak && timeLeft === currentSessionTime) return;
          e.preventDefault();
          skipSession();
          break;
        case 'f':
          e.preventDefault();
          setIsFullScreen((full) => !full);
          break;
        default:
          break;
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  /** Chooses a preset. The choice holds for this visit even when it could not be saved. */
  const selectPreset = (presetId) => {
    setSelectedPreset(presetId);
    // A browser that blocks site data was named when the app opened; saying it on every choice helps nobody.
    if (!localStorageService.saveValue(SELECTED_PRESET_KEY, presetId) && !localStorageService.writeRefused) warnStorageFull();
  };

  const handlePresetChange = (presetId) => {
    const at = standing();
    if (pressedOnStale(at) || presetId === at.selectedPreset) return;
    // Focus time already gone would be lost with the session, so that is asked first.
    if (!at.isBreak && (at.isRunning || at.timeLeft !== at.phaseTotal)) setAskedPreset(presetId);
    else switchPreset(at, presetId);
  };

  /** Ends the session under way and takes the preset or the task asked about. */
  const confirmPresetChange = () => {
    // A timer that was newer closed the question: it is not the session that was asked about.
    if (followNewer()) return;
    if (askedTask) {
      const at = standing();
      setAskedTask(null);
      stampAct(at);
      setSessionTask(askedTask);
      startPhaseAt(chosenPreset(at).workTime);
      setIsRunning(true);
      setPhaseCount((n) => n + 1);
      // The start the arrival asked for, as `start=1` gives it.
      setHasAutoStarted(true);
      return;
    }
    if (!askedPreset) return;
    setAskedPreset(null);
    switchPreset(standing(), askedPreset);
  };

  const switchPreset = (at, presetId) => {
    const preset = readPresets().find((p) => p.id === presetId);
    // Deleted elsewhere since it was shown: there is nothing to change to, and the session goes on.
    if (!preset) return;
    stampAct(at);
    selectPreset(presetId);
    setIsRunning(false);
    startPhaseAt(lengthOf(preset, at.isBreak, at.longBreak));
  };

  const handleSavePreset = () => {
    if (!editingPreset || !newPresetName.trim()) return;
    
    const edited = { ...editingPreset, name: newPresetName.trim() };
    // Only what was changed here is written, so a change made in another tab meanwhile is kept.
    const opened = presetOpened?.id === editingPreset.id ? presetOpened : editingPreset;
    const changes = Object.fromEntries(Object.entries(edited).filter(([key, value]) => value !== opened[key]));
    // Read anew by every change to the list: another tab or an import may have added to it since.
    const stored = readPresets();
    const current = stored.find((p) => p.id === editingPreset.id);
    // One deleted elsewhere while it was edited here is kept, with what was typed.
    const updatedPreset = current ? { ...current, ...changes } : edited;
    const updatedPresets = current
      ? stored.map((p) => (p.id === editingPreset.id ? updatedPreset : p))
      : [...stored, updatedPreset];

    // Not saved: the dialog stays open with the edit in it.
    if (!savePresets(updatedPresets)) {
      warnStorageFull();
      return;
    }
    // Saved, so a later Cancel no longer takes it back.
    createdPresetRef.current = null;

    // Only a timer at rest takes the new length; a paused session keeps
    // the time it had left.
    const at = standing();
    if (at.selectedPreset === editingPreset.id && !at.isRunning && at.timeLeft === at.phaseTotal) {
      stampAct(at);
      startPhaseAt(lengthOf(updatedPreset, at.isBreak, at.longBreak));
    }
    setPresets(updatedPresets);
    
    setEditingPreset(null);
    setNewPresetName('');
    setIsSettingsOpen(false);
  };

  // The preset "New" just added, and the choice before it, until it is saved.
  const createdPresetRef = useRef(null);

  const handleCreatePreset = () => {
    const newPreset = {
      id: `custom-${Date.now()}`,
      name: 'New Timer',
      icon: TimerIcon,
      color: THEME_COLOR_OPTIONS[0],
      workTime: 25 * 60,
      shortBreak: 5 * 60,
      longBreak: 15 * 60,
      sessionsUntilLongBreak: 4
    };
    
    const updatedPresets = [...readPresets(), newPreset];
    if (!savePresets(updatedPresets)) {
      warnStorageFull();
      return;
    }
    // Chosen, and remembered as chosen, only while the timer is at rest: a
    // session under way keeps the preset it started with.
    const at = standing();
    if (!at.isRunning && at.timeLeft === at.phaseTotal) {
      stampAct(at);
      selectPreset(newPreset.id);
      startPhaseAt(lengthOf(newPreset, at.isBreak, at.longBreak));
    }
    setPresets(updatedPresets);
    createdPresetRef.current = { id: newPreset.id, previous: at.selectedPreset };
    setEditingPreset(newPreset);
    setNewPresetName('New Timer');
    setIsSettingsOpen(true);
  };

  /** Deletes a custom preset. False when it was not deleted. */
  const handleDeletePreset = (presetId) => {
    if (DEFAULT_PRESETS.find(p => p.id === presetId)) return false;

    const updatedPresets = readPresets().filter(p => p.id !== presetId);
    if (!savePresets(updatedPresets)) {
      warnStorageFull();
      return false;
    }

    const at = standing();
    if (at.selectedPreset === presetId) {
      stampAct(at);
      selectPreset('pomodoro');
      // A session under way keeps its length; a timer at rest or paused
      // starts over on the preset it falls back to.
      const fallback = updatedPresets.find((p) => p.id === 'pomodoro') || updatedPresets[0];
      if (!at.isRunning && !at.expiredAt) {
        startPhaseAt(lengthOf(fallback, at.isBreak, at.longBreak));
      }
    }
    setPresets(updatedPresets);
    return true;
  };

  /** Cancel an edit: close the dialog and drop the draft without saving it. */
  const cancelPresetEdit = () => {
    const created = createdPresetRef.current;
    createdPresetRef.current = null;
    if (created && created.id === editingPreset?.id) {
      // A preset made by New and never saved goes again, and the choice
      // before it comes back.
      const updatedPresets = readPresets().filter((p) => p.id !== created.id);
      if (!savePresets(updatedPresets)) warnStorageFull();
      const at = standing();
      if (at.selectedPreset === created.id) {
        const previous = updatedPresets.find((p) => p.id === created.previous) || updatedPresets[0];
        stampAct(at);
        selectPreset(previous.id);
        if (!at.isRunning && !at.expiredAt) startPhaseAt(lengthOf(previous, at.isBreak, at.longBreak));
      }
      setPresets(updatedPresets);
    }
    setIsSettingsOpen(false);
    setEditingPreset(null);
    setNewPresetName('');
  };

  return {
    // Countdown
    timeLeft,
    isRunning,
    progress,
    strokeDashoffset,
    circumference,
    currentSessionTime,
    sessionType,
    isBreak,
    timerContainerRef,
    toggleTimer,
    resetTimer,
    skipSession,

    // Session bookkeeping
    sessionsCompleted,
    sessionTask,
    setSessionTask: chooseTask,

    // Presets
    presets,
    selectedPreset,
    currentPreset,
    handlePresetChange,
    askedPreset,
    askedTask,
    confirmPresetChange,
    keepSession: () => { setAskedPreset(null); setAskedTask(null); },
    handleCreatePreset,
    handleDeletePreset,

    // Preset editor
    isSettingsOpen,
    setIsSettingsOpen,
    editingPreset,
    setEditingPreset,
    editingPresetHex,
    newPresetName,
    setNewPresetName,
    presetColorDraft,
    setPresetColorDraft,
    handleSavePreset,
    cancelPresetEdit,

    // Fullscreen
    isFullScreen,
    setIsFullScreen,
  };
}
