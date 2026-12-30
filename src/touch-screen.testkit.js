import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import postcss from 'postcss';
import { compile } from 'tailwindcss';

// jsdom applies no Tailwind, so a control's look on a touch tablet is read from the CSS Tailwind writes for its classes.
const base = dirname(createRequire(import.meta.url).resolve('tailwindcss/package.json'));
const compiler = await compile('@import "tailwindcss";', {
  base,
  loadStylesheet: async () => ({ path: join(base, 'index.css'), base, content: readFileSync(join(base, 'index.css'), 'utf8') }),
});

/** A tablet held in the hand: no hover, no fine pointer, 820 px wide, nothing focused. */
const TABLET = { width: 820, hover: false, touch: true };

const mediaHolds = (query, screen) =>
  query.split(/\s+and\s+/).every((part) => {
    const p = part.replace(/[()\s]/g, '');
    if (p === 'hover:hover') return screen.hover;
    if (p === 'hover:none') return !screen.hover;
    if (p === 'notany-pointer:coarse') return !screen.touch;
    const min = p.match(/^width>=([\d.]+)rem$/);
    if (min) return screen.width >= Number(min[1]) * 16;
    const max = p.match(/^width<([\d.]+)rem$/);
    if (max) return screen.width < Number(max[1]) * 16;
    return false;
  });

/** The value each property ends up with for an element's own classes, on that screen with nothing hovered or focused. */
export function computedOnTouch(el, props = ['opacity', 'pointer-events', 'display'], screen = TABLET) {
  const classes = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
  const own = new Set(classes);
  const css = postcss.parse(compiler.build(classes));
  const result = {};
  css.walkDecls((decl) => {
    if (!props.includes(decl.prop)) return;
    const rule = decl.parent;
    // Only a rule for the bare class: :hover, :focus-within, group and peer states are not there on a tap that has not landed.
    if (rule.type !== 'rule' || !/^\.[^\s:]*$/.test(rule.selector.replace(/\\./g, 'x'))) return;
    // The compiler keeps every class it was ever given, so only this element's own count.
    if (!own.has(rule.selector.slice(1).replace(/\\(.)/g, '$1'))) return;
    for (let at = rule.parent; at && at.type !== 'root'; at = at.parent) {
      if (at.type === 'atrule' && at.name === 'media' && !mediaHolds(at.params, screen)) return;
      if (at.type === 'atrule' && at.name === 'supports') continue;
    }
    result[decl.prop] = decl.value;
  });
  return result;
}

/** Whether a finger can see what it would tap: shown, not see-through, and taking the tap. */
export function seenAndTappable(el, screen = TABLET) {
  const chain = [];
  for (let node = el; node && node.nodeType === 1; node = node.parentElement) chain.push(computedOnTouch(node, undefined, screen));
  const hidden = chain.some((c) => c.display === 'none');
  const clear = chain.some((c) => c.opacity !== undefined && parseFloat(c.opacity) === 0);
  const taps = (chain.find((c) => c['pointer-events']) || {})['pointer-events'] !== 'none';
  return { seen: !hidden && !clear, tappable: !hidden && taps };
}
