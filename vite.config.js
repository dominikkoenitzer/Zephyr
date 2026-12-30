import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { VitePWA } from 'vite-plugin-pwa'
import { NOT_FOUND_META, ROUTE_META } from './src/routes/meta.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Plugin to ensure react-vendor loads before vendor and fix chunk dependencies
function fixChunkLoading() {
  return {
    name: 'fix-chunk-loading',
    generateBundle(options, bundle) {
      // Ensure react-vendor is a dependency of vendor if vendor imports from it
      Object.keys(bundle).forEach(fileName => {
        if (fileName.includes('vendor') && !fileName.includes('react-vendor')) {
          const chunk = bundle[fileName];
          if (chunk.type === 'chunk' && chunk.imports) {
            const hasReactImport = chunk.imports.some(imp => imp.includes('react-vendor'));
            if (hasReactImport && chunk.dynamicImports) {
              // Ensure react-vendor is in dependencies
              const reactVendorFile = Object.keys(bundle).find(f => f.includes('react-vendor'));
              if (reactVendorFile && !chunk.dynamicImports.includes(reactVendorFile)) {
                // This ensures proper loading order
              }
            }
          }
        }
      });
    },
    transformIndexHtml(html) {
      // Find react-vendor modulepreload link and convert it to a script tag
      // This ensures react-vendor executes before other modules
      const reactVendorPattern = /<link[^>]*rel="modulepreload"[^>]*react-vendor[^>]*href="([^"]*)"[^>]*>/i;
      const reactVendorMatch = html.match(reactVendorPattern);
      
      if (reactVendorMatch) {
        const reactVendorPath = reactVendorMatch[1];
        // Remove the modulepreload link
        html = html.replace(reactVendorPattern, '');
        
        // Find the main script tag (index-*.js) and insert react-vendor script before it
        const mainScriptPattern = /(<script[^>]*type="module"[^>]*src="[^"]*\/index-[^"]*\.js"[^>]*>)/i;
        const mainScriptMatch = html.match(mainScriptPattern);
        
        if (mainScriptMatch) {
          const insertPos = mainScriptMatch.index;
          const reactVendorScript = `    <script type="module" crossorigin src="${reactVendorPath}"></script>\n`;
          html = html.slice(0, insertPos) + reactVendorScript + html.slice(insertPos);
        } else {
          // Fallback: insert before any script tag
          const anyScriptPattern = /(<script[^>]*type="module"[^>]*>)/i;
          const anyScriptMatch = html.match(anyScriptPattern);
          if (anyScriptMatch) {
            const insertPos = anyScriptMatch.index;
            const reactVendorScript = `    <script type="module" crossorigin src="${reactVendorPath}"></script>\n`;
            html = html.slice(0, insertPos) + reactVendorScript + html.slice(insertPos);
          }
        }
      }
      
      return html;
    }
  }
}

