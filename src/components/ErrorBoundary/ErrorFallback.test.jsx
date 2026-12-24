import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ErrorFallback from './ErrorFallback';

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

describe('the error screen', () => {
  it('keeps the exception text off the screen', () => {
    const error = new TypeError("Cannot read properties of undefined (reading 'title')");
    act(() => root.render(<ErrorFallback error={error} />));

    expect(container.textContent).not.toContain('Cannot read properties');
    expect(container.querySelector('pre')).toBeNull();
  });

  it('shows only its heading and sentence when a page fails', () => {
    act(() => root.render(<ErrorFallback error={{ message: 'Page not found or an unexpected error occurred.' }} />));

    expect(container.querySelector('h1')?.textContent).toBe('Something went wrong');
    expect(container.querySelector('p')?.textContent).toBe(
      'Reloading the page usually clears it. Your tasks and sessions are still in this browser.',
    );
    expect(container.querySelector('pre')).toBeNull();
  });

  it('promises nothing in a browser that blocks site data', () => {
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('No.', 'SecurityError'); });
    act(() => root.render(<ErrorFallback />));
    read.mockRestore();

    expect(container.querySelector('p')?.textContent).toBe(
      'This browser is not letting Zephyr keep anything. Allow site data for this site, then reload the page.',
    );
  });
});

// A first visit with the network cut lands here, and the screen reloads itself once the network is back.
describe('the error screen and the network', () => {
  let reload;

  const network = (there) =>
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => there });

  beforeEach(() => {
    reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    network(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.navigator.onLine;
  });

  it('loads the page again when the network comes back', () => {
    act(() => root.render(<ErrorFallback />));

    act(() => window.dispatchEvent(new Event('online')));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does nothing on a network that comes back while no error is shown', () => {
    act(() => root.render(<p>all well</p>));

    act(() => window.dispatchEvent(new Event('online')));

    expect(reload).not.toHaveBeenCalled();
  });

  it('stops listening once the screen is gone', () => {
    act(() => root.render(<ErrorFallback />));
    act(() => root.render(<p>all well</p>));

    act(() => window.dispatchEvent(new Event('online')));

    expect(reload).not.toHaveBeenCalled();
  });

  it('leaves an error that happened online alone when the network blinks', () => {
    network(true);
    act(() => root.render(<ErrorFallback />));

    act(() => window.dispatchEvent(new Event('online')));

    expect(reload).not.toHaveBeenCalled();
  });
});
