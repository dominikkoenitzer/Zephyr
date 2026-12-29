import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

// The service worker answers every navigation with the app, so a server redirect never runs for a returning visitor.
describe('an old link the server redirects', () => {
  it('is redirected the same way by the app', () => {
    const routes = read('src/routes/routes.jsx');
    const { redirects } = JSON.parse(read('vercel.json'));
    expect(redirects.length).toBeGreaterThan(0);
    redirects.forEach(({ source, destination }) => {
      const route = new RegExp(`path: '${source.slice(1)}',\\s*element: <Navigate to="${destination}" replace />`);
      expect(routes, source).toMatch(route);
    });
  });
});
