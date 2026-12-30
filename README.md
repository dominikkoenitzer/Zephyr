<div align="center">

<img src="public/android-icon-192x192.png" alt="Zephyr logo" width="96" height="96" />

# Zephyr

### Flow Through Focus

A free, **local-first** productivity app: a to-do list and a Pomodoro focus timer.
No login, no signup, no backend. Your tasks and sessions never leave your browser.

[![CI](https://github.com/dominikkoenitzer/Zephyr/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dominikkoenitzer/Zephyr/actions/workflows/ci.yml)
[![Live](https://img.shields.io/badge/live-zephyr-izanagi.vercel.app-d4531f?logo=vercel&logoColor=white)](https://zephyr-izanagi.vercel.app)
[![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8?logo=pwa&logoColor=white)](https://zephyr-izanagi.vercel.app)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-38bdf8?logo=tailwindcss&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-1.4-fbf0df?logo=bun&logoColor=black)

**[→ Try it live at zephyr-izanagi.vercel.app](https://zephyr-izanagi.vercel.app)**


<img src="docs/screenshot.png" alt="Zephyr: a to-do list and a Pomodoro focus timer" width="880" />

</div>

---

## Table of contents

- [Why Zephyr](#why-zephyr)
- [Features](#features)
- [Natural-language quick add](#natural-language-quick-add)
- [Command palette & keyboard](#command-palette--keyboard)
- [Focus presets](#focus-presets)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Architecture](#architecture)
- [Privacy](#privacy)
- [Deployment & CI/CD](#deployment--cicd)
- [Contributing](#contributing)
- [Author](#author)

## Why Zephyr

Most productivity apps want an account, a subscription, and a copy of your data on their servers. Zephyr wants none of that.

- **Local-first.** Every task and focus session lives in your browser's `localStorage`. No task or session is ever uploaded.
- **No login.** Open the app and start. There is no sign-up flow because there is no server.
- **Works offline.** Zephyr is an installable Progressive Web App. Install it and it keeps working without a connection, and when a new version ships it asks before reloading instead of swapping itself out mid-session.
- **Fast and distraction-free.** A dashboard, a list and a timer, a keyboard-first interface, and light, dark or system themes.
- **Small on purpose.** Notes, a journal and a calendar all lived here once and were removed. What is left is the part people actually used.

## Features

| Feature | What it does |
|---|---|
| **Tasks** | Due dates, priorities and `#tags`. [Natural-language quick add](#natural-language-quick-add) understands plain English as you type. Filter by due window or tag, and the list groups itself into Overdue / Today / Tomorrow / This week / Later. |
| **Focus Timer** | A Pomodoro timer drawn as a sunset: the sun crosses the sky and sets as the session ends, a moon on breaks. Four built-in [presets](#focus-presets) plus your own, session tracking, and a day streak that tells you when it is about to lapse. Breaks and the next session can start by themselves, and a session that ends while you are on another page is still logged and chimed. Every open tab shows the same timer. A mini timer floats on top of your other windows, in browsers that support Document Picture-in-Picture. |
| **Dashboard** | The day and the week at a glance: open and overdue tasks, focus time, what's up next and due soon, recent sessions and how much of the list is done. A first visit shows only what can be acted on. |
| **Command palette** | <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>K</kbd> from anywhere, or the search button in the top bar on a phone, searches your tasks and runs any command: new task, start a session, switch theme, export a backup. |
| **Keyboard-first** | [Single-key shortcuts](#command-palette--keyboard) for everything you do often, and <kbd>?</kbd> prints the map. |
| **Undo** | Deleting a task or clearing completed ones offers an Undo that restores them in place. |
| **Notifications** | Optional in-app reminders for upcoming due dates, plus a chime when a focus session ends and a system notification where the browser allows one. All toggleable. |
| **Light, dark, or system** | Pick a scheme or follow the OS. It changes live when your system does, and every open tab follows. |
| **Backup and restore** | Export everything to one JSON file and import it on any device. Import asks first: Replace puts the file in place of what is there, Merge adds the file to it, your own presets included, keeps the newer copy of each task and leaves this device's settings alone. Settings shows how much storage Zephyr is using and when you last exported, and Zephyr asks the browser to keep its storage. |

## Natural-language quick add

Type a task the way you'd say it and Zephyr extracts the structure for you, locally, with no AI and no network calls. A live preview shows what it detected before you hit enter.

```
Email Sam tomorrow !high #work
```

→ **Email Sam**, due tomorrow, high priority, tagged `work`.

| Token | Examples | Becomes |
|---|---|---|
| **Date** | `today`, `tonight`, `tomorrow`, `next monday`, `friday`, `in 3 days`, `aug 5`, `5 aug`, `dec 5 2027`, `12/25`, `2026-08-05`, with or without a `by`/`on`/`due` in front | Due date |
| **Time** | `at 3pm`, `15:30` | Due today, or tomorrow once that time has passed. The time stays in the title |
| **Priority** | `!high` · `!med` · `!low` (also `!h`/`!m`/`!l`, `!1`/`!2`/`!3`, `p1`/`p2`/`p3`) | Priority |
| **Tag** | `#work`, `#family` | Tags (lowercased, de-duplicated) |

## Command palette & keyboard

Press <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>K</kbd> (or <kbd>/</kbd>) anywhere to open the palette. It searches your tasks and it runs commands, so a task is two keystrokes away from being opened and a focus session is two from being started.

Single keys work whenever you're not typing in a field:

| Key | Does |
|---|---|
| <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>K</kbd> · <kbd>/</kbd> | Command palette |
| <kbd>N</kbd> | New task |
| <kbd>T</kbd> | Cycle light → dark → system |
| <kbd>G</kbd> then <kbd>H</kbd>/<kbd>T</kbd>/<kbd>F</kbd>/<kbd>S</kbd> | Go to Dashboard / Tasks / Focus / Settings |
| <kbd>?</kbd> | The full list |

On the focus timer: <kbd>Space</kbd> starts and pauses, <kbd>R</kbd> resets, <kbd>S</kbd> skips, <kbd>F</kbd> goes full screen.

## Focus presets

| Preset | Focus | Short break | Long break | Sessions until long break |
|---|---|---|---|---|
| **Pomodoro** | 25 min | 5 min | 15 min | 4 |
| **Short Focus** | 15 min | 3 min | 10 min | 4 |
| **Deep Work** | 45 min | 10 min | 20 min | 3 |
| **Meditation** | 10 min | 2 min | 5 min | 3 |

Every duration is adjustable, and you can save your own custom presets. Completed work sessions are tracked automatically so you can build a consistent daily streak.

## Tech stack

- **[React 19](https://react.dev/)** + **[Vite 8](https://vite.dev/)** (via `@vitejs/plugin-react-swc`)
- **[React Router v7](https://reactrouter.com/)** with lazy-loaded routes
- **[Tailwind CSS 4](https://tailwindcss.com/)** + **[Radix UI](https://www.radix-ui.com/)** primitives (shadcn-style)
- **[Motion](https://motion.dev/)** for animations: page transitions, layout animations, micro-interactions, all respecting reduced-motion
- **[lucide-react](https://lucide.dev/)** icons · **[sonner](https://sonner.emilkowal.ski/)** toasts
- **[Vitest](https://vitest.dev/)** + jsdom for unit tests
- **[Playwright](https://playwright.dev/)** + [axe](https://github.com/dequelabs/axe-core) for browser tests: every page in both themes at desktop and phone width, plus the timer, task and delete flows
- **[Bun](https://bun.sh/)** as the runtime, package manager, and script runner
- **[Vercel](https://vercel.com/)** hosting + `@vercel/analytics`
- **No backend.** State lives in the browser via `localStorage`

## Getting started

**Prerequisites:** [Git](https://git-scm.com/) and [Bun](https://bun.sh/) 1.4 or newer (the repo pins `1.4.2` in `.bun-version`). Bun is the runtime and package manager, so no separate Node.js install is needed. On Windows: `winget install --id Git.Git -e` and `winget install --id Oven-sh.Bun -e`.

```bash
# Clone
git clone https://github.com/dominikkoenitzer/Zephyr.git
cd Zephyr

# Install dependencies
bun install

# Start the dev server → http://localhost:1000
bun run dev
```

That's it. No `.env`, no database, no API keys.

Before the first `bun run e2e`, fetch the test browser once with `bunx playwright install chromium`.

## Scripts

| Command | Description |
|---|---|
| `bun run dev` | Start the Vite dev server on [http://localhost:1000](http://localhost:1000) |
| `bun run build` | Production build to `dist/` |
| `bun run preview` | Serve the production build, also on [http://localhost:1000](http://localhost:1000) |
| `bun run lint` | Run ESLint (`--max-warnings 0`, so warnings fail) |
| `bun run test` | Run the Vitest unit suite |
| `bun run e2e` | Build, serve and run the Playwright browser tests |

## Project structure

```
src/
├── app/            # AppLayout: the sidebar, the top bar and the page column
├── components/
│   ├── CommandPalette/ # Cmd/Ctrl+K search and commands
│   ├── FocusTimer/ # Pomodoro timer
│   ├── Shortcuts/  # The printed keyboard map
│   ├── TaskManager/# Tasks, filters & quick add
│   ├── Layout/     # Sidebar, MobileNav, TopBar, PageHeader, the mark
│   └── ui/         # Reusable shadcn-style primitives
├── hooks/          # useStore (reactive data hooks), useAppShortcuts, useTheme, usePageMeta, usePwaUpdate
├── lib/            # quickParse (NL parser), taskFilters, shortcuts, backup, utils
├── pages/          # Route-level screens
├── routes/         # routes.jsx (lazy-loaded route table)
└── services/       # localStorage, search, notification, theme (singletons)
```

## Architecture

Zephyr has no Redux, Zustand, or Context store. Application state lives in **singleton service classes** under `src/services/`, each persisting to `localStorage` (keys prefixed `zephyr_`, apart from `theme`, `focusTimerPresets`, `selectedFocusPreset` and `focusTimerBreakChimed`):

- **`localStorage.js`** is the canonical data store for tasks, focus sessions, the streak and settings. It owns the schema and the add/update/delete helpers.
- **`searchService.js`** does task search by title, description and `#tag`, wired into the <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> + <kbd>K</kbd> palette.
- **`notificationService.js`** polls for task due dates and plays a Web Audio chime.
- **`themeService.js`** handles light/dark/system via a class on `<html>`, applied before React renders to avoid a flash, and kept in step with the OS media query while the preference is "system".

Writes to tasks, sessions and settings broadcast a `zephyr:change` event. Reactive hooks in **`src/hooks/useStore.js`** (`useTasks`, `useSettings`) subscribe to it, along with the native `storage` event for cross-tab sync, so views update live without a global store. Routes are defined in `src/routes/routes.jsx`, lazy-loaded, and wrapped in a Suspense loader.

## Privacy

Zephyr is built around a simple promise: **your data is yours and stays on your device.**

- All content is stored in your browser's `localStorage`. There is no server and no account, and what you write is never sent anywhere.
- The hosted site counts page views with Vercel Analytics. For each view it records the time, the page address, the page you came from, your rough location (country, region, city), and your browser, system and device type. It sets no cookies.
- Because data is local there is no automatic cloud backup, but you can **export a full backup file** and import it on any device from **Settings → Data**, replacing what is there or merging with it. Clearing your browser data (or using **Delete all data** in Settings) removes everything permanently, and Safari can clear it by itself after about a week without a visit.

## Deployment & CI/CD

Zephyr is a static SPA deployed on **[Vercel](https://vercel.com/)** (live at **[zephyr-izanagi.vercel.app](https://zephyr-izanagi.vercel.app)**). SPA rewrites and security/cache headers are configured in [`vercel.json`](vercel.json). Deploys run through Vercel's Git integration on push to `main`; there is no deploy workflow in the repo.

One GitHub Actions workflow is included:

- **[`ci.yml`](.github/workflows/ci.yml)** runs on every push and pull request to `main` and every six hours: install, **lint**, **test**, **build**, then the **browser tests** in a second job.

[Dependabot](.github/dependabot.yml) keeps the bun and GitHub Actions dependencies up to date weekly.

## Contributing

Issues and pull requests are welcome. Before opening a PR:

```bash
bun run lint    # must pass with zero warnings
bun run test
bun run build
bun run e2e     # the browser tests; CI runs them too
```

Please keep features minimal and aligned with the local-first, no-backend design.

## Author

Built and written by [@dominikkoenitzer](https://github.com/dominikkoenitzer).



<div align="center">

If Zephyr helps you focus, consider starring the repo.

</div>
