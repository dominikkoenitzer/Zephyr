import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The plugin's own registration (vite-plugin-pwa 2, dist/client/build/register.js), run from its source with
// only its import of workbox-window swapped for the stand-in below.
const plugin = vi.hoisted(() => ({ registerSW: null }));
vi.mock('virtual:pwa-register', () => ({ registerSW: (options) => plugin.registerSW(options) }));

// workbox-window 7 as that registration meets it. A worker another tab or the browser's own update check
// installed is "external": workbox fires `installed` for it, and `waiting` 200 ms later when it still waits.
// The registration answers both with `onNeedRefresh`.
const workboxes = [];
class Workbox {
  constructor() { this.listeners = {}; workboxes.push(this); }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  emit(type, props) { (this.listeners[type] || []).forEach((fn) => fn({ type, ...props })); }
  register() { return Promise.resolve({}); }
  messageSkipWaiting() {}
}
const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/vite-plugin-pwa/dist/client/build/register.js'), 'utf8');
const body = source.replace('import("workbox-window")', 'importWorkbox()').replace(/export\s*{\s*registerSW\s*};?/, 'return registerSW;');
if (body === source || !body.includes('return registerSW;')) throw new Error('register.js changed shape');
plugin.registerSW = new Function('importWorkbox', body)(async () => ({ Workbox }));

const { usePwaUpdate } = await import('./usePwaUpdate');
const { Toaster } = await import('../components/ui/toast');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function Shell() {
  usePwaUpdate();
  return <Toaster />;
}

let container;
let root;

const flush = () => act(() => new Promise((done) => setTimeout(done, 0)));
const wait = (ms) => act(() => new Promise((done) => setTimeout(done, ms)));
const offers = () =>
  [...document.querySelectorAll('[data-sonner-toast]')].filter(
    (el) => el.textContent.includes('A new version of Zephyr is ready') && el.getAttribute('data-removed') !== 'true'
  );
const externalWorkerWaits = async () => {
  const wb = workboxes.at(-1);
  act(() => wb.emit('installed', { isExternal: true }));
  await flush();
  act(() => wb.emit('waiting', { isExternal: true }));
  await flush();
};

beforeEach(async () => {
  workboxes.length = 0;
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { serviceWorker: {} }));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Shell />));
  // The registration imports workbox-window on its own time.
  for (let i = 0; i < 100 && !workboxes.at(-1)?.listeners.waiting; i += 1) await wait(10);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('one waiting worker reported twice', () => {
  it('offers the update once, Later takes it away, and a later report offers it again', async () => {
    expect(workboxes).toHaveLength(1);
    await externalWorkerWaits();
    expect(offers()).toHaveLength(1);

    const later = [...offers()[0].querySelectorAll('button')].find((b) => b.textContent === 'Later');
    act(() => later.click());
    await wait(400);
    expect(offers()).toHaveLength(0);

    await externalWorkerWaits();
    expect(offers()).toHaveLength(1);
  });
});
