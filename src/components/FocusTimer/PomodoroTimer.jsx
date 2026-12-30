import { useEffect, useMemo, useRef } from 'react';
import {
  Play, Pause, SkipForward, Maximize2, PictureInPicture2, RotateCcw, Plus, Trash2, Edit2, Target,
} from 'lucide-react';
import { cn, ignoreHeldEnter } from '../../lib/utils';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { NightSurface } from '../ui/night-surface';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { useStoreValue, useTasks } from '../../hooks/useStore';
import { localStorageService } from '../../services/localStorage';
import { activeStreak, streakAtRisk } from '../../lib/streak';
import { focusToday, startOfDay } from '../../lib/dashboard';
import { useToday } from '../../hooks/useToday';
import { sortByUrgency } from '../../lib/taskFilters';
import { DEFAULT_PRESETS } from './presets';
import FullScreenMode from './FullScreenMode';
import { usePip } from './pip';
import SunDial from './SunDial';
import PresetSettingsDialog from './PresetSettingsDialog';
import { formatTime, usePomodoro } from './usePomodoro';

const NO_TASK = 'none';

const readStreak = () => localStorageService.getFocusStreak();
const readSessions = () => localStorageService.getFocusSessions();

const PomodoroTimer = () => {
  const {
    timeLeft,
    isRunning,
    progress,
    currentSessionTime,
    sessionType,
    isBreak,
    timerContainerRef,
    toggleTimer,
    resetTimer,
    skipSession,
    sessionTask,
    setSessionTask,
    presets,
    selectedPreset,
    currentPreset,
    handlePresetChange,
    askedPreset,
    askedTask,
    confirmPresetChange,
    keepSession,
    handleCreatePreset,
    handleDeletePreset,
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
    isFullScreen,
    setIsFullScreen,
  } = usePomodoro();

  // The row leaves with its Delete button, so a focused button hands focus to the preset beside it.
  const deletePreset = (event, presetId) => {
    event.stopPropagation();
    const row = event.currentTarget.closest('li');
    const hadFocus = row?.contains(document.activeElement);
    const beside = (row?.nextElementSibling || row?.previousElementSibling)?.querySelector('button[aria-pressed]');
    if (handleDeletePreset(presetId) && hadFocus) beside?.focus();
  };

  // The day comes from a hook that re-renders at midnight, so an idle page left open overnight moves to the new day.
  const day = useToday();
  const now = useMemo(() => startOfDay(day), [day]);

  // The streak has been counted since the timer shipped and shown nowhere.
  const [streak] = useStoreValue(readStreak);
  const streakDays = activeStreak(streak, now);
  const atRisk = streakAtRisk(streak, now);

  // While Focus is open, the mini timer's button starts and pauses this timer.
  // A ref, so the controller is handed over once, not on every tick.
  const pip = usePip();
  const { setController } = pip;
  const toggleRef = useRef(toggleTimer);
  useEffect(() => {
    toggleRef.current = toggleTimer;
  });
  useEffect(() => {
    setController({ toggle: () => toggleRef.current() });
    return () => setController(null);
  }, [setController]);

  // Today's figures come from the session log, like the dashboard's. The
  // timer's own counter is its place in the long-break rhythm and never resets.
  const [sessions] = useStoreValue(readSessions);
  const today = focusToday(sessions, now);

  // What you can point this session at. A task picked earlier stays listed
  // even after it is completed, so the picker never blanks out mid-session.
  const [tasks] = useTasks();
  const taskOptions = useMemo(() => {
    const active = sortByUrgency(tasks.filter((t) => !t.completed));
    if (sessionTask?.id && !active.some((t) => t.id === sessionTask.id)) {
      return [{ id: sessionTask.id, title: sessionTask.title }, ...active];
    }
    return active;
  }, [tasks, sessionTask]);

  const chooseTask = (value) => {
    if (value === NO_TASK) {
      setSessionTask(null);
      return;
    }
    const task = taskOptions.find((t) => t.id === value);
    if (task) setSessionTask({ id: task.id, title: task.title });
  };

  // Full screen replaces the whole timer, this button included, so leaving
  // it puts focus on the fresh "Full screen" button instead of <body>.
  const fullScreenButtonRef = useRef(null);
  const wasFullScreenRef = useRef(isFullScreen);
  useEffect(() => {
    if (wasFullScreenRef.current && !isFullScreen) fullScreenButtonRef.current?.focus();
    wasFullScreenRef.current = isFullScreen;
  }, [isFullScreen]);

  if (isFullScreen) {
    return (
      <FullScreenMode
        timeLeft={timeLeft}
        isRunning={isRunning}
        progress={progress}
        sessionType={sessionType}
        onToggle={toggleTimer}
        onReset={resetTimer}
        onSkip={skipSession}
        onExit={() => setIsFullScreen(false)}
        formatTime={formatTime}
        preset={currentPreset}
        isBreak={isBreak}
        skipDisabled={!isBreak && timeLeft === currentSessionTime}
      />
    );
  }

  const card = 'rounded-3xl bg-card p-6 shadow-(--shadow-card)';
  const roundControl =
    'flex h-12 w-12 items-center justify-center rounded-full bg-hero-foreground/10 text-hero-foreground transition-colors hover:bg-hero-foreground/20 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sun disabled:pointer-events-none aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-hero-foreground/10 disabled:opacity-40';

  return (
    <div className="grid w-full grid-cols-1 items-start gap-(--panel-gap) xl:grid-cols-12">
      {/* The timer: one night card with the ring at its centre */}
      <NightSurface as="section" aria-label="Timer" className="flex min-h-[34rem] flex-col p-5 sm:p-7 xl:col-span-8">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
              <span aria-live="polite" className="rounded-full bg-hero-foreground/12 px-3 py-1">{sessionType.text}</span>
              <span className="text-hero-foreground/65">{currentPreset.name}</span>
            </p>
            {/* What this session is for. Finishing the session offers to tick
                the task off. */}
            {sessionTask?.title && !sessionTask.id ? (
              <p className="mt-3 flex items-center gap-2 text-[17px] font-semibold">
                <Target className="h-4 w-4 shrink-0 text-sun" />
                <span className="max-w-[14rem] truncate sm:max-w-md">{sessionTask.title}</span>
              </p>
            ) : taskOptions.length > 0 || sessionTask?.id ? (
              <div className="mt-3 flex items-center gap-2">
                <Target className="h-4 w-4 shrink-0 text-sun" aria-hidden="true" />
                <Select value={sessionTask?.id || NO_TASK} onValueChange={chooseTask}>
                  <SelectTrigger
                    aria-label="Task for this session"
                    className="h-9 w-[min(22rem,62vw)] rounded-full border-0 bg-hero-foreground/10 px-4 text-left text-[15px] font-semibold text-hero-foreground [&>span]:truncate hover:bg-hero-foreground/15 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sun [&>svg]:text-hero-foreground/70"
                  >
                    <SelectValue placeholder="Focus on…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_TASK}>No specific task</SelectItem>
                    {taskOptions.map((task) => (
                      <SelectItem key={task.id} value={task.id}>
                        {task.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {pip.supported && (
              <button
                type="button"
                onClick={pip.isOpen ? pip.close : pip.open}
                className={cn(roundControl, 'h-10 w-10')}
                aria-label={pip.isOpen ? 'Close mini timer' : 'Mini timer'}
                aria-pressed={pip.isOpen}
                title={pip.isOpen ? 'Close mini timer' : 'Mini timer, on top of other windows'}
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}
            <button
              ref={fullScreenButtonRef}
              type="button"
              onClick={() => setIsFullScreen(true)}
              onKeyDown={ignoreHeldEnter}
              className={cn(roundControl, 'h-10 w-10')}
              aria-label="Full screen"
              title="Full screen (F)"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* The day the session is: the sun crosses the sky and sets at the end */}
        <div ref={timerContainerRef} className="mx-auto flex w-full max-w-xl flex-1 items-center py-6">
          <SunDial progress={progress} isBreak={isBreak} running={isRunning}>
            <p role="timer" className="text-[3.75rem] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[5.25rem]">
              {formatTime(timeLeft)}
            </p>
          </SunDial>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-4">
          <button type="button" onClick={resetTimer} aria-label="Reset timer" title="Reset (R)" className={roundControl}>
            <RotateCcw className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={toggleTimer}
            aria-label={isRunning ? 'Pause timer' : 'Start timer'}
            title={isRunning ? 'Pause (Space)' : 'Start (Space)'}
            className="flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-full bg-hero-foreground text-hero-to shadow-lg transition-transform hover:scale-105 active:scale-95 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-sun/60"
          >
            {isRunning ? <Pause className="h-7 w-7" strokeWidth={2.5} /> : <Play className="ml-1 h-7 w-7" strokeWidth={2.5} />}
          </button>
          <button
            type="button"
            onClick={skipSession}
            aria-label="Skip session"
            title="Skip (S)"
            className={roundControl}
            aria-disabled={!isBreak && timeLeft === currentSessionTime}
          >
            <SkipForward className="h-5 w-5" />
          </button>
        </div>
      </NightSurface>

      <div className="space-y-(--panel-gap) xl:col-span-4">
        {/* Presets */}
        <section className={card} aria-labelledby="presets-title">
          <div className="flex items-center justify-between gap-3">
            <h2 id="presets-title" className="text-[17px] font-semibold tracking-[-0.015em]">Presets</h2>
            <button
              type="button"
              onClick={handleCreatePreset}
              className="flex h-8 items-center gap-1 rounded-full border border-foreground/15 px-3 text-[13px] font-semibold transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New
            </button>
          </div>
          <ul className="mt-4 space-y-1">
            {presets.map((preset) => {
              const defaultPreset = DEFAULT_PRESETS.find((dp) => dp.id === preset.id);
              const isSelected = selectedPreset === preset.id;
              const isDefault = !!defaultPreset;

              return (
                <li key={preset.id} className="group/preset">
                  <div
                    onClick={() => handlePresetChange(preset.id)}
                    className={cn(
                      '-mx-2 flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors',
                      isSelected ? 'bg-accent' : 'hover:bg-accent/60'
                    )}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: preset.color, opacity: isSelected ? 1 : 0.45 }}
                      aria-hidden="true"
                    />
                    {/* The row takes a click anywhere; the name is its button
                        so a keyboard can choose the preset too. */}
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onKeyDown={ignoreHeldEnter}
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePresetChange(preset.id);
                      }}
                      className={cn(
                        'min-w-0 flex-1 truncate rounded-md text-left text-[15px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                        isSelected ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground group-hover/preset:text-foreground'
                      )}
                    >
                      {preset.name}
                    </button>

                    <span className="relative shrink-0">
                      <span className="block rounded-full bg-card px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-foreground transition-opacity sm:[@media(hover:hover)_and_(not_(any-pointer:coarse))]:group-hover/preset:opacity-0 sm:[@media(hover:hover)_and_(not_(any-pointer:coarse))]:group-focus-within/preset:opacity-0">
                        {Math.floor(preset.workTime / 60)} min
                      </span>
                      <span className="pointer-events-none absolute -top-1.5 right-0 hidden items-center gap-1 opacity-0 transition-opacity sm:[@media(hover:hover)_and_(not_(any-pointer:coarse))]:flex sm:group-hover/preset:pointer-events-auto sm:group-hover/preset:opacity-100 sm:group-focus-within/preset:pointer-events-auto sm:group-focus-within/preset:opacity-100">
                        <button
                          type="button"
                          aria-label={`Edit ${preset.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-card text-muted-foreground shadow-(--shadow-sm) transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingPreset(preset);
                            setNewPresetName(preset.name);
                            setIsSettingsOpen(true);
                          }}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        {!isDefault && (
                          <button
                            type="button"
                            aria-label={`Delete ${preset.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-card text-muted-foreground shadow-(--shadow-sm) transition-colors hover:text-destructive-strong focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                            onClick={(e) => deletePreset(e, preset.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    </span>

                    {/* Where a finger can tap, the row's actions are always there. */}
                    <span className="flex items-center gap-1 sm:[@media(hover:hover)_and_(not_(any-pointer:coarse))]:hidden">
                      <button
                        type="button"
                        aria-label={`Edit ${preset.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-card text-muted-foreground shadow-(--shadow-sm) focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingPreset(preset);
                          setNewPresetName(preset.name);
                          setIsSettingsOpen(true);
                        }}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      {!isDefault && (
                        <button
                          type="button"
                          aria-label={`Delete ${preset.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-card text-muted-foreground shadow-(--shadow-sm) focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={(e) => deletePreset(e, preset.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Today's figures */}
        <section className={card} aria-labelledby="today-title">
          <h2 id="today-title" className="text-[17px] font-semibold tracking-[-0.015em]">So far</h2>
          <dl className="mt-4 grid grid-cols-3 gap-2">
            {[
              { label: 'Sessions', value: today.sessions },
              { label: 'Minutes', value: today.minutes },
              { label: 'Day streak', value: streakDays, quiet: streakDays === 0 },
            ].map((f) => (
              <div key={f.label} className="flex flex-col-reverse rounded-2xl bg-accent px-3 py-3">
                <dt className="mt-1 text-[12px] font-medium text-muted-foreground">{f.label}</dt>
                <dd className={cn('text-[1.75rem] font-semibold leading-none tracking-[-0.03em] tabular-nums', f.quiet && 'text-muted-foreground')}>
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>

          {/* A streak is only worth showing if you can act on it. */}
          {atRisk && (
            <p className="mt-4 rounded-2xl bg-primary/10 px-3 py-2.5 text-[13px] font-medium text-primary-strong">
              Finish a session today to keep your {streakDays}-day streak.
            </p>
          )}
        </section>

        {/* Asked before another preset or another task ends the session under way. Closing it any way keeps the session. */}
        <Dialog open={askedPreset !== null || askedTask !== null} onOpenChange={keepSession}>
          <DialogContent className="w-[95vw] sm:max-w-md">
            <DialogHeader>
              <DialogTitle>End this session?</DialogTitle>
              <DialogDescription className="pt-1">The time so far will not be logged.</DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={keepSession}>
                Keep going
              </Button>
              <Button variant="destructive" onClick={confirmPresetChange}>
                End session
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <PresetSettingsDialog
          open={isSettingsOpen}
          // Every way out (X, Escape, a click outside) cancels like Cancel does,
          // so a preset New made and nobody saved goes again.
          onOpenChange={(open) => (open ? setIsSettingsOpen(true) : cancelPresetEdit())}
          preset={editingPreset}
          onPresetChange={setEditingPreset}
          name={newPresetName}
          onNameChange={setNewPresetName}
          colorDraft={presetColorDraft}
          onColorDraftChange={setPresetColorDraft}
          colorHex={editingPresetHex}
          onSave={handleSavePreset}
          onCancel={cancelPresetEdit}
        />
      </div>
    </div>
  );
};

export default PomodoroTimer;
