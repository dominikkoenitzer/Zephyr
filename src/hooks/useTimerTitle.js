import { useEffect } from 'react';
import { formatTime } from '../lib/time';
import { showCountdownTitle } from './usePageMeta';
import { useTimerSnapshot } from './useTimerSnapshot';

/** The browser tab's title while a phase runs, the same on every page. */
export const countdownTitle = (timeLeft, isBreak) => `${formatTime(timeLeft)} · ${isBreak ? 'Break' : 'Focus'} | Zephyr`;

/** Keeps the countdown in the tab on the pages other than Focus, which writes its own; a pause or the end gives the page its title back. */
export function useTimerTitle(active) {
  const timer = useTimerSnapshot();
  const title = active && timer?.running ? countdownTitle(timer.timeLeft, timer.isBreak) : null;
  useEffect(() => {
    showCountdownTitle(title);
    // Unmounted, as when a page crashes, it leaves no countdown standing still.
    return () => showCountdownTitle(null);
  }, [title]);
}

export default useTimerTitle;
