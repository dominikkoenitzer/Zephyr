import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The PWA plugin is not loaded here, so its virtual module points at the registration it would serve.
  resolve: { alias: { 'virtual:pwa-register': 'vite-plugin-pwa/dist/client/build/register.js' } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{js,jsx}'],
  },
});
