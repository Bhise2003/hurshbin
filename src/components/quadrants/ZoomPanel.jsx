/**
 * ZoomPanel.jsx — Live Video Call Panel (Zoom Meeting SDK Embedded)
 *
 * - Imports SDK via webpack (@zoom/meetingsdk/embedded) — no UMD bundle, no global React tricks
 * - Proactively checks server health + API key config BEFORE user clicks anything
 * - Shows a clear step-by-step setup checklist on the idle screen
 * - Teacher starts meeting → all students auto-notified via socket
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import ZoomMtgEmbedded from '@zoom/meetingsdk/embedded';
import { useApp } from '../../context/AppContext';
import { getSocket } from '../../services/socket';
import './ZoomPanel.css';

const SERVER_URL   = process.env.REACT_APP_SOCKET_URL || 'http://localhost:3001';
const SESSION_ROOM = 'hurshbin-main-room';

/** Poll the server — checks it is up AND that Zoom keys are configured */
async function checkHealth() {
  try {
    const res = await fetch(`${SERVER_URL}/zoom-health`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { online: false, keysConfigured: false };
    const data = await res.json();
    return { online: true, keysConfigured: !!data.keysConfigured };
  } catch {
    return { online: false, keysConfigured: false };
  }
}

/** Get JWT signature from backend (required before joining any meeting) */
async function fetchSignature(meetingNumber, role) {
  let res;
  try {
    res = await fetch(`${SERVER_URL}/zoom-signature`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ meetingNumber: String(meetingNumber), role }),
    });
  } catch {
    throw new Error('Server offline. Open a terminal and run:\n  cd server && node index.js');
  }
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || 'Signature request failed');
  return data;
}

