import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { toast } from 'sonner';

vi.mock('sonner', () => ({ toast: vi.fn() }));

// The registration of vite-plugin-pwa 2 in prompt mode (dist/client/build/register.js), cut down to what
// this hook meets: `onNeedRefresh` offers the update, and when the new worker takes over the page it calls
// `onNeedReload`, or reloads the page itself when none was passed. It takes over every tab at once.
const registrations = [];
vi.mock('virtual:pwa-register', () => ({
  registerSW: (options) => {
    const updateSW = vi.fn(async () => {});
    registrations.push({ options, updateSW });
    return updateSW;
  },
}));

const { usePwaUpdate } = await import('./usePwaUpdate');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function Shell() {
  usePwaUpdate();
  return null;
}

let container;
let root;
let reload;

const offer = () => act(() => registrations.at(-1).options.onNeedRefresh());
const newWorkerTakesOver = () => {
  const { onNeedReload } = registrations.at(-1).options;
  if (onNeedReload) onNeedReload();
  else window.location.reload();
};
const pressReload = () => toast.mock.calls.at(-1)[1].action.onClick();
const chunkFails = () => {
  const event = new Event('vite:preloadError', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

beforeEach(() => {
  registrations.length = 0;
  toast.mockClear();
  reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, reload });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Shell />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('the update offer when two tabs are open', () => {
  it('leaves this tab alone when the update was taken in another tab, and reloads it on its own press', () => {
    offer();
    // Reload was pressed in the other tab: the new worker takes over this page too.
    newWorkerTakesOver();
    expect(reload).not.toHaveBeenCalled();

    pressReload();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads the tab whose Reload was pressed once the new worker has taken over', () => {
    offer();
    pressReload();
    expect(registrations.at(-1).updateSW).toHaveBeenCalledWith(true);
    expect(reload).not.toHaveBeenCalled();

    newWorkerTakesOver();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('loads the new version instead of a missing page file once the new worker took over unasked', () => {
    offer();
    expect(chunkFails()).toBe(false);
    expect(reload).not.toHaveBeenCalled();

    newWorkerTakesOver();
    expect(chunkFails()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
