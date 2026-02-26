/**
 * WhiteboardPanel.jsx — Real-time Shared Drawing Canvas
 *
 * A Konva-powered canvas where the teacher draws and students watch live.
 * All strokes are broadcast via Socket.io so every participant sees the
 * same board in real time.
 *
 * Tools: pen, eraser, line, rect, circle
 * Features:
 *  - Touch support (mobile/tablet)
 *  - Resize observer so canvas always fills the panel
 *  - "Save as PNG" export
 *  - Socket connection status dot
 *  - Students see a "View Only" banner and cannot draw
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Stage, Layer, Line, Rect } from 'react-konva';
import { useApp } from '../../context/AppContext';
import { getSocket } from '../../services/socket';
import './WhiteboardPanel.css';

/** Available stroke colours shown in the toolbar colour picker */
const COLORS = ['#000000','#ffffff','#ef4444','#f97316','#eab308','#22c55e','#3b82f6','#8b5cf6','#ec4899','#64748b'];

/** Available drawing tools */
const TOOLS = ['pen','eraser','line','rect','circle'];

/** Emoji icons for each tool button */
const TOOL_ICONS = { pen:'✏️', eraser:'⬜', line:'╱', rect:'▭', circle:'○' };

/**
 * WhiteboardPanel — Main whiteboard component.
 *
 * @param {{ isTeacher?: boolean }} props
 * @param {boolean} [props.isTeacher=false] - Controls draw permissions and toolbar state.
 *                                            Teachers can draw; students are view-only.
 */
