// Ensure React loads first by importing it at the very top
import React from 'react';
import ReactDOM from 'react-dom/client';
// Import React Router after React
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
// Import Analytics after React
import { Analytics as VercelAnalytics } from '@vercel/analytics/react';
import { routes } from './routes/routes';
// Self-hosted, so the first paint waits on no third-party stylesheet and
// no visitor's address goes to a font CDN.
import '@fontsource-variable/manrope/wght.css';
import './index.css';
import { themeService } from './services/themeService';
import { pathOnly } from './lib/pathOnly';
import { watchArrival } from './lib/arrival';

// Paint the stored theme before React renders, so there is no flash of the
// wrong scheme. This also starts following the OS while the preference is
// "system".
themeService.initialize();

// v7_startTransition was a v6 opt-in; it is the behaviour in v7 and passing
// the flag now only earns a deprecation warning.
const router = createBrowserRouter(routes);
watchArrival(router);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RouterProvider router={router} />
    <VercelAnalytics beforeSend={pathOnly} />
  </React.StrictMode>
);