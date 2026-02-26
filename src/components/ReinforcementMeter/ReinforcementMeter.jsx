/**
 * ReinforcementMeter.jsx — Bottom Rating Bar
 *
 * A sticky footer that shows the session's reinforcement rating (0–100).
 * Teachers can drag the thumb or click the track to adjust the rating.
 * Students see the rating in real time via Socket.io (read-only).
 *
 * Features:
 *  - Click-to-set on track (teacher only)
 *  - Drag thumb with mouse (teacher only)
 *  - +/- nudge buttons for precise adjustments
 *  - Rating colour changes: red (<30), amber (<60), green (≥60)
 *  - Firebase status dot: green=connected, yellow=local, red=error
 *  - "End Session" saves to Firestore/localStorage and shows toast
 */
import React, { useRef, useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { getSocket } from '../../services/socket';
import './ReinforcementMeter.css';
import ReactionBar from '../ReactionBar/ReactionBar';

export default function ReinforcementMeter() {
  const { rating, setRating, setRatingLocal, currentLesson, endSession, firebaseStatus, userProfile } = useApp();
  const role      = userProfile?.role || localStorage.getItem('hurshbin-role') || 'student';
  const isTeacher = role === 'teacher';

  const trackRef            = useRef(null); // Reference to the track div for click position math
  const [saving, setSaving] = useState(false);  // True while endSession() is awaiting
  const [toast, setToast]   = useState(null);   // { msg, type } for the save confirmation toast

  /**
   * Socket listener — students receive rating changes broadcast by the teacher.
   * When 'rating-update' arrives, updates the local rating so it stays in sync.
   * Cleaned up on unmount to prevent memory leaks.
   */
  useEffect(() => {
    const socket = getSocket();
    socket.on('rating-update', ({ rating: newRating }) => {
      // ✅ FIX: Use setRatingLocal (no socket emit) to break the feedback loop.
      // Using setRating here would re-emit the value → other side receives →
      // re-emits back → infinite ping-pong causing the auto up/down bug.
      setRatingLocal(newRating);
    });
    return () => socket.off('rating-update');
  }, [setRating]);

  /**
   * handleTrackClick — Sets the rating by clicking anywhere on the track.
   *
   * Calculates the click position as a percentage of track width,
   * then clamps it between 0 and 100.
   * Only available to teachers — students cannot interact with the track.
   *
   * @param {MouseEvent} e - Click event on the track div
   */
  const handleTrackClick = (e) => {
    if (!isTeacher) return;
    const rect = trackRef.current.getBoundingClientRect();
    const pct  = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    setRating(Math.max(0, Math.min(100, pct)));
  };

  /**
   * handleMouseDown — Begins dragging the rating thumb.
   *
   * Attaches temporary mousemove/mouseup listeners to the window
   * so dragging continues even if the cursor leaves the track area.
   * Both listeners are removed when the mouse button is released.
   *
   * Only available to teachers.
   *
   * @param {MouseEvent} e - MouseDown on the thumb element
   */
  const handleMouseDown = (e) => {
    if (!isTeacher) return;
    e.stopPropagation();

    /** Update rating as the mouse moves across the track */
    const onMove = (e) => {
      if (!trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      const pct  = Math.round(((e.clientX - rect.left) / rect.width) * 100);
      setRating(Math.max(0, Math.min(100, pct)));
    };

    /** Clean up both listeners when drag ends */
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  /**
   * handleEndSession — Saves the current session and shows a result toast.
   *
   * Calls endSession() from AppContext which writes to Firestore/localStorage.
   * Shows a success toast with the storage source, or an error toast on failure.
   */
  const handleEndSession = async () => {
    setSaving(true);
    const result = await endSession();
    setSaving(false);
    if (result.success) {
      const src = result.source === 'firestore' ? 'Firebase Firestore ✅' : 'Local Storage';
      showToast(`Session saved → ${src} | Rating: ${rating}%`, 'success');
    } else {
      showToast('Save failed. Check browser console.', 'error');
    }
  };

  /**
   * showToast — Displays a temporary notification message at the top of the footer.
   * Automatically hides after 4 seconds.
   *
   * @param {string} msg  - The message text to display
   * @param {string} type - 'success' or 'error' (controls colour)
   */
  const showToast = (msg, type) => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  // ── Derived display values ────────────────────────────────

  /** Fill colour gradient changes based on rating severity */
  const fillColor =
    rating < 30 ? 'linear-gradient(90deg,#ef4444,#f97316)' :
    rating < 60 ? 'linear-gradient(90deg,#f97316,#eab308)' :
                  'linear-gradient(90deg,#f97316,#f59e0b)';

  /** Rating number colour: orange if passing, red if failing */
  const ratingColor = rating >= 60 ? '#f97316' : '#ef4444';

  /** Firebase status dot colour: green/yellow/red */
  const dbColor =
    firebaseStatus === 'connected'      ? '#22c55e' :
    firebaseStatus === 'not-configured' ? '#f59e0b' : '#ef4444';

  /** Tooltip text for the Firebase status dot */
  const dbTitle =
    firebaseStatus === 'connected'      ? 'Firestore connected' :
    firebaseStatus === 'not-configured' ? 'Not configured — using localStorage' :
                                          'Connection error';

  return (
    <>
      {/* Toast notification — floats above the footer */}
      {toast && (
        <div className={`meter-toast meter-toast--${toast.type}`}>{toast.msg}</div>
      )}

      <footer className="meter-footer">
        <div className="meter-inner">

          {/* Label + Firebase connection dot */}
          <div className="meter-label-group">
            <span className="meter-label">Reinforcement Meter</span>
            <span className="meter-db-dot" style={{ background: dbColor }} title={dbTitle} />
          </div>

          {/* Track + thumb + tick marks */}
          <div className="meter-track-group">
            <div
              className="meter-track"
              ref={trackRef}
              onClick={handleTrackClick}
              style={{ cursor: isTeacher ? 'pointer' : 'default' }}
            >
              {/* Coloured fill bar — width reflects current rating % */}
              <div className="meter-fill" style={{ width: `${rating}%`, background: fillColor }} />
              {/* Draggable thumb — only teachers can drag */}
              <div
                className="meter-thumb"
                style={{ left: `${rating}%`, cursor: isTeacher ? 'grab' : 'default' }}
                onMouseDown={handleMouseDown}
              />
            </div>
            {/* Tick marks at 0, 25, 50, 75, 100 */}
            <div className="meter-ticks">
              {[0, 25, 50, 75, 100].map((t) => (
                <span key={t} className="meter-tick">{t}</span>
              ))}
            </div>
          </div>

          {/* Nudge buttons — ±5 steps for precise control */}
          <div className="meter-nudge">
            <button
              className="meter-nudge-btn"
              onClick={() => setRating((r) => Math.max(0, r - 5))}
              disabled={!isTeacher}
            >−</button>
            <button
              className="meter-nudge-btn"
              onClick={() => setRating((r) => Math.min(100, r + 5))}
              disabled={!isTeacher}
            >+</button>
          </div>

          {/* Numeric rating display */}
          <div className="meter-rating">
            <span className="meter-rating-label">Current Rating:</span>
            <span className="meter-rating-value" style={{ color: ratingColor }}>{rating}</span>
          </div>

          {/* Teacher sees "End Session" button; students see a read-only label */}
          {isTeacher ? (
            <button
              className="meter-end-btn"
              onClick={handleEndSession}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'End Session'}
            </button>
          ) : (
            <div className="meter-student-label">👁️ Live Rating</div>
          )}

        </div>

          {/* Emoji Reaction Bar — all users can send floating reactions */}
          <ReactionBar />

      </footer>
    </>
  );
}