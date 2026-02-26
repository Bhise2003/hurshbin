/**
 * socket.js — Socket.io Client Service
 *
 * Provides a single shared Socket.io connection for the entire app.
 * Used for:
 *  - Real-time whiteboard drawing sync (teacher ↔ students)
 *  - Rating meter sync (teacher changes → all students see it)
 *  - Zoom meeting broadcast (teacher starts → students auto-notified)
 *  - Panel layout sync (teacher drags/maximises → students' screens update)
 *
 * The socket is created lazily on first call to getSocket() and reused
 * everywhere. Only one connection is maintained per browser tab.
 */
import { io } from 'socket.io-client';

/** Backend server URL — defaults to localhost:3001 in development */
const SOCKET_URL = process.env.REACT_APP_SOCKET_URL || 'http://localhost:3001';

/** Singleton socket instance — null until first call to getSocket() */
let socket = null;

/**
 * getSocket — Returns the shared Socket.io client instance.
 *
 * Creates the connection on first call, then reuses it.
 * Tries WebSocket first, falls back to HTTP polling if needed.
 * If the server is not running, logs a warning but does NOT crash —
 * the app degrades gracefully (whiteboard works locally, no sync).
 *
 * @returns {Socket} - The socket.io client instance
 */
export function getSocket() {
  if (!socket) {
    socket = io(SOCKET_URL, {
      transports:          ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay:    1000,
    });

    /** Log connection for debugging */
    socket.on('connect', () => {
      console.log('✅ Socket.io connected:', socket.id);
    });

    /** Warn if server is unreachable — app continues without real-time sync */
    socket.on('connect_error', (err) => {
      console.warn('⚠️ Socket.io not available (whiteboard will be local only):', err.message);
    });

    socket.on('disconnect', () => {
      console.log('❌ Socket.io disconnected');
    });
  }
  return socket;
}

/**
 * joinRoom — Emits a 'join-room' event to place this user in a session room.
 *
 * All real-time events (draw, rating, zoom, layout) are scoped to the room,
 * so multiple sessions don't interfere with each other.
 *
 * @param {Object} param
 * @param {string} param.roomId   - Unique room identifier (e.g. "session-1234567890")
 * @param {string} param.userName - Display name of the joining user
 * @param {string} param.role     - 'teacher' or 'student'
 */
export function joinRoom({ roomId, userName, role }) {
  const s = getSocket();
  s.emit('join-room', { roomId, userName, role });
}

/**
 * emitDraw — Broadcasts a whiteboard draw event to all other users in the room.
 *
 * Called every time the teacher draws a stroke, sends the line data
 * so students see it appear in real time on their whiteboards.
 *
 * @param {Object} data - Line data object { id, points, color, width, tool }
 */
export function emitDraw(data) {
  const s = getSocket();
  if (s.connected) s.emit('draw', data);
}

/**
 * emitClearBoard — Tells all other users in the room to clear their whiteboard.
 *
 * Called when teacher clicks the "Clear Board" button.
 * Students' whiteboards are wiped instantly.
 */
export function emitClearBoard() {
  const s = getSocket();
  if (s.connected) s.emit('clear-board');
}

/**
 * emitRatingUpdate — Broadcasts the current reinforcement rating to all users.
 *
 * Called whenever the teacher moves the rating slider.
 * All students see the updated rating in real time on their meters.
 *
 * @param {string} roomId - The session room ID to target
 * @param {number} rating - New rating value (0–100)
 */
export function emitRatingUpdate(roomId, rating) {
  const s = getSocket();
  if (s.connected) s.emit('rating-update', { roomId, rating });
}

/**
 * disconnectSocket — Cleanly disconnects and destroys the socket.
 *
 * Called on logout so the server removes the user from their room
 * and the connection is closed properly.
 */
export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