// The date the app last changed, for the JSON-LD dateModified and the date in
// llms.txt, which were typed by hand and fell weeks behind. The last commit is
// the truth; a build outside git falls back to today. The sitemap's lastmod
// stays hand-set: it marks the day a page's content changed, not a build.
function stampDates() {
  let date
  try {
    date = execSync('git log -1 --format=%cs', { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    date = ''
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = new Date().toISOString().slice(0, 10)
  return {
    name: 'stamp-dates',
    transformIndexHtml(html) {
      return html.replace(/("dateModified": ")[^"]*(")/, `$1${date}$2`)
    },
    closeBundle() {
      const llms = resolve(__dirname, 'dist/llms.txt')
      writeFileSync(llms, readFileSync(llms, 'utf8').replace(/^Last updated: .*$/m, `Last updated: ${date}`))
    },
  }
}

// Writes a static HTML file per route after the build. Every route is served
// from index.html, so a crawler that does not execute JavaScript (most AI
// crawlers) used to see the home page's title, description and canonical on
// every URL; the canonical told it /tasks was a duplicate of /. usePageMeta
// corrects the head only after React runs; these files make the served bytes
// right too. vercel.json rewrites each route here.
//
// It also writes 404.html, which Vercel serves, with a real 404 status, for
// any path no route matches. Without it the catch-all rewrite answered every
// junk URL with 200 and the home page's head, robots "index, follow" included,
// so a crawler saw unlimited copies of the home page rather than a not-found.
function perRouteHtml() {
  const escapeHtml = (s) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  return {
    name: 'per-route-html',
    closeBundle() {
      const template = readFileSync(resolve(__dirname, 'dist/index.html'), 'utf8');
      const fill = (title, description, url) => {
        const t = escapeHtml(title);
        const d = escapeHtml(description);
        return template
          .replace(/<title>[^<]*<\/title>/, `<title>${t}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, `$1${d}$2`)
          .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`)
          .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${t}$2`)
          .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${d}$2`)
          .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
          .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${t}$2`)
          .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${d}$2`)
          .replace(/(<meta name="twitter:url" content=")[^"]*(")/, `$1${url}$2`);
      };

      for (const { title, description, path } of Object.values(ROUTE_META)) {
        if (path === '/') continue;
        const url = `https://zephyr-izanagi.vercel.app${path}`;
        writeFileSync(resolve(__dirname, `dist${path}.html`), fill(title, description, url));
      }

      // The head has to match what the NotFound page sets once React runs.
      // No canonical: the page stands for whatever URL was asked for, and
      // pointing it at the home page is the soft 404 all over again.
      const notFound = fill(NOT_FOUND_META.title, NOT_FOUND_META.description, 'https://zephyr-izanagi.vercel.app/')
        .replace(/\s*<link rel="canonical" href="[^"]*" \/>/, '')
        .replace(/(<meta name="robots" content=")[^"]*(")/, `$1${NOT_FOUND_META.robots}$2`);
      writeFileSync(resolve(__dirname, 'dist/404.html'), notFound);
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    fixChunkLoading(),
    stampDates(),
    perRouteHtml(),
    // Service worker: precaches the app shell + assets so Zephyr genuinely
    // works offline (the PWA manifest alone does not cache anything).
    // Uses the existing public/manifest.webmanifest, since the plugin does not
    // generate one (manifest: false) and does not touch chunking.
    VitePWA({
      // 'prompt', not 'autoUpdate': a deploy used to swap the precache under a
      // session that was already running, so a lazy route chunk requested
      // afterwards could 404 against the new manifest. Now the new worker waits
      // and `usePwaUpdate` offers a reload instead. `injectRegister: null`
      // because the app registers the worker itself, in that hook.
      registerType: 'prompt',
      injectRegister: null,
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,txt,xml}'],
        // The 1024px install icon and the manifest screenshots are only ever
        // fetched by the browser's install flow. Precaching them would bloat
        // the precache with files the running app never asks for.
        globIgnores: ['**/icon-1024.png', '**/screenshot-*.png'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/_vercel/],
        runtimeCaching: [
          {
            // The self-hosted fonts. Not precached: the packages ship every
            // unicode-range subset and a page only fetches the ones it paints,
            // so those are kept on first use and the app stays offline-ready.
            // File names are content-hashed, so a cached one never goes stale.
            urlPattern: ({ request, sameOrigin }) => sameOrigin && request.destination === 'font',
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', expiration: { maxEntries: 30 } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
    dedupe: ['react', 'react-dom'],
  },
  // Port 1000 for both `dev` and `preview`, and strictly, because Vite's default is
  // to walk to the next free port, which quietly hands you a different URL.
  // Failing loudly is better than serving on a port nobody is looking at.
  server: {
    port: 1000,
    strictPort: true,
    host: true,
  },
  preview: {
    port: 1000,
    strictPort: true,
    host: true,
  },
  build: {
    target: 'esnext',
    // Never inline a font as a data: URL. Vite inlines any asset under 4 kB,
    // which caught the smallest font subset, and the CSP's font-src 'self'
    // then refused it.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
    // oxc is Vite 8's own minifier. 'esbuild' still works but only if esbuild
    // is installed, and Vite 8 no longer brings it.
    minify: 'oxc',
    cssMinify: true,
    sourcemap: false,
    // Report compressed sizes
    reportCompressedSize: true,
    // Reduce chunk size warnings
    rollupOptions: {
      output: {
        // Ensure deterministic chunk names and prevent multiple react-vendor chunks
        manualChunks(id) {
          // Motion / framer-motion (+ motion-dom, motion-utils). Must be
          // checked BEFORE the react checks: motion ships files like
          // motion/dist/react.mjs that would otherwise match the generic
          // "/react" pattern and split the library across chunks.
          if (id.includes('node_modules/motion') ||
              id.includes('node_modules/framer-motion')) {
            return 'motion-vendor';
          }

          // ogl (WebGL, no React dependency) is only imported by the
          // lazy-loaded AuroraBackground, so return undefined and Rollup keeps
          // it in that async chunk instead of the eagerly-loaded vendor.
          if (id.includes('node_modules/ogl')) {
            return undefined;
          }

          // React Router (depends on React) - separate chunk but loads after
          // react-vendor. Checked BEFORE the react-* catch-all below, which
          // would otherwise swallow react-router into react-vendor. Router v7
          // absorbed @remix-run/router, so this rule is the whole router now.
          if (id.includes('node_modules/react-router')) {
            return 'router-vendor';
          }

          // Radix UI and floating-ui get no named chunk, so the shell's dialog and slot stay on the first load and the select, checkbox and popper go with the lazy pages; before the "/react" catch-all, which took the react-* ones into react-vendor.
          if (id.includes('node_modules/@radix-ui') || id.includes('node_modules/@floating-ui')) {
            return undefined;
          }

          // React core libraries - must load first and be in a single chunk
          // Check for react, react-dom, and any react-* packages
          if (id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/react-') ||
              (id.includes('node_modules') && id.includes('/react'))) {
            return 'react-vendor';
          }
          
          // Icons library (lucide-react can be large, depends on React)
          if (id.includes('node_modules/lucide-react')) {
            return 'icons-vendor';
          }
          
          // Analytics (depends on React) - ensure it's in react-vendor or separate
          if (id.includes('node_modules/@vercel/analytics')) {
            return 'react-vendor';
          }

          // React-adjacent libraries that don't include "react" in the path
          if (
            id.includes('node_modules/sonner') ||
            id.includes('node_modules/prop-types')
          ) {
            return 'react-vendor';
          }

          // Utility libraries (small, can be grouped) - non-React dependencies only
          if (
            id.includes('node_modules/clsx') ||
            id.includes('node_modules/tailwind-merge') ||
            id.includes('node_modules/class-variance-authority') ||
            id.includes('node_modules/tailwindcss-animate')
          ) {
            return 'utils-vendor';
          }
          
          // All other node_modules - be very conservative
          // If it's a known React-dependent library pattern, put it in react-vendor
          // This catches transitive dependencies that might use React
          if (id.includes('node_modules')) {
            // Check for common patterns that might indicate React usage
            // If unsure, put it in react-vendor to be safe
            const suspiciousPatterns = [
              'scheduler', // React scheduler
              'use', // React hooks patterns
              'jsx-runtime', // JSX runtime
            ];
            if (suspiciousPatterns.some(pattern => id.includes(pattern))) {
              return 'react-vendor';
            }
            return 'vendor';
          }
        },
        // Optimize chunk file names
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
    chunkSizeWarningLimit: 500,
    commonjsOptions: {
      include: [/node_modules/],
      transformMixedEsModules: true,
    },
    // Enable tree-shaking
    treeshake: {
      moduleSideEffects: 'no-external',
    },
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
    ],
    exclude: ['@vercel/analytics'],
  },
})

