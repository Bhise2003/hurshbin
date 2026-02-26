/**
 * QuadrantPanel.jsx — Reusable Panel Shell Component
 *
 * Renders the coloured header bar and body area that wraps every
 * quadrant on the dashboard (Zoom, Whiteboard, Video, Library).
 *
 * Features:
 *  - Coloured header with icon + title (passed as props)
 *  - Maximize/restore button in the top-right corner
 *  - Accepts an optional onToggleMaximize override so the parent
 *    (Dashboard) can intercept the action and broadcast it via socket
 *  - Prevents drag from triggering when clicking the maximize button
 */
import React from 'react';
import { useApp } from '../../context/AppContext';
import './QuadrantPanel.css';

/**
 * ICONS — SVG icon for each panel type.
 * Keyed by the panel's `icon` prop value.
 */
const ICONS = {
  zoom: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="white">
      <rect x="2" y="6" width="14" height="12" rx="2"/>
      <path d="M16 10l6-4v12l-6-4V10z"/>
    </svg>
  ),
  whiteboard: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
      <rect x="3" y="3" width="18" height="14" rx="2"/>
      <path d="M8 21h8M12 17v4" strokeLinecap="round"/>
    </svg>
  ),
  video: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="white">
      <rect x="2" y="6" width="14" height="12" rx="2"/>
      <path d="M16 10l6-4v12l-6-4V10z"/>
    </svg>
  ),
  library: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" strokeLinecap="round"/>
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
    </svg>
  ),
};

/**
 * QuadrantPanel — Panel shell with a coloured header and scrollable body.
 *
 * @param {{ id, title, headerColor, icon, children, onToggleMaximize }} props
 * @param {string}           props.id               - Panel identifier ('zoom' | 'whiteboard' etc.)
 * @param {string}           props.title            - Text shown in the header bar
 * @param {string}           props.headerColor      - CSS colour string for the header background
 * @param {string}           props.icon             - Icon key from the ICONS map above
 * @param {React.ReactNode}  props.children         - Panel content (ZoomPanel, WhiteboardPanel etc.)
 * @param {Function}         [props.onToggleMaximize] - Optional override for the maximize button.
 *                                                     If provided, called instead of the default
 *                                                     toggleMaximize from context. Used by Dashboard
 *                                                     to also broadcast the event via socket.
 */
export default function QuadrantPanel({ id, title, headerColor, icon, children, onToggleMaximize }) {
  const { maximizedPanel, toggleMaximize } = useApp();

  /**
   * handleMaximize — Picks the correct maximize handler.
   * Dashboard passes onToggleMaximize to sync the action via Socket.io.
   * If not provided (e.g. in tests or isolated usage), falls back to the
   * local toggleMaximize from AppContext.
   */
  const handleMaximize = onToggleMaximize || toggleMaximize;

  /** Whether this specific panel is currently maximised */
  const isMaximized = maximizedPanel === id;

  return (
    <div className="q-panel">
      {/* ── Header bar — acts as drag handle for react-grid-layout ── */}
      <div className="q-panel__header" style={{ backgroundColor: headerColor }}>
        <div className="q-panel__header-left">
          <span className="q-panel__icon">{ICONS[icon]}</span>
          <span className="q-panel__title">{title}</span>
        </div>

        {/*
         * Maximize button — stopPropagation on mouseDown prevents
         * react-grid-layout from treating the click as a drag start.
         */}
        <button
          className="q-panel__maximize-btn"
          onClick={(e) => { e.stopPropagation(); handleMaximize(id); }}
          onMouseDown={(e) => e.stopPropagation()}
          title={isMaximized ? 'Restore' : 'Maximize'}
        >
          {/* Restore icon — shown when panel is maximised */}
          {isMaximized ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
              <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" strokeLinecap="round"/>
            </svg>
          ) : (
            /* Maximize icon — shown when panel is in normal size */
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
        </button>
      </div>

      {/* ── Panel body — scrollable content area ── */}
      <div className="q-panel__body">{children}</div>
    </div>
  );
}
