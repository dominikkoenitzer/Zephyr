import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { LazyMotion, domMax, MotionConfig, m } from 'motion/react';
import { toast } from 'sonner';
import TopBar from '../components/Layout/TopBar';
import Sidebar from '../components/Layout/Sidebar';
import MobileNav from '../components/Layout/MobileNav';
import Footer from '../components/Layout/Footer';
import CommandPalette from '../components/CommandPalette/CommandPalette';
import ShortcutsDialog from '../components/Shortcuts/ShortcutsDialog';
import { Toaster } from '../components/ui/toast';
import { themeService } from '../services/themeService';
import { notificationService } from '../services/notificationService';
import { keepDamagedData, localStorageService } from '../services/localStorage';
import { requestPersistentStorage } from '../lib/backup';
import { useAppShortcuts } from '../hooks/useAppShortcuts';
import { useGoTo } from '../hooks/useGoTo';
import { usePwaUpdate } from '../hooks/usePwaUpdate';
import { useTimerWatch } from '../hooks/useTimerWatch';
import { useTimerTitle } from '../hooks/useTimerTitle';
import { PipProvider } from '../components/FocusTimer/MiniTimer';

// The countdown in the browser tab, as Focus shows it; its own component, so the second's tick re-renders nothing else.
function TabCountdown({ active }) {
  useTimerTitle(active);
  return null;
}

const THEME_LABEL = { light: 'Light theme', dark: 'Dark theme', system: 'Matching your system' };

function AppLayout() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const location = useLocation();
  const navigate = useGoTo();
  const [firstPath] = useState(location.pathname);
  const [navigated, setNavigated] = useState(false);
  if (!navigated && location.pathname !== firstPath) setNavigated(true);
  // Back and forward move the route under an open palette or sheet; it goes with the page it was opened on.
  const [overlayPath, setOverlayPath] = useState(location.pathname);
  if (overlayPath !== location.pathname) {
    setOverlayPath(location.pathname);
    setPaletteOpen(false);
    setShortcutsOpen(false);
  }

  // Registers the service worker, and offers a reload when a new build lands.
  usePwaUpdate();

  // Focus runs its own countdown; on every other page the shell finishes a
  // session that runs out.
  useTimerWatch(location.pathname !== '/focus');

  useEffect(() => {
    themeService.initialize();

    // Start notification checking
    notificationService.startChecking();

    // Everything lives in this browser; ask it not to clear that (lib/backup).
    requestPersistentStorage();

    // Said once a visit, up front: every page works, and none of it is kept.
    if (localStorageService.isBlocked()) {
      toast.error('Nothing will be kept', {
        id: 'storage-blocked',
        description: 'This browser is not letting Zephyr save. Allow site data for this site, then reload the page.',
        duration: 12000,
      });
    }

    // An empty list where tasks were is explained, not left to be found.
    const damaged = keepDamagedData();
    if (damaged) {
      toast.error('Some of your data could not be read', {
        id: 'data-damaged',
        description: damaged.kept
          ? 'A copy is kept here and goes into your next backup.'
          : 'Storage is too full to keep a copy. Delete something, then reload the page.',
        duration: 12000,
      });
    }

    return () => {
      notificationService.stopChecking();
    };
  }, []);

  // The palette and the keyboard map are both mounted here, so a command can
  // be run from any route without each page wiring it up.
  const shortcutsBackRef = useRef(null);
  const paletteBackRef = useRef(null);
  const openPalette = useCallback(() => {
    // Opened over the keyboard map, whose buttons go with it: the palette goes back where the map would have.
    paletteBackRef.current = shortcutsOpen ? shortcutsBackRef.current : null;
    if (shortcutsOpen) shortcutsBackRef.current = null;
    setShortcutsOpen(false);
    setPaletteOpen(true);
  }, [shortcutsOpen]);
  const openShortcuts = useCallback((back) => {
    shortcutsBackRef.current = back instanceof HTMLElement ? back : document.activeElement;
    setShortcutsOpen(true);
  }, []);

  // Page-level intents travel as query params, and the page answers them during
  // its own render, then strips the param.
  const newTask = useCallback(() => navigate('/tasks?new=1'), [navigate]);

  const toggleTheme = useCallback(() => {
    const { preference } = themeService.cyclePreference();
    // "System" is invisible when it happens to match what you already had, so
    // the switch says which of the three you landed on.
    toast(THEME_LABEL[preference], { duration: 1600 });
  }, []);

  useAppShortcuts({
    onOpenPalette: openPalette,
    onOpenShortcuts: openShortcuts,
    onNewTask: newTask,
    onToggleTheme: toggleTheme,
    onNavigate: navigate,
  });

  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <PipProvider>
        <div className="min-h-dvh bg-background transition-colors duration-300">
          {/* Keyboard / screen-reader users can jump straight to the content */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:z-100 focus:left-3 focus:top-3 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
          >
            Skip to main content
          </a>

          <Sidebar />
          <TabCountdown active={location.pathname !== '/focus'} />

          {/* The content column. The window scrolls, the sidebar stays put
              beside it and the top bar sticks to the top of the column. */}
          <div className="flex min-h-dvh flex-col lg:pl-(--sidebar-width)">
            <TopBar onSearchClick={openPalette} />

            <main
              id="main-content"
              tabIndex={-1}
              className="flex flex-1 flex-col px-responsive pb-8 focus:outline-none lg:pl-3"
            >
              {/* Re-keyed per route so every page mounts with a quick
                  fade-and-rise. Enter-only (no exit) keeps navigation snappy.
                  The first page of a visit appears at once: a fade there only
                  held back the first paint of the page itself. */}
              <m.div
                key={location.pathname}
                initial={navigated ? { opacity: 0, y: 10 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
                className="page-width flex flex-1 flex-col"
              >
                {/* Whether this is a page after the first, for a page with an entrance of its own. */}
                <Outlet context={navigated} />
              </m.div>
            </main>
            <Footer />
          </div>

          <MobileNav />

          <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            onShowShortcuts={openShortcuts}
            onNewTask={newTask}
            returnFocusRef={paletteBackRef}
          />
          <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} returnFocusRef={shortcutsBackRef} />
          <Toaster />
          {/* A new page starts at its top; Back returns to where you were. */}
          <ScrollRestoration />
        </div>
        </PipProvider>
      </MotionConfig>
    </LazyMotion>
  );
}

export default AppLayout;
