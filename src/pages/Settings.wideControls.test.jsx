import { describe, it, expect, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const { default: Settings } = await import('./Settings');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The page clips sideways overflow and jsdom has no layout, so the rules that let a wide control fold are read from the markup.
let container; let root;
afterEach(() => { act(() => root.unmount()); container.remove(); });

const render = () => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  act(() => root.render(<MemoryRouter><Settings /></MemoryRouter>));
};

describe('a wide setting control stays on the page', () => {
  it('caps every control side at the width of its row', () => {
    render();
    const bare = [...container.querySelectorAll('div.shrink-0')]
      .filter((el) => el.parentElement?.classList.contains('justify-between') && !el.classList.contains('max-w-full'))
      .map((el) => el.className);
    expect(bare).toEqual([]);
  });

  it('lets the theme options wrap', () => {
    render();
    const group = container.querySelector('[role="radiogroup"][aria-label="Theme"]');
    expect(group).not.toBeNull();
    expect([...group.classList]).toContain('flex-wrap');
  });
});
