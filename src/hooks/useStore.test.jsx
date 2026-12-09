import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, Profiler, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { localStorageService } from '../services/localStorage';
import { useSettings } from './useStore';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let renders;

const Reader = () => {
  const [settings] = useSettings();
  return <output>{settings.workDuration}</output>;
};

// Saves on mount. Effects run in tree order, so this one writes before a later sibling subscribes.
const Writer = () => {
  useEffect(() => {
    localStorageService.saveSettings({ workDuration: 50 });
  }, []);
  return null;
};

describe('useStoreValue', () => {
  beforeEach(() => {
    localStorage.clear();
    renders = 0;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows a write made between its first render and its subscription', () => {
    act(() => root.render(<><Writer /><Reader /></>));
    expect(container.querySelector('output').textContent).toBe('50');
  });

  it('renders once on mount when nothing changed', () => {
    act(() => root.render(<Profiler id="reader" onRender={() => { renders += 1; }}><Reader /></Profiler>));
    expect(container.querySelector('output').textContent).toBe('25');
    expect(renders).toBe(1);
  });
});
