import { describe, expect, it } from 'vitest';
import config from '../vite.config.js';

const { manualChunks } = config.build.rollupOptions.output;
const at = (path) => `/app/node_modules/${path}`;

// What the app shell imports before the first page can paint: React, the router, the dialogs of the palette and the key map, the button's slot.
const SHELL = [
  'react/index.js',
  'react-dom/client.js',
  'react/jsx-runtime.js',
  'scheduler/index.js',
  '@radix-ui/react-dialog/dist/index.mjs',
  '@radix-ui/react-slot/dist/index.mjs',
  '@radix-ui/react-primitive/dist/index.mjs',
  '@radix-ui/react-dismissable-layer/dist/index.mjs',
  '@radix-ui/react-focus-scope/dist/index.mjs',
  '@radix-ui/react-portal/dist/index.mjs',
  '@radix-ui/react-presence/dist/index.mjs',
  '@radix-ui/primitive/dist/index.mjs',
  'react-remove-scroll/dist/es2015/index.js',
  'aria-hidden/dist/es2015/index.js',
  'sonner/dist/index.mjs',
  'clsx/dist/clsx.mjs',
];

// Only the lazy Tasks, Focus and Settings pages use these: the select, the checkbox, and the popper that places the select's list.
const LAZY_ONLY = [
  '@radix-ui/react-select/dist/index.mjs',
  '@radix-ui/react-checkbox/dist/index.mjs',
  '@radix-ui/react-popper/dist/index.mjs',
  '@radix-ui/react-arrow/dist/index.mjs',
  '@radix-ui/react-collection/dist/index.mjs',
  '@radix-ui/react-use-size/dist/index.mjs',
  '@radix-ui/react-visually-hidden/dist/index.mjs',
  '@radix-ui/number/dist/index.mjs',
  '@floating-ui/react-dom/dist/floating-ui.react-dom.mjs',
  '@floating-ui/dom/dist/floating-ui.dom.mjs',
  '@floating-ui/core/dist/floating-ui.core.mjs',
  '@floating-ui/utils/dist/floating-ui.utils.mjs',
];

describe('the vendor chunks', () => {
  const firstLoad = new Set(SHELL.map((path) => manualChunks(at(path))).filter(Boolean));

  it('keeps code that only lazy pages use out of every chunk the shell loads', () => {
    const pulled = LAZY_ONLY.filter((path) => firstLoad.has(manualChunks(at(path))));
    expect(pulled).toEqual([]);
  });

  it('still keeps React and React DOM together in one chunk', () => {
    expect(manualChunks(at('react/index.js'))).toBe('react-vendor');
    expect(manualChunks(at('react-dom/client.js'))).toBe('react-vendor');
  });
});
