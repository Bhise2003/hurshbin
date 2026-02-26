/**
 * Header.jsx — Top Navigation Bar
 *
 * Shows: logo, welcome, Start Recording button (teachers), Win+G hint, avatar.
 * Start Recording = built-in browser screen capture (MediaRecorder API).
 * Win+G tip = alternative OS-level recording for the whole screen.
 */
import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import './Header.css';

function ProfileModal({ onClose }) {
  const { user, userProfile, sessionHistory, logout, firebaseStatus } = useApp();
  const role = userProfile?.role || localStorage.getItem('hurshbin-role') || 'student';

  const handleLogout = async () => {
    if (window.confirm('Sign out of Hurshbin?')) { await logout(); onClose(); }
  };

  const dbColor =
    firebaseStatus === 'connected'      ? '#22c55e' :
    firebaseStatus === 'not-configured' ? '#f59e0b' : '#ef4444';
  const dbLabel =
    firebaseStatus === 'connected'      ? 'Firestore connected' :
    firebaseStatus === 'not-configured' ? 'Using local storage'  : 'Connection error';

  return (
    <div className="pm-overlay" onClick={onClose}>
      <div className="pm-modal" onClick={e => e.stopPropagation()}>
        <div className="pm-header">
          {user?.photoURL
            ? <img src={user.photoURL} alt="avatar" className="pm-avatar-img" />
            : <div className="pm-avatar-letter">{(user?.displayName || 'U')[0].toUpperCase()}</div>
          }
          <div className="pm-info">
            <div className="pm-name">{user?.displayName || 'User'}</div>
            <div className="pm-email">{user?.email}</div>
            <div className={`pm-role-badge pm-role-badge--${role}`}>
              {role === 'teacher' ? '👨‍🏫 Teacher' : '👨‍🎓 Student'}
            </div>
          </div>
          <button className="pm-close" onClick={onClose}>✕</button>
        </div>

        <div className="pm-status">
          <span className="pm-status-dot" style={{ background: dbColor }} />
          <span className="pm-status-text">{dbLabel}</span>
        </div>

        {role === 'teacher' && (
          <div className="pm-record-tip">
            <span className="pm-record-tip-icon">🎮</span>
            <div className="pm-record-tip-text">
              <strong>OS-level Recording (alternative)</strong>
              <span>Press <kbd>Win + G</kbd> to open Windows Game Bar — records full screen including system audio.</span>
            </div>
          </div>
        )}

        <div className="pm-section">
          <div className="pm-section-title">SESSION HISTORY ({sessionHistory.length})</div>
          {sessionHistory.length === 0
            ? <p className="pm-empty">No sessions yet. End a session to save your score.</p>
            : (
              <div className="pm-sessions">
                {sessionHistory.slice(0, 5).map((s, i) => (
                  <div className="pm-session-row" key={i}>
                    <div>
                      <div className="pm-session-lesson">{s.lesson}</div>
                      <div className="pm-session-date">
                        {s.timestamp ? new Date(s.timestamp).toLocaleDateString('en-IN', {
                          month: 'short', day: 'numeric',
                          hour: '2-digit', minute: '2-digit',
                        }) : ''}
                      </div>
                    </div>
                    <div className="pm-session-score"
                      style={{ color: s.rating >= 60 ? '#16a34a' : '#dc2626' }}>
                      {s.rating}%
                    </div>
                  </div>
                ))}
              </div>
            )
          }
        </div>

        <button className="pm-logout-btn" onClick={handleLogout}>🚪 Sign Out</button>
      </div>
    </div>
  );
}