export default function ZoomPanel({ isTeacher = false }) {
  const { user }    = useApp();
  const socket      = getSocket();
  const displayName = user?.displayName || 'User';

  const [mode, setMode]             = useState('idle');
  const [meetingId, setMeetingId]   = useState('');
  const [password, setPassword]     = useState('');
  const [error, setError]           = useState('');
  const [elapsed, setElapsed]       = useState(0);
  const [studentMeeting, setStudentMeeting] = useState(null);

  // Setup checklist state
  const [serverOnline, setServerOnline]         = useState(null);   // null=checking, true, false
  const [keysConfigured, setKeysConfigured]     = useState(false);

  const containerRef = useRef(null);
  const clientRef    = useRef(null);
  const timerRef     = useRef(null);

  // Create Zoom client once on mount
  useEffect(() => {
    clientRef.current = ZoomMtgEmbedded.createClient();
  }, []);

  // Check server health on load, then every 8 seconds
  // This auto-updates the checklist when user starts the server
  useEffect(() => {
    const run = async () => {
      const { online, keysConfigured: keys } = await checkHealth();
      setServerOnline(online);
      setKeysConfigured(keys);
    };
    run();
    const id = setInterval(run, 8000);
    return () => clearInterval(id);
  }, []);

  // Live meeting elapsed timer
  useEffect(() => {
    if (mode === 'live') {
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed(s => s + 1), 1000);
    } else clearInterval(timerRef.current);
    return () => clearInterval(timerRef.current);
  }, [mode]);

  const fmt = s => {
    const h = Math.floor(s/3600), m = Math.floor((s%3600)/60), sec = s%60;
    return h
      ? `${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`
      : `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
  };

  // Students receive meeting start/end from teacher via socket
  useEffect(() => {
    if (!socket || isTeacher) return;
    const onStart = d  => { setStudentMeeting(d); setMode('student-notified'); };
    const onEnd   = () => { setStudentMeeting(null); leaveZoom(); };
    socket.on('zoom-meeting-started', onStart);
    socket.on('zoom-meeting-ended',   onEnd);
    return () => {
      socket.off('zoom-meeting-started', onStart);
      socket.off('zoom-meeting-ended',   onEnd);
    };
  }, [socket, isTeacher]);

  const joinZoom = useCallback(async ({ mtgNumber, pass, role }) => {
    setMode('joining'); setError('');
    try {
      const client = clientRef.current;
      if (!client) throw new Error('Zoom client not ready — refresh the page.');
      const el = containerRef.current;
      if (!el)  throw new Error('Panel container missing.');

      await client.init({
        debug: false,
        zoomAppRoot: el,
        language: 'en-US',
        customize: {
          video: {
            isResizable: true,
            viewSizes: { default: {
              width:  Math.max(el.clientWidth - 4, 320),
              height: Math.max(el.clientHeight - 40, 260),
            }},
          },
          meetingInfo: ['topic','host','mn','pwd','invite','participant'],
        },
      });

      const { signature, sdkKey } = await fetchSignature(mtgNumber, role);
      await client.join({
        meetingNumber: String(mtgNumber),
        userName: displayName,
        signature, sdkKey,
        password: pass || '',
      });

      setMode('live');

      if (role === 1 && socket) {
        socket.emit('zoom-start', {
          roomId: SESSION_ROOM,
          meetingNumber: mtgNumber,
          password: pass || '',
          hostName: displayName,
        });
      }
    } catch (err) {
      console.error('Zoom error:', err);
      setError(err.message);
      setMode('error');
    }
  }, [displayName, socket]);

  const leaveZoom = useCallback(() => {
    try { clientRef.current?.leaveMeeting(); } catch (_) {}
    if (isTeacher && socket) socket.emit('zoom-end', { roomId: SESSION_ROOM });
    setMode('idle'); setError('');
  }, [isTeacher, socket]);

  const submitHost = e => {
    e.preventDefault();
    if (!meetingId.trim()) { setError('Meeting ID required'); return; }
    joinZoom({ mtgNumber: meetingId.replace(/\s/g,''), pass: password, role: 1 });
  };
  const submitJoin = e => {
    e.preventDefault();
    if (!meetingId.trim()) { setError('Meeting ID required'); return; }
    joinZoom({ mtgNumber: meetingId.replace(/\s/g,''), pass: password, role: 0 });
  };

  const isReady = serverOnline === true && keysConfigured === true;

  return (
    <div className="zp-wrap">
      {/* Zoom SDK renders its full UI inside this div when a meeting is live */}
      <div
        ref={containerRef}
        id="zoom-embed-container"
        className={`zp-sdk-mount ${mode === 'live' ? 'zp-sdk-mount--visible' : ''}`}
      />

      {mode !== 'live' && (
        <div className="zp-ui">

          {/* ════════════ IDLE SCREEN ════════════ */}
          {mode === 'idle' && (
            <div className="zp-idle">
              <ZoomLogo />

              {/* Setup checklist — auto-refreshes every 8s */}
              <div className="zp-setup-card">
                <div className="zp-setup-title">⚙️ Setup Checklist</div>

                {/* Step 1 — Server */}
                <div className={`zp-step ${
                  serverOnline === null ? 'zp-step--wait' :
                  serverOnline ? 'zp-step--ok' : 'zp-step--fail'
                }`}>
                  <span className="zp-step-icon">
                    {serverOnline === null ? '⏳' : serverOnline ? '✅' : '❌'}
                  </span>
                  <div className="zp-step-body">
                    <span className="zp-step-label">Backend Server</span>
                    {serverOnline === null && <span className="zp-step-sub">Checking…</span>}
                    {serverOnline === true  && <span className="zp-step-ok">Running on port 3001</span>}
                    {serverOnline === false && (
                      <>
                        <span className="zp-step-fail">Server not running</span>
                        <div className="zp-cmd">cd server &amp;&amp; node index.js</div>
                      </>
                    )}
                  </div>
                </div>

                {/* Step 2 — Zoom API Keys */}
                <div className={`zp-step ${keysConfigured ? 'zp-step--ok' : 'zp-step--fail'}`}>
                  <span className="zp-step-icon">{keysConfigured ? '✅' : '❌'}</span>
                  <div className="zp-step-body">
                    <span className="zp-step-label">Zoom API Keys</span>
                    {keysConfigured
                      ? <span className="zp-step-ok">Keys configured ✓</span>
                      : (
                        <>
                          <span className="zp-step-fail">Not set in <code>server/.env</code></span>
                          <div className="zp-keys-box">
                            <div className="zp-key-row">
                              <span className="zp-key-k">ZOOM_SDK_KEY</span>
                              <span className="zp-key-eq">=</span>
                              <span className="zp-key-v">your_key_here</span>
                            </div>
                            <div className="zp-key-row">
                              <span className="zp-key-k">ZOOM_SDK_SECRET</span>
                              <span className="zp-key-eq">=</span>
                              <span className="zp-key-v">your_secret_here</span>
                            </div>
                          </div>
                          <a className="zp-key-link"
                            href="https://marketplace.zoom.us"
                            target="_blank" rel="noreferrer">
                            🔗 Get free keys → marketplace.zoom.us → Build App → Meeting SDK
                          </a>
                        </>
                      )
                    }
                  </div>
                </div>

                <div className="zp-setup-footer">
                  {isReady
                    ? '✅ All set — ready to start or join meetings'
                    : serverOnline === null
                    ? '⏳ Checking automatically…'
                    : '⚠️ Fix the steps above — this panel updates automatically'
                  }
                </div>
              </div>

              {/* Action buttons — only when fully ready */}
              {isReady && (
                <div className="zp-idle-btns">
                  {isTeacher && (
                    <button className="zp-btn zp-btn--host"
                      onClick={() => { setMode('host'); setError(''); }}>
                      🎙️ Host Meeting
                    </button>
                  )}
                  <button className="zp-btn zp-btn--join"
                    onClick={() => { setMode('join'); setError(''); }}>
                    📹 Join Meeting
                  </button>
                </div>
              )}
              {isReady && !isTeacher && (
                <p className="zp-idle-note">🎓 Teacher's meeting will appear here automatically</p>
              )}
            </div>
          )}

          {/* ════════════ STUDENT NOTIFICATION ════════════ */}
          {mode === 'student-notified' && studentMeeting && (
            <div className="zp-notify">
              <div className="zp-notify-pulse">📹</div>
              <h3 className="zp-notify-title">Teacher started a meeting!</h3>
              <p className="zp-notify-host">by <strong>{studentMeeting.hostName}</strong></p>
              <div className="zp-notify-id">
                <span className="zp-notify-id-lbl">Meeting ID</span>
                <span className="zp-notify-id-val">{studentMeeting.meetingNumber}</span>
              </div>
              <button className="zp-btn zp-btn--join zp-btn--lg"
                onClick={() => joinZoom({
                  mtgNumber: studentMeeting.meetingNumber,
                  pass: studentMeeting.password,
                  role: 0,
                })}>
                🚀 Join Now
              </button>
              <button className="zp-skip" onClick={() => setMode('idle')}>Skip</button>
            </div>
          )}

          {/* ════════════ HOST / JOIN FORM ════════════ */}
          {(mode === 'host' || mode === 'join') && (
            <div className="zp-form-wrap">
              <button className="zp-back" onClick={() => setMode('idle')}>← Back</button>
              <h3 className="zp-form-title">
                {mode === 'host' ? '🎙️ Host a Meeting' : '📹 Join a Meeting'}
              </h3>
              {mode === 'host' && (
                <p className="zp-form-hint">Runs inside this panel · Students notified automatically</p>
              )}
              <form className="zp-form" onSubmit={mode === 'host' ? submitHost : submitJoin}>
                <label className="zp-label">MEETING ID <span className="zp-req">*</span></label>
                <input className="zp-input" value={meetingId}
                  onChange={e => { setMeetingId(e.target.value); setError(''); }}
                  placeholder="e.g. 932 4282 3311" autoFocus />
                <label className="zp-label">PASSCODE</label>
                <input className="zp-input" type="password" value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Passcode (if required)" />
                {error && <p className="zp-err">⚠️ {error}</p>}
                <button type="submit"
                  className={`zp-btn zp-btn--${mode === 'host' ? 'host' : 'join'} zp-btn--lg`}>
                  {mode === 'host' ? 'Start Inside Panel →' : 'Join Inside Panel →'}
                </button>
              </form>
            </div>
          )}

          {/* ════════════ JOINING ════════════ */}
          {mode === 'joining' && (
            <div className="zp-loading">
              <div className="zp-spinner" />
              <p className="zp-loading-text">Connecting to Zoom…</p>
              <p className="zp-loading-sub">Authenticating · Joining meeting</p>
            </div>
          )}

          {/* ════════════ ERROR ════════════ */}
          {mode === 'error' && (
            <div className="zp-error-screen">
              <span className="zp-error-icon">⚠️</span>
              <h3 className="zp-error-title">Could Not Connect</h3>
              <p className="zp-error-msg">{error}</p>
              <button className="zp-btn zp-btn--join" onClick={() => setMode('idle')}>← Try Again</button>
            </div>
          )}

        </div>
      )}

      {/* ════════════ LIVE BAR ════════════ */}
      {mode === 'live' && (
        <div className="zp-live-bar">
          <span className="zp-live-dot" />
          <span className="zp-live-lbl">LIVE</span>
          <span className="zp-live-timer">{fmt(elapsed)}</span>
          {isTeacher && <span className="zp-live-notified">📡 Students notified</span>}
          <button className="zp-leave-btn" onClick={leaveZoom}>Leave</button>
        </div>
      )}
    </div>
  );
}

function ZoomLogo() {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
      <svg width="40" height="40" viewBox="0 0 128 128" fill="none">
        <rect width="128" height="128" rx="24" fill="#2D8CFF"/>
        <path d="M20 44a8 8 0 0 1 8-8h48a8 8 0 0 1 8 8v40a8 8 0 0 1-8 8H28a8 8 0 0 1-8-8V44z" fill="white"/>
        <path d="M84 56l24-16v48L84 72V56z" fill="white"/>
      </svg>
      <span style={{ fontSize:24, fontWeight:800, color:'#2D8CFF', fontFamily:'Inter,sans-serif' }}>zoom</span>
    </div>
  );
}
