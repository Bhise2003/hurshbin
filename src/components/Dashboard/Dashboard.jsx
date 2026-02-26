/**
 * Dashboard.jsx — Main 4-Panel Grid Layout
 *
 * ✅ FIX 1: onMaximize now uses the authoritative newMaximizedPanel value
 *           broadcast by the server instead of doing a local toggle.
 *           Local toggles went the wrong direction when student state drifted.
 *
 * ✅ FIX 2: On socket reconnect, re-emits join-room so the server restores
 *           the role entry in its rooms map. Without this, socket.reconnect
 *           wiped the server-side role and panel-maximize was silently dropped.
 */
import React, { useState, useEffect, useCallback } from 'react';
import GridLayout from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { useApp } from '../../context/AppContext';
import QuadrantPanel from '../QuadrantPanel/QuadrantPanel';
import ZoomPanel from '../quadrants/ZoomPanel';
import WhiteboardPanel from '../quadrants/WhiteboardPanel';
import VideoPanel from '../quadrants/VideoPanel';
import LibraryPanel from '../quadrants/LibraryPanel';
import { getSocket } from '../../services/socket';
import './Dashboard.css';

const PANEL_META = {
  zoom:       { title: 'Live Video Call (Zoom)', color: '#2c2c2c', icon: 'zoom'       },
  whiteboard: { title: 'Whiteboard',             color: '#f97316', icon: 'whiteboard' },
  video:      { title: 'Study Video',            color: '#d97706', icon: 'video'      },
  library:    { title: 'Lesson Library & Notes', color: '#7c3aed', icon: 'library'    },
};

const DEFAULT_LAYOUT = [
  { i: 'zoom',       x: 0, y: 0, w: 6, h: 9, minW: 3, minH: 5 },
  { i: 'whiteboard', x: 6, y: 0, w: 6, h: 9, minW: 3, minH: 5 },
  { i: 'video',      x: 0, y: 9, w: 6, h: 9, minW: 3, minH: 5 },
  { i: 'library',    x: 6, y: 9, w: 6, h: 9, minW: 3, minH: 5 },
];

const MOBILE_LAYOUT = [
  { i: 'zoom',       x: 0, y: 0,  w: 12, h: 10, minW: 12, minH: 6 },
  { i: 'whiteboard', x: 0, y: 10, w: 12, h: 10, minW: 12, minH: 6 },
  { i: 'video',      x: 0, y: 20, w: 12, h: 10, minW: 12, minH: 6 },
  { i: 'library',    x: 0, y: 30, w: 12, h: 10, minW: 12, minH: 6 },
];

