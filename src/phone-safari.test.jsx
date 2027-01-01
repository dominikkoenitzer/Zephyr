// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwind from '@tailwindcss/postcss';
import postcss from 'postcss';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';

import ErrorFallback from './components/ErrorBoundary/ErrorFallback';
import { CustomNumberInput } from './components/ui/custom-number-input';
import { Input } from './components/ui/input';

// No layout engine here, so these read the built stylesheet for the classes a component really renders.
const from = fileURLToPath(new URL('./index.css', import.meta.url));
let sheet;

beforeAll(async () => {
  sheet = (await postcss([tailwind()]).process(readFileSync(from, 'utf8'), { from })).root;
}, 60_000);

/** The last value of a property for these selectors outside media queries, among the rules for every browser or only those for the iPhone. */
const lastValue = (selectors, prop, iphone = false) => {
  let value;
  sheet.walkDecls(prop, (decl) => {
    const around = [];
    for (let at = decl.parent; at.type !== 'root'; at = at.parent) around.push(at);
    if (around.some((at) => at.name === 'media')) return;
    const rule = around.find((at) => at.type === 'rule');
    const only = around.some((at) => at.name === 'supports' && /-webkit-touch-callout:\s*none/.test(at.params));
    if (only === iphone && selectors.includes(rule?.selector.replace(/\\/g, ''))) value = decl.value;
  });
  return value;
};

const classesOf = (html, tag) => html.match(new RegExp(`<${tag}[^>]*class="([^"]*)"`))[1].split(' ').map((c) => `.${c}`);

describe('Safari on the phone', () => {
  it.each([
    ['a text field', <Input key="t" />, 'var(--text-sm)'],
    ['a number field', <CustomNumberInput key="n" value={5} onChange={() => {}} />, '15px'],
  ])('has no reason to zoom into %s, which keeps its size elsewhere', (_, field, elsewhere) => {
    const classes = classesOf(renderToStaticMarkup(field), 'input');

    expect(lastValue(classes, 'font-size', true)).toBe('var(--text-base)');
    expect(lastValue(classes, 'font-size')).toBe(elsewhere);
  });

  it('gets a page and an error screen no taller than the space between its bars', () => {
    expect(lastValue(['body'], 'min-height')).toBe('100dvh');
    expect(lastValue(classesOf(renderToStaticMarkup(<ErrorFallback />), 'div'), 'min-height')).toBe('100dvh');
  });
});
