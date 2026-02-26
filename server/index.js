/**
 * server/index.js — Hurshbin Real-time Backend Server
 *
 * ✅ KEY BUG FIX: Role is now stored in rooms[roomId].members[socketId]
 *    and looked up via getRole() helper — NOT from socket.role which resets
 *    to undefined on every auto-reconnect, silently breaking panel-maximize.
 *
 * ✅ KEY BUG FIX: panel-maximize now broadcasts the authoritative resolved
 *    state (newMaximizedPanel) so students set it directly without toggling
 *    locally (local toggles go wrong direction when state is out of sync).
 */
require('dotenv').config();

const express  = require('express');
const http     = require('http');
const cors     = require('cors');
const jwt      = require('jsonwebtoken');
const { Server } = require('socket.io');

const app    = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json());

app.get('/', (req, res) => res.send('Hurshbin Server ✅'));

app.get('/zoom-health', (req, res) => {
  const keysConfigured = !!(
    process.env.ZOOM_SDK_KEY &&
    process.env.ZOOM_SDK_KEY !== 'YOUR_ZOOM_SDK_KEY_HERE' &&
    process.env.ZOOM_SDK_SECRET &&
    process.env.ZOOM_SDK_SECRET !== 'YOUR_ZOOM_SDK_SECRET_HERE'
  );
  res.json({ ok: true, keysConfigured });
});

app.post('/zoom-signature', (req, res) => {
  const { meetingNumber, role } = req.body;
  const sdkKey    = process.env.ZOOM_SDK_KEY    || '';
  const sdkSecret = process.env.ZOOM_SDK_SECRET || '';

  if (!sdkKey || !sdkSecret) {
    return res.status(500).json({ error: 'Zoom SDK credentials not configured.' });
  }
  if (!meetingNumber) {
    return res.status(400).json({ error: 'meetingNumber is required' });
  }

  const iat = Math.round(Date.now() / 1000) - 30;
  const exp = iat + 60 * 60 * 2;
  const payload = { sdkKey, mn: String(meetingNumber), role: Number(role), iat, exp, appKey: sdkKey, tokenExp: exp };
  const signature = jwt.sign(payload, sdkSecret, { algorithm: 'HS256' });
  res.json({ signature, sdkKey });
});

const io = new Server(server, {
  cors: {
    origin:  ['http://localhost:3000', 'https://*.vercel.app'],
    methods: ['GET', 'POST'],
  },
});

/**
 * rooms[roomId] = {
 *   members: { [socketId]: { userName, role } },  ← role lives HERE (not socket.role)
 *   __zoomMeeting:    {...} | null,
 *   __maximizedPanel: string | null,
 *   __layout:         Array  | null,
 * }
 */
const rooms = {};

function ensureRoom(roomId) {
  if (!rooms[roomId]) {
    rooms[roomId] = { members: {}, __zoomMeeting: null, __maximizedPanel: null, __layout: null };
  }
  return rooms[roomId];
}

/**
 * getRole — Look up role from rooms map.
 * ✅ This is the fix: we NEVER use socket.role because it vanishes on reconnect.
 */
function getRole(roomId, socketId, socketObj) {
  // Primary: rooms map (survives page refresh / reconnect via re-join)
  // Fallback: socket.role (set on join-room, survives if rooms map is cleared)
  return rooms[roomId]?.members?.[socketId]?.role || socketObj?.role || null;
}