export default function Dashboard() {
  const {
    maximizedPanel,
    setMaximizedPanel,
    toggleMaximize,
    userProfile,
    sessionRoomId,
    user,
  } = useApp();

  const [layout, setLayout]       = useState(DEFAULT_LAYOUT);
  const [isMobile, setIsMobile]   = useState(window.innerWidth <= 768);
  const [gridWidth, setGridWidth] = useState(window.innerWidth);

  const role      = userProfile?.role || localStorage.getItem('hurshbin-role') || 'student';
  const isTeacher = role === 'teacher';
  const socket    = getSocket();

  // ── Window resize ─────────────────────────────────────────
  useEffect(() => {
    const onResize = () => {
      setGridWidth(window.innerWidth);
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // ── Socket events ─────────────────────────────────────────
  useEffect(() => {
    if (!socket) return;

    /**
     * panel-maximize
     * ✅ FIX: We receive newMaximizedPanel (the authoritative resolved value)
     * from the server and SET it directly — never toggling locally.
     *
     * Old code did: setMaximizedPanel(prev => prev === panelId ? null : panelId)
     * Problem: if student's local `prev` was out of sync, the toggle fired
     *          in the WRONG direction (minimize when should maximize, etc.)
     *
     * New code: server decides the state, student just applies it.
     */
    const onMaximize = ({ panelId, newMaximizedPanel }) => {
      console.log(`[Student] panel-maximize received | panel=${panelId} | newState=${newMaximizedPanel}`);
      // newMaximizedPanel is the exact value the teacher's screen shows.
      // Apply it directly — no local logic, no guessing.
      setMaximizedPanel(newMaximizedPanel !== undefined ? newMaximizedPanel : null);
    };

    // Student receives layout changes from teacher dragging/resizing
    const onLayout = ({ layout: remoteLayout }) => {
      if (!isTeacher && !isMobile) setLayout(remoteLayout);
    };

    // Late-joining students get the current state immediately on join
    const onSync = ({ maximizedPanel: mp, layout: remoteLayout }) => {
      if (!isTeacher) {
        console.log(`[Student] panel-sync received | maximized=${mp}`);
        if (mp !== undefined) setMaximizedPanel(mp);
        if (remoteLayout && !isMobile) setLayout(remoteLayout);
      }
    };

    /**
     * ✅ FIX: On socket reconnect, re-emit join-room so the server
     * restores the user's role in rooms[roomId].members[socketId].
     *
     * IMPORTANT: In Socket.io v4, socket.on('reconnect') NEVER fires.
     * Must use socket.on('connect') which fires on BOTH initial connect
     * AND every reconnection. Without this re-join, the server loses the
     * role entry → getRole() returns null → panel-maximize is dropped.
     */
    const onReconnect = () => {
      const userName = user?.displayName || userProfile?.name || 'User';
      console.log(`[Socket] (Re)connected — joining room ${sessionRoomId} as ${role}`);
      socket.emit('join-room', { roomId: sessionRoomId, userName, role });
    };

    socket.on('panel-maximize', onMaximize);
    socket.on('panel-layout',   onLayout);
    socket.on('panel-sync',     onSync);
    // 'connect' fires on initial connect AND every reconnect in Socket.io v4
    socket.on('connect',        onReconnect);

    return () => {
      socket.off('panel-maximize', onMaximize);
      socket.off('panel-layout',   onLayout);
      socket.off('panel-sync',     onSync);
      socket.off('connect',        onReconnect);
    };
  }, [socket, isTeacher, isMobile, setMaximizedPanel, sessionRoomId, role, user, userProfile]);

  /**
   * handleToggleMaximize — Teacher clicks maximize/restore on a panel.
   * Updates local state immediately, then broadcasts via socket.
   */
  const handleToggleMaximize = useCallback((id) => {
    toggleMaximize(id);
    if (isTeacher && socket?.connected) {
      console.log(`[Teacher] Emitting panel-maximize | panel=${id}`);
      socket.emit('panel-maximize', { roomId: sessionRoomId, panelId: id });
    }
  }, [toggleMaximize, isTeacher, socket, sessionRoomId]);

  /**
   * handleLayoutChange — Teacher drags/resizes panels.
   * Students' layout is controlled ONLY by socket — they never call setLayout.
   */
  const handleLayoutChange = useCallback((newLayout) => {
    if (!isMobile && isTeacher) {
      setLayout(newLayout);
      if (socket?.connected) {
        socket.emit('panel-layout', { roomId: sessionRoomId, layout: newLayout });
      }
    }
  }, [isMobile, isTeacher, socket, sessionRoomId]);

  const getPanelContent = (id) => {
    switch (id) {
      case 'zoom':       return <ZoomPanel isTeacher={isTeacher} />;
      case 'whiteboard': return <WhiteboardPanel isTeacher={isTeacher} />;
      case 'video':      return <VideoPanel />;
      case 'library':    return <LibraryPanel />;
      default:           return null;
    }
  };

  // ── Maximized single-panel view ───────────────────────────
  if (maximizedPanel) {
    const meta = PANEL_META[maximizedPanel];
    return (
      <main className="dash dash--maximized">
        <QuadrantPanel
          id={maximizedPanel}
          title={meta.title}
          headerColor={meta.color}
          icon={meta.icon}
          onToggleMaximize={handleToggleMaximize}
        >
          {getPanelContent(maximizedPanel)}
        </QuadrantPanel>
      </main>
    );
  }

  // ── Normal 4-panel grid view ──────────────────────────────
  const activeLayout = isMobile ? MOBILE_LAYOUT : layout;

  return (
    <main className="dash">
      {isTeacher && !isMobile && (
        <div className="dash-hint">💡 Drag panels by their header · Resize from corners</div>
      )}

      <div className={!isTeacher ? 'student-grid' : ''}>
        <GridLayout
          className="layout"
          layout={activeLayout}
          cols={12}
          rowHeight={isMobile ? 36 : 30}
          width={gridWidth}
          onLayoutChange={handleLayoutChange}
          isDraggable={isTeacher && !isMobile}
          isResizable={isTeacher && !isMobile}
          draggableHandle=".q-panel__header"
          margin={[8, 8]}
          containerPadding={[8, 4]}
          useCSSTransforms
        >
          {['zoom', 'whiteboard', 'video', 'library'].map((id) => {
            const meta = PANEL_META[id];
            return (
              <div key={id}>
                <QuadrantPanel
                  id={id}
                  title={meta.title}
                  headerColor={meta.color}
                  icon={meta.icon}
                  onToggleMaximize={handleToggleMaximize}
                >
                  {getPanelContent(id)}
                </QuadrantPanel>
              </div>
            );
          })}
        </GridLayout>
      </div>
    </main>
  );
}