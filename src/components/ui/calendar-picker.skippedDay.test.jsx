// Samoa skipped 30 December 2011 whole: in Pacific/Apia no instant of that day exists.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { CalendarPicker } from './calendar-picker';
import { addKey } from '../../lib/edgeDays';

beforeAll(() => { vi.stubEnv('TZ', 'Pacific/Apia'); });
afterAll(() => { vi.unstubAllEnvs(); });

let container;
let root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const click = (el) => act(() => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const cells = () => [...document.querySelectorAll('button[data-date]')].map((cell) => cell.dataset.date);
const days = (start, n) => Array.from({ length: n }, (_, i) => addKey(start, i));

describe('the date picker in Samoa, after the day it skipped', () => {
  it('shows the months after December 2011 as 42 days from their Sunday', () => {
    act(() => root.render(<CalendarPicker value="2011-12-15" onChange={() => {}} />));
    click(container.querySelector('[role="button"]'));
    expect(cells()).toHaveLength(42);

    const next = () => click(document.querySelector('button[aria-label="Next month"]'));
    next();
    expect(cells()).toEqual(days('2012-01-01', 42));
    next();
    expect(cells()).toEqual(days('2012-01-29', 42));
  });
});
