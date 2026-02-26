/**
 * App.jsx — Root Application Component
 *
 * The top-level component that wires together authentication state
 * and renders the correct UI based on whether the user is logged in.
 *
 * Component tree:
 *   AppProvider (global state/context)
 *     └── AppInner
 *           ├── Loading spinner  (while Firebase auth resolves)
 *           ├── LoginPage        (when not authenticated)
 *           └── Authenticated layout
 *                 ├── Header     (top bar with recording button & profile)
 *                 ├── Dashboard  (4 draggable/resizable quadrant panels)
 *                 └── ReinforcementMeter (bottom rating bar)
 */
import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import LoginPage from './components/Auth/LoginPage';
import Header from './components/Header/Header';
import Dashboard from './components/Dashboard/Dashboard';
import ReinforcementMeter from './components/ReinforcementMeter/ReinforcementMeter';
import './App.css';

/**
 * AppInner — Inner shell rendered inside the AppProvider context.
 *
 * Reads auth state from context and decides which screen to show:
 * - Spinning loader while Firebase resolves auth on first load
 * - LoginPage if no user is signed in
 * - Full dashboard layout if authenticated
 */
function AppInner() {
  const { user, authLoading } = useApp();

  /** Show a centered spinner while Firebase checks if user is already signed in */
  if (authLoading) {
    return (
      <div className="app-loading">
        <div className="app-loading__spinner" />
        <p className="app-loading__text">Loading Hurshbin...</p>
      </div>
    );
  }

  /** No user session — show role selection + Google login */
  if (!user) return <LoginPage />;

  /** Authenticated — render the full teaching dashboard */
  return (
    <div className="app-root">
      <Header />
      <Dashboard />
      <ReinforcementMeter />
    </div>
  );
}

/**
 * App — Top-level export.
 * Wraps AppInner in AppProvider so all child components can
 * access global state (user, rating, recording, panels, etc.)
 * via the useApp() hook.
 */
export default function App() {
  return <AppProvider><AppInner /></AppProvider>;
}