export default function WhiteboardPanel({ isTeacher = false }) {
  const { sessionRoomId, user, userProfile } = useApp();
  const [tool, setTool]               = useState('pen');
  const [color, setColor]             = useState('#000000');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [lines, setLines]             = useState([]);    // All drawn strokes (local + remote)
  const [shapes, setShapes]           = useState([]);    // Reserved for future shape tools
  const [isDrawing, setIsDrawing]     = useState(false); // True while mouse is held down
  const [stageSize, setStageSize]     = useState({ width: 400, height: 300 });
  const [socketConnected, setSocketConnected] = useState(false);

  const stageRef     = useRef(null); // Konva Stage ref (used for PNG export)
  const containerRef = useRef(null); // Panel container ref (used for ResizeObserver)
  const currentLine  = useRef(null); // The line currently being drawn (live reference)
  const socketRef    = useRef(null); // Persistent socket reference for emit calls

  const role = userProfile?.role || localStorage.getItem('hurshbin-role') || 'student';

  /**
   * ResizeObserver — Keeps the Konva canvas sized to fill the panel.
   *
   * Watches the container div and updates stageSize whenever the panel
   * is resized (e.g. by teacher dragging or window resize).
   * Subtracts 48px for the toolbar height.
   */
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setStageSize({
        width:  Math.max(width, 100),
        height: Math.max(height - 48, 100),
      });
    });
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  /**
   * Socket.io listeners — connect to real-time draw and clear events.
   *
   * 'draw'       → received from server when another user draws a stroke.
   *                Merges the incoming line into local state (update or append).
   * 'clear-board'→ received from server when teacher clears the board.
   *                Wipes all lines and shapes locally.
   * 'connect'/'disconnect' → update the connection status dot.
   *
   * All listeners are cleaned up on unmount.
   */
  useEffect(() => {
    const socket = getSocket();
    socketRef.current = socket;
    setSocketConnected(socket.connected);

    socket.on('connect',    () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    /** Merge incoming remote stroke: update if ID exists, otherwise append */
    socket.on('draw', (data) => {
      setLines((prev) => {
        const idx = prev.findIndex((l) => l.id === data.id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = data;
          return updated;
        }
        return [...prev, data];
      });
    });

    /** Clear board on remote command */
    socket.on('clear-board', () => { setLines([]); setShapes([]); });

    return () => {
      socket.off('draw');
      socket.off('clear-board');
      socket.off('connect');
      socket.off('disconnect');
    };
  }, []);

  /**
   * getPos — Gets the current pointer position relative to the Konva stage.
   *
   * Handles both mouse and touch events by asking the Stage for its
   * internal pointer position (already scaled to canvas coordinates).
   *
   * @returns {{ x: number, y: number }}
   */
  const getPos = () => {
    const stage = stageRef.current;
    if (!stage) return { x: 0, y: 0 };
    return stage.getPointerPosition() || { x: 0, y: 0 };
  };

  /**
   * handleMouseDown — Starts a new stroke when the user presses down.
   *
   * Creates a new line object with a unique ID, current tool/colour/width,
   * and the starting point. Appends it to the lines array and stores it
   * in currentLine.current for rapid updates during mouse move.
   */
  const handleMouseDown = () => {
    setIsDrawing(true);
    const { x, y } = getPos();
    const newLine = {
      id:          `${Date.now()}-${Math.random()}`,
      tool,
      color:       tool === 'eraser' ? '#ffffff' : color,
      strokeWidth: tool === 'eraser' ? strokeWidth * 4 : strokeWidth,
      points:      [x, y],
    };
    currentLine.current = newLine;
    setLines((prev) => [...prev, newLine]);
  };

  /**
   * handleMouseMove — Extends the current stroke as the pointer moves.
   *
   * Appends the new x/y point to currentLine, updates local state,
   * and emits the updated line to other users via Socket.io.
   * Skips if not currently drawing.
   */
  const handleMouseMove = () => {
    if (!isDrawing || !currentLine.current) return;
    const { x, y } = getPos();
    const updated = {
      ...currentLine.current,
      points: [...currentLine.current.points, x, y],
    };
    currentLine.current = updated;
    setLines((prev) => prev.map((l) => l.id === updated.id ? updated : l));
    // Emit live stroke to all other users in the room
    if (socketRef.current?.connected) {
      socketRef.current.emit('draw', updated);
    }
  };

  /**
   * handleMouseUp — Finalises the stroke when the pointer is released.
   * Resets isDrawing and clears the currentLine ref.
   */
  const handleMouseUp = () => {
    setIsDrawing(false);
    currentLine.current = null;
  };

  /** Touch equivalents — prevent default scroll behaviour and delegate to mouse handlers */
  const handleTouchStart = (e) => { e.evt?.preventDefault(); handleMouseDown(e); };
  const handleTouchMove  = (e) => { e.evt?.preventDefault(); handleMouseMove(e); };
  const handleTouchEnd   = ()  => handleMouseUp();

  /**
   * handleClear — Clears all strokes from the board locally and for all other users.
   * Only callable by teachers (button is disabled for students).
   */
  const handleClear = () => {
    setLines([]);
    setShapes([]);
    if (socketRef.current?.connected) socketRef.current.emit('clear-board');
  };

  /**
   * handleSave — Exports the current canvas as a PNG file.
   *
   * Uses Konva's toDataURL() at 2× pixel density for crisp exports.
   * Triggers a browser download automatically.
   */
  const handleSave = () => {
    if (!stageRef.current) return;
    const uri = stageRef.current.toDataURL({ pixelRatio: 2 });
    const a   = document.createElement('a');
    a.href     = uri;
    a.download = `whiteboard-${Date.now()}.png`;
    a.click();
  };

  return (
    <div className="wb-panel" ref={containerRef}>
      {/* ── Toolbar ── */}
      <div className="wb-toolbar">
        {/* Tool buttons */}
        <div className="wb-tools">
          {TOOLS.map((t) => (
            <button
              key={t}
              className={`wb-tool-btn ${tool === t ? 'wb-tool-btn--active' : ''} ${!isTeacher ? 'wb-tool-btn--disabled' : ''}`}
              onClick={() => isTeacher && setTool(t)}
              title={t}
            >
              {TOOL_ICONS[t]}
            </button>
          ))}
        </div>

        {/* Colour palette */}
        <div className="wb-colors">
          {COLORS.map((c) => (
            <button
              key={c}
              className={`wb-color-btn ${color === c ? 'wb-color-btn--active' : ''}`}
              style={{ background: c, border: c === '#ffffff' ? '1.5px solid #e2e8f0' : undefined }}
              disabled={!isTeacher}
              onClick={() => setColor(c)}
              title={c}
            />
          ))}
        </div>

        {/* Stroke width picker */}
        <select
          className="wb-size-select"
          value={strokeWidth}
          onChange={(e) => setStrokeWidth(Number(e.target.value))}
          title="Brush size"
        >
          {[1,2,3,5,8,12,20].map((s) => <option key={s} value={s}>{s}px</option>)}
        </select>

        {/* Action buttons: clear and save */}
        <div className="wb-actions">
          <button className="wb-action-btn" onClick={handleClear} title="Clear board" disabled={!isTeacher}>🗑️</button>
          <button className="wb-action-btn" onClick={handleSave}  title="Save as PNG">💾</button>
        </div>

        {/* Real-time connection status dot */}
        <div
          className={`wb-socket-dot ${socketConnected ? 'wb-socket-dot--on' : 'wb-socket-dot--off'}`}
          title={socketConnected ? 'Real-time: connected' : 'Real-time: offline (local only)'}
        />
      </div>

      {/* Students see a read-only banner instead of being able to draw */}
      {!isTeacher && (
        <div className="wb-readonly-banner">
          👁️ View Only — Only the teacher can draw on this whiteboard
        </div>
      )}

      {/* ── Konva canvas ── */}
      <Stage
        ref={stageRef}
        width={stageSize.width}
        height={stageSize.height}
        style={{
          background: '#ffffff',
          cursor: isTeacher ? (tool === 'eraser' ? 'cell' : 'crosshair') : 'not-allowed',
          opacity: isTeacher ? 1 : 0.85,
        }}
        onMouseDown={isTeacher  ? handleMouseDown : undefined}
        onMouseMove={isTeacher  ? handleMouseMove : undefined}
        onMouseUp={isTeacher    ? handleMouseUp   : undefined}
        onMouseLeave={isTeacher ? handleMouseUp   : undefined}
        onTouchStart={isTeacher ? handleTouchStart : undefined}
        onTouchMove={isTeacher  ? handleTouchMove  : undefined}
        onTouchEnd={isTeacher   ? handleTouchEnd   : undefined}
      >
        <Layer>
          {/* Render all strokes — both local and received via socket */}
          {lines.map((line) => (
            <Line
              key={line.id}
              points={line.points}
              stroke={line.color}
              strokeWidth={line.strokeWidth}
              tension={0.5}
              lineCap="round"
              lineJoin="round"
              globalCompositeOperation={line.tool === 'eraser' ? 'destination-out' : 'source-over'}
            />
          ))}
        </Layer>
      </Stage>
    </div>
  );
}
