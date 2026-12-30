import { clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

// An input method that is composing owns its Enter and Escape; some browsers mark them only by keyCode 229.
export function isComposing(event) {
  const e = event.nativeEvent ?? event
  return e.isComposing || e.keyCode === 229
}

// A held Enter repeats the click on whatever has focus, so a control that focus is handed to takes only a fresh press.
export function ignoreHeldEnter(event) {
  if (event.key === 'Enter' && event.repeat) event.preventDefault()
}

// The key a letter shortcut reads: the letter typed, or the physical key where the layout types a letter or vowel sign of another script.
export function shortcutKey(event) {
  const key = event.key || ''
  if (/^[\p{L}\p{M}]$/u.test(key) && !/\p{Script=Latin}/u.test(key) && /^Key[A-Z]$/.test(event.code || '')) {
    return event.code.slice(3).toLowerCase()
  }
  return key.toLowerCase()
}