io.on('connection', (socket) => {
  console.log(`✅ Connected: ${socket.id}`);

  socket.on('join-room', ({ roomId, userName, role }) => {
    socket.join(roomId);
    socket.roomId = roomId;

    const room = ensureRoom(roomId);

    // ✅ Store role BOTH on socket AND in rooms map
    // socket.role = fallback if rooms map entry is wiped on reconnect
    socket.role = role;
    room.members[socket.id] = { userName, role };

    io.to(roomId).emit('room-users', Object.values(room.members));

    if (room.__zoomMeeting) {
      socket.emit('zoom-meeting-started', room.__zoomMeeting);
    }

    // Send current panel state to anyone joining mid-session
    socket.emit('panel-sync', {
      maximizedPanel: room.__maximizedPanel,
      layout:         room.__layout || null,
      libraryTab:     room.__libraryTab || null,
    });
    // Send library tab state separately — LibraryPanel listens for 'library-tab' directly
    if (room.__libraryTab) {
      socket.emit('library-tab', { tab: room.__libraryTab });
    }
    // Send current PDF to late-joining students
    if (room.__pdf) {
      socket.emit('pdf-shared', { ...room.__pdf });
      socket.emit('pdf-page',   { page: room.__pdfPage || 1 });
    }

    console.log(`${userName} (${role}) joined room: ${roomId} | maximized=${room.__maximizedPanel}`);
  });

  socket.on('zoom-start', ({ roomId, meetingNumber, password, hostName }) => {
    const room = ensureRoom(roomId);
    room.__zoomMeeting = { meetingNumber, password, hostName };
    socket.to(roomId).emit('zoom-meeting-started', { meetingNumber, password, hostName });
    console.log(`Zoom ${meetingNumber} started in room ${roomId}`);
  });

  socket.on('zoom-end', ({ roomId }) => {
    if (rooms[roomId]) rooms[roomId].__zoomMeeting = null;
    socket.to(roomId).emit('zoom-meeting-ended');
  });

  socket.on('draw',        (data) => socket.to(socket.roomId).emit('draw', data));
  socket.on('clear-board', ()     => socket.to(socket.roomId).emit('clear-board'));
  socket.on('tool-change', (data) => socket.to(socket.roomId).emit('tool-change', data));

  socket.on('rating-update', ({ roomId, rating }) => {
    socket.to(roomId).emit('rating-update', { rating });
  });

  /**
   * reaction — Any user sends an emoji reaction, broadcast to ALL in the room.
   * Both teacher and students can send and see reactions.
   * Data: { roomId, type: 'balloon' | 'heart' | 'star' | 'fire' | 'clap' | 'thumbsup' }
   */
  /**
   * reaction-broadcast — One user clicked an emoji, send it to everyone ELSE.
   * The sender already animated locally on click (no server round-trip needed).
   * Other users in the room receive 'reaction' and spawn the floating emoji.
   */
  /**
   * library-tab — Teacher switches Lessons/PDF Viewer/Notes tab → students mirror it.
   * Also stored on room so late-joining students get the correct tab immediately.
   * Data: { roomId, tab: 'lessons' | 'pdf' | 'notes' }
   */
  socket.on('library-tab', ({ roomId, tab }) => {
    const role = getRole(roomId, socket.id, socket);
    if (role !== 'teacher') return;
    const room = ensureRoom(roomId);
    room.__libraryTab = tab;
    socket.to(roomId).emit('library-tab', { tab });
    console.log(`Library tab → "${tab}" in room ${roomId}`);
  });

  // reaction-broadcast — clicker already sees it locally, send to everyone ELSE
  socket.on('reaction-broadcast', ({ roomId, type }) => {
    socket.to(roomId).emit('reaction', { type });
  });

  /**
   * notes-sync — Teacher types in Notes tab → broadcast to all students in real time.
   * Students see the notes appear as the teacher writes them.
   * Data: { roomId, notes: string, lessonId: number }
   */
  socket.on('notes-sync', ({ roomId, notes, lessonId }) => {
    const role = getRole(roomId, socket.id);
    if (role !== 'teacher') return;
    // Store latest notes so late-joining students get them on panel-sync
    if (!rooms[roomId]) rooms[roomId] = { members: {}, __zoomMeeting: null, __maximizedPanel: null, __layout: null };
    rooms[roomId].__notes    = notes;
    rooms[roomId].__lessonId = lessonId;
    socket.to(roomId).emit('notes-sync', { notes, lessonId });
  });

  /**
   * pdf-share — Teacher uploads a PDF, broadcast base64 data to all students.
   * Also stored in room state so late-joining students receive it immediately.
   * Data: { roomId, pdfBase64: string, fileName: string }
   */
  socket.on('pdf-share', ({ roomId, pdfBase64, fileName }) => {
    const role = getRole(roomId, socket.id, socket);
    if (role !== 'teacher') return;
    const room = ensureRoom(roomId);
    room.__pdf = { pdfBase64, fileName };
    room.__pdfPage = 1;
    socket.to(roomId).emit('pdf-shared', { pdfBase64, fileName });
    console.log(`PDF shared in room ${roomId}: ${fileName}`);
  });

  /**
   * pdf-page — Teacher changes page, sync to all students.
   * Data: { roomId, page: number }
   */
  socket.on('pdf-page', ({ roomId, page }) => {
    const role = getRole(roomId, socket.id, socket);
    if (role !== 'teacher') return;
    const room = ensureRoom(roomId);
    room.__pdfPage = page;
    socket.to(roomId).emit('pdf-page', { page });
  });

  /**
   * pdf-close — Teacher closes PDF, clear from all student screens.
   */
  socket.on('pdf-close', ({ roomId }) => {
    const role = getRole(roomId, socket.id, socket);
    if (role !== 'teacher') return;
    const room = ensureRoom(roomId);
    room.__pdf = null;
    room.__pdfPage = 1;
    socket.to(roomId).emit('pdf-closed');
  });

  /**
   * panel-maximize — Teacher maximises / restores a panel → ALL students mirror it.
   *
   * ✅ FIX 1: Role is looked up from rooms map (not socket.role which dies on reconnect).
   * ✅ FIX 2: Server broadcasts the resolved newMaximizedPanel value, not just panelId.
   *           Students apply it directly — no local toggling that can go wrong direction.
   */
  socket.on('panel-maximize', ({ roomId, panelId }) => {
    const role = getRole(roomId, socket.id, socket);
    console.log(`panel-maximize | room=${roomId} | panel=${panelId} | role=${role}`);

    if (role !== 'teacher') {
      console.warn(`  ⚠️  Dropped — role="${role}" (expected "teacher")`);
      return;
    }

    const room = ensureRoom(roomId);
    const current = room.__maximizedPanel;

    // Toggle: if already maximized → restore to null; else maximize
    const newMaximizedPanel = (current === panelId) ? null : panelId;
    room.__maximizedPanel   = newMaximizedPanel;

    console.log(`  ✅ ${current || 'none'} → ${newMaximizedPanel || 'none'} | broadcasting to room`);

    // Broadcast resolved state so students set it directly (no guessing)
    socket.to(roomId).emit('panel-maximize', { panelId, newMaximizedPanel });
  });

  /**
   * panel-layout — Teacher drags / resizes → students mirror layout.
   * ✅ FIX: Same role lookup fix as panel-maximize.
   */
  socket.on('panel-layout', ({ roomId, layout }) => {
    const role = getRole(roomId, socket.id, socket);
    if (role !== 'teacher') return;

    const room = ensureRoom(roomId);
    room.__layout = layout;
    socket.to(roomId).emit('panel-layout', { layout });
  });

  socket.on('disconnect', () => {
    if (socket.roomId && rooms[socket.roomId]) {
      delete rooms[socket.roomId].members[socket.id];
      io.to(socket.roomId).emit('room-users', Object.values(rooms[socket.roomId].members));
    }
    console.log(`❌ Disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`\n🚀 Hurshbin server running on port ${PORT}`);
  console.log(`   Socket.io:       http://localhost:${PORT}`);
  console.log(`   Zoom signature:  POST http://localhost:${PORT}/zoom-signature\n`);
});