// The date picker's month grid at the edges of the calendar. Run with TZ set per zone.
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CalendarPicker } from './calendar-picker';
import { EDGE_DAYS, ZONE, addKey, at } from '../../lib/edgeDays';

function Controlled({ initial, seen }) {
  const [value, setValue] = React.useState(initial);
  return (
    <CalendarPicker
      value={value}
      onChange={(e) => {
        seen.push(e.target.value);
        setValue(e.target.value);
      }}
    />
  );
}

let container;
let root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['Date'] });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

const render = (ui) => act(() => root.render(ui));
const click = (el) => act(() => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const trigger = () => container.querySelector('[role="button"]');
const cells = () => [...document.querySelectorAll('button[data-date]')];

/** The Sunday the grid of a day's month starts on, by UTC arithmetic. */
const gridStart = (day) => {
  const first = `${day.slice(0, 8)}01`;
  const [y, m] = first.split('-').map(Number);
  return addKey(first, -new Date(Date.UTC(y, m - 1, 1)).getUTCDay());
};

describe(`the date picker in ${ZONE}`, () => {
  it.each(EDGE_DAYS)('shows the month of %s as 42 days in a row, each once', (day) => {
    vi.setSystemTime(at(day, 12));
    render(<Controlled initial={day} seen={[]} />);
    click(trigger());

    const start = gridStart(day);
    expect(cells().map((cell) => cell.dataset.date)).toEqual(Array.from({ length: 42 }, (_, i) => addKey(start, i)));
    expect(cells().map((cell) => cell.textContent.trim())).toEqual(
      Array.from({ length: 42 }, (_, i) => String(Number(addKey(start, i).slice(8))))
    );
    expect(cells().filter((cell) => cell.getAttribute('aria-pressed') === 'true').map((cell) => cell.dataset.date)).toEqual([day]);
    expect(cells().filter((cell) => cell.getAttribute('aria-current') === 'date').map((cell) => cell.dataset.date)).toEqual([day]);
  });

  it.each(EDGE_DAYS)('hands back %s and its neighbours as the day that was clicked', (day) => {
    vi.setSystemTime(at(day, 23, 59, 59));
    const seen = [];
    render(<Controlled initial="" seen={seen} />);

    for (const pick of [addKey(day, -1), day, addKey(day, 1)]) {
      click(trigger());
      const cell = cells().find((c) => c.dataset.date === pick);
      if (!cell) continue;
      click(cell);
      expect(seen.at(-1)).toBe(pick);
    }
    expect(seen.length).toBeGreaterThan(0);
  });
});
