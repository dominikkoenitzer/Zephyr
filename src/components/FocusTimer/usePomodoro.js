import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Clock, Target, Timer as TimerIcon } from 'lucide-react';
import { localStorageService, STORAGE_KEYS } from '../../services/localStorage';
import { notificationService } from '../../services/notificationService';
import { DEFAULT_PRESETS, THEME_COLOR_OPTIONS, toHexColor } from './presets';
import { ROUTE_META } from '../../routes/meta';

import { formatTime } from '../../lib/time';
import { longBreakDue as isLongBreakDue } from '../../lib/timer';
import { useStoreValue } from '../../hooks/useStore';
import { finishPhase, readPresets, savePresets, SELECTED_PRESET_KEY } from '../../services/focusTimer';
import { warnStorageFull } from '../../lib/taskActions';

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

// A browser that blocks site data throws on the read; the page then starts on the default preset.
const readSelectedPreset = () => {
  try {
    return localStorage.getItem(SELECTED_PRESET_KEY) || 'pomodoro';
  } catch {
    return 'pomodoro';
  }
};

function readPersistedTimer() {
  const presets = readPresets();
  const selectedPreset = readSelectedPreset();
  const preset = presets.find((p) => p.id === selectedPreset) || presets[0];
  const base = {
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
  };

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
  };

  if (state.isRunning && state.lastSaved) {
    const elapsed = Math.floor((Date.now() - state.lastSaved) / 1000);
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

  const currentPreset = presets.find(p => p.id === selectedPreset) || presets[0];
  const workTime = currentPreset.workTime;
  const breakTime = currentPreset.shortBreak;
  const longBreakTime = currentPreset.longBreak;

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
    });
    setSessionsCompleted(next.sessionsCompleted);
    setIsBreak(next.isBreak);
    setTimeLeft(next.timeLeft);
    setPhaseTotal(next.total);
    setLongBreak(next.longBreak);
    setIsRunning(next.isRunning);
    setPhaseCount((n) => n + 1);
  }, [isBreak, sessionsCompleted, currentPreset, phaseTotal, selectedPreset, sessionTask, autoStartBreaks, autoStartFocus]);

  // A session that ran out while the tab was closed still owes its completion
  // work: the streak, the session log and the notification. It is finished as
  // of when it ran out, so an automatic next phase has already been running.
  const expiredAtRef = useRef(restored.expiredAt);
  useEffect(() => {
    if (!expiredAtRef.current) return;
    const endedAt = expiredAtRef.current;
    expiredAtRef.current = null;
    handleComplete(endedAt);
  }, [handleComplete]);

  // The phase under way is saved at the length it started with, so a preset
  // edit cannot change it for the shell either (finishExpiredPhase keeps the
  // saved lengths); the other phases carry the preset as it is now.
  useEffect(() => {
    const longNow = isBreak && longBreak;
    localStorageService.saveTimerState({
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
    });
  }, [timeLeft, isRunning, isBreak, longBreak, sessionsCompleted, workTime, breakTime, longBreakTime, phaseTotal, sessionTask]);

  // Inbound intent (task -> focus, resume, auto-start). Answered during render
  // so the session name and a `start=1` countdown are already right in the
  // first paint after the navigation; handledIntent records which query string
  // this render answered so it runs once per arrival. The task comes in the
  // router's state, or by its id where a link can be opened in a new tab: its
  // title must never be part of an address.
  const intent = searchParams.toString();
  const [handledIntent, setHandledIntent] = useState(null);
  // A phase that ran out while the tab was closed is finished first, or `start=1` read an expired break as a waiting one.
  const expiryPending = Boolean(restored.expiredAt) && phaseCount === 0;
  if (intent !== handledIntent && !expiryPending) {
    setHandledIntent(intent);

    const linked = searchParams.get('task');
    const task = arrival?.task ?? (linked && localStorageService.getTasks().find((t) => t.id === linked));

    if (task?.title) {
      setSessionTask({
        id: task.id || null,
        title: task.title
      });
    } else if (searchParams.get('resume') === '1') {
      const last = localStorageService.getLastSession();
      if (last?.task) {
        setSessionTask(last.task);
      }
    }

    // "Start a focus session" means focus: a break that is only waiting (not
    // under way) gives way to it. Every arrival starts the timer, not just the
    // first one on this page.
    if (searchParams.get('start') === '1') {
      if (isBreak && !isRunning && timeLeft === phaseTotal) {
        setIsBreak(false);
        setLongBreak(false);
        setTimeLeft(workTime);
        setPhaseTotal(workTime);
      }
      setIsRunning(true);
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
    const endAt = Date.now() + timeLeftRef.current * 1000;
    endAtRef.current = endAt;
    let completed = false;
    const tick = () => {
      if (completed) return;
      const remaining = Math.max(0, Math.round((endAt - Date.now()) / 1000));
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

  // A pause of this same phase in another Focus tab holds here too, or this tab finished and logged the session the user paused.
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
      if (!saved || saved.isRunning !== false || Boolean(saved.isBreak) !== isBreak) return;
      if ((saved.pomodorosCompleted || 0) !== sessionsCompleted) return;
      // A tab that was not running this session saves too, when its preset or task changes: its clock stands elsewhere.
      const left = Number(saved.timeLeft);
      const here = (endAtRef.current - Date.now()) / 1000;
      if (saved.sessionTotal !== phaseTotal || !(left > 0) || Math.abs(left - here) > PAUSE_SPREAD) return;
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
      document.title = `${formatTime(timeLeft)} · ${isBreak ? 'Break' : 'Focus'} | Zephyr`;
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

  const toggleTimer = () => {
    if (!isRunning) {
      localStorageService.saveOnboarding({ focusStarted: true });
      notificationService.unlockSound();
      askToNotify();
    }
    setIsRunning(!isRunning);
  };

  // A phase starting afresh takes the preset's length as it is now.
  const startPhaseAt = (length) => {
    setTimeLeft(length);
    setPhaseTotal(length);
  };

  const resetTimer = () => {
    setIsRunning(false);
    startPhaseAt(lengthOf(currentPreset, isBreak, longBreak));
  };

  // Skipping is not finishing. It moves on to the next phase and records
  // nothing: no session in the log, no streak, no notification. It used to
  // call handleComplete, so five quick skips logged five 25-minute sessions.
  // A skipped session is not counted, so the long break it could fall on is
  // the one already taken: the break after it is always the short one.
  const skipSession = () => {
    // A focus session that has not started has nothing to skip, from any button or key.
    if (!isBreak && timeLeft === phaseTotal) return;
    setIsRunning(false);
    setLongBreak(false);
    if (isBreak) {
      setIsBreak(false);
      startPhaseAt(workTime);
    } else {
      setIsBreak(true);
      startPhaseAt(breakTime);
    }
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

      switch (e.key.toLowerCase()) {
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
    if (presetId === selectedPreset) return;
    selectPreset(presetId);
    setIsRunning(false);
    const preset = presets.find(p => p.id === presetId);
    if (preset) {
      startPhaseAt(lengthOf(preset, isBreak, longBreak));
    }
  };

  const handleSavePreset = () => {
    if (!editingPreset || !newPresetName.trim()) return;
    
    const updatedPreset = { ...editingPreset, name: newPresetName.trim() };
    const updatedPresets = presets.map(p => 
      p.id === editingPreset.id ? updatedPreset : p
    );
    
    // Not saved: the dialog stays open with the edit in it.
    if (!savePresets(updatedPresets)) {
      warnStorageFull();
      return;
    }
    // Saved, so a later Cancel no longer takes it back.
    createdPresetRef.current = null;
    setPresets(updatedPresets);

    if (selectedPreset === editingPreset.id) {
      const currentTime = lengthOf(updatedPreset, isBreak, longBreak);
      // Only a timer at rest takes the new length; a paused session keeps
      // the time it had left.
      if (!isRunning && timeLeft === currentSessionTime) {
        startPhaseAt(currentTime);
      }
    }
    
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
    
    const updatedPresets = [...presets, newPreset];
    if (!savePresets(updatedPresets)) {
      warnStorageFull();
      return;
    }
    setPresets(updatedPresets);
    // Chosen, and remembered as chosen, only while the timer is at rest: a
    // session under way keeps the preset it started with.
    if (!isRunning && timeLeft === currentSessionTime) {
      selectPreset(newPreset.id);
      startPhaseAt(lengthOf(newPreset, isBreak, longBreak));
    }
    createdPresetRef.current = { id: newPreset.id, previous: selectedPreset };
    setEditingPreset(newPreset);
    setNewPresetName('New Timer');
    setIsSettingsOpen(true);
  };

  const handleDeletePreset = (presetId) => {
    if (DEFAULT_PRESETS.find(p => p.id === presetId)) return;

    const updatedPresets = presets.filter(p => p.id !== presetId);
    if (!savePresets(updatedPresets)) {
      warnStorageFull();
      return;
    }
    setPresets(updatedPresets);

    if (selectedPreset === presetId) {
      selectPreset('pomodoro');
      // A session under way keeps its length; a timer at rest or paused
      // starts over on the preset it falls back to.
      const fallback = updatedPresets.find((p) => p.id === 'pomodoro') || updatedPresets[0];
      if (!isRunning) {
        startPhaseAt(lengthOf(fallback, isBreak, longBreak));
      }
    }
  };

  /** Cancel an edit: close the dialog and drop the draft without saving it. */
  const cancelPresetEdit = () => {
    const created = createdPresetRef.current;
    createdPresetRef.current = null;
    if (created && created.id === editingPreset?.id) {
      // A preset made by New and never saved goes again, and the choice
      // before it comes back.
      const updatedPresets = presets.filter((p) => p.id !== created.id);
      setPresets(updatedPresets);
      if (!savePresets(updatedPresets)) warnStorageFull();
      if (selectedPreset === created.id) {
        const previous = updatedPresets.find((p) => p.id === created.previous) || updatedPresets[0];
        selectPreset(previous.id);
        if (!isRunning) startPhaseAt(lengthOf(previous, isBreak, longBreak));
      }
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
    setSessionTask,

    // Presets
    presets,
    selectedPreset,
    currentPreset,
    handlePresetChange,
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
