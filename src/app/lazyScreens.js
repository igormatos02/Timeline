import React from 'react';
import { parseRoute } from './routes.js';

// Whole screens loaded on demand (code splitting): each person only downloads the ones they open
export const LandingPage = React.lazy(() => import('../components/landing/LandingPage.jsx'));
export const PlatformHome = React.lazy(() => import('../components/landing/PlatformHome.jsx'));
export const ProductPlansPage = React.lazy(() => import('../components/plans/ProductPlansPage.jsx'));
export const AppHubView = React.lazy(() => import('./AppHubView.jsx'));

const loadWorkspace = () => import('./AppMainArea.jsx');
export const AppMainArea = React.lazy(loadWorkspace);

/** Downloads the timeline in advance, so that it is ready when a timeboard opens. */
export function preloadWorkspace() {
  // Offline: it is asked for again when the timeboard opens
  loadWorkspace().catch(() => {});
}

// A timeboard opened by its address: the timeline comes together with the app, and not after it
if (parseRoute().timeboardId) preloadWorkspace();