export default function Header() {
  const { user, userProfile, isRecording, toggleRecording, recordingUploading } = useApp();
  const [showProfile, setShowProfile] = useState(false);
  const [menuOpen, setMenuOpen]       = useState(false);
  const [showWinG, setShowWinG]       = useState(false);

  const role      = userProfile?.role || localStorage.getItem('hurshbin-role') || 'student';
  const isTeacher = role === 'teacher';
  const firstName = (user?.displayName || 'User').split(' ')[0];

  useEffect(() => {
    const h = e => { if (e.key === 'Escape') { setShowProfile(false); setMenuOpen(false); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  return (
    <>
      <header className="hdr">
        <div className="hdr-left">
          <div className="hdr-logo">
            <svg width="20" height="20" viewBox="0 0 22 22" fill="none">
              <rect x="1"  y="1"  width="8" height="8" rx="1.5" fill="white" opacity="0.9"/>
              <rect x="13" y="1"  width="8" height="8" rx="1.5" fill="white" opacity="0.65"/>
              <rect x="1"  y="13" width="8" height="8" rx="1.5" fill="white" opacity="0.65"/>
              <rect x="13" y="13" width="8" height="8" rx="1.5" fill="white" opacity="0.35"/>
            </svg>
          </div>
          <div className="hdr-welcome">
            <div className="hdr-welcome-role">
              {isTeacher ? '👨‍🏫 Welcome Teacher' : '👨‍🎓 Welcome Student'}
            </div>
            <div className="hdr-welcome-name">{firstName}</div>
          </div>
        </div>

        <div className="hdr-right hdr-right--desktop">
          {isTeacher && (
            <div className="hdr-rec-group">
              {recordingUploading
                ? <div className="hdr-uploading">☁️ Uploading…</div>
                : (
                  <button
                    className={`hdr-rec-btn ${isRecording ? 'hdr-rec-btn--active' : ''}`}
                    onClick={toggleRecording}
                    title={isRecording ? 'Stop recording' : 'Start recording this dashboard'}
                  >
                    {isRecording && <span className="hdr-rec-dot" />}
                    {isRecording ? 'Stop Recording' : 'Start Recording'}
                  </button>
                )
              }
              <div
                className="hdr-wing-badge"
                onMouseEnter={() => setShowWinG(true)}
                onMouseLeave={() => setShowWinG(false)}
              >
                🎮 Win+G
                {showWinG && (
                  <div className="hdr-wing-tooltip">
                    <strong>Windows Game Bar (alternative)</strong>
                    <span>Press <kbd>Win + G</kbd> to record your entire screen with system audio — no permission prompt needed.</span>
                  </div>
                )}
              </div>
            </div>
          )}

          <button className="hdr-avatar" onClick={() => setShowProfile(true)}>
            {user?.photoURL
              ? <img src={user.photoURL} alt="avatar" className="hdr-avatar-img" />
              : <span className="hdr-avatar-letter">{firstName[0].toUpperCase()}</span>
            }
          </button>
        </div>

        <div className="hdr-right hdr-right--mobile">
          {isTeacher && (
            <button
              className={`hdr-rec-btn hdr-rec-btn--sm ${isRecording ? 'hdr-rec-btn--active' : ''}`}
              onClick={toggleRecording}
            >
              {isRecording ? '⏹' : '⏺'}
            </button>
          )}
          <button className="hdr-avatar hdr-avatar--sm" onClick={() => setShowProfile(true)}>
            {user?.photoURL
              ? <img src={user.photoURL} alt="avatar" className="hdr-avatar-img" />
              : <span className="hdr-avatar-letter">{firstName[0].toUpperCase()}</span>
            }
          </button>
          <button className="hdr-menu-btn" onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? '✕' : '☰'}
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="hdr-mobile-menu">
          {isTeacher && (
            <button
              className={`hdr-mobile-item ${isRecording ? 'hdr-mobile-rec--active' : ''}`}
              onClick={() => { toggleRecording(); setMenuOpen(false); }}
            >
              {isRecording ? '⏹ Stop Recording' : '⏺ Start Recording'}
            </button>
          )}
          {isTeacher && (
            <div className="hdr-mobile-item" style={{ color: '#94a3b8', fontSize: 12 }}>
              🎮 <kbd style={{ background: 'rgba(255,255,255,0.1)', padding: '1px 5px', borderRadius: 3 }}>Win + G</kbd> = record full screen
            </div>
          )}
          <button className="hdr-mobile-item" onClick={() => { setShowProfile(true); setMenuOpen(false); }}>
            👤 My Profile
          </button>
        </div>
      )}

      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
    </>
  );
}
