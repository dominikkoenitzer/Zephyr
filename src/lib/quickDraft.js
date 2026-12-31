// The line being typed into the quick add, kept for this tab only, so leaving the page or a reload does not drop it.
const KEY = 'zephyr_quick_add';

export function readQuickDraft() {
  try {
    return sessionStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

export function keepQuickDraft(text) {
  try {
    if (text) sessionStorage.setItem(KEY, text);
    else sessionStorage.removeItem(KEY);
  } catch {
    // A browser that blocks site data keeps the line only while the page is open.
  }
}
