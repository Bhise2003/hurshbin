/**
 * AppContext.jsx — Global Application State (React Context)
 *
 * This is the single source of truth for the entire app.
 * All major state — user auth, rating, recording, panels, sessions —
 * lives here and is shared to every component via the useApp() hook.
 *
 * Providers wrap the entire component tree (see App.jsx).
 * Any component can read or update global state by calling useApp().
 */
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  auth, firebaseReady,
  signInWithGoogle, signOutUser, getUserProfile,
  saveSessionToFirestore, fetchSessionsFromFirestore,
  uploadRecordingToStorage, onAuthStateChanged,
} from '../services/firebase';
import { joinRoom, emitRatingUpdate, disconnectSocket } from '../services/socket';

const AppContext = createContext();

/**
 * AppProvider — Wraps the entire app and provides all shared state.
 *
 * Responsibilities:
 *  - Listen to Firebase auth changes and load the user profile
 *  - Manage the reinforcement rating with real-time socket sync
 *  - Handle screen recording (start, stop, upload to Firebase Storage)
 *  - Track which panel is maximised (for synchronized layout)
 *  - Save and fetch session history from Firestore / localStorage
 *
 * @param {{ children: React.ReactNode }} props
 */
export function AppProvider({ children }) {
  // ── Auth state ────────────────────────────────────────────
  const [user, setUser]               = useState(null);       // Firebase user object
  const [userProfile, setUserProfile] = useState(null);       // { role, name, email, photoURL }
  const [authLoading, setAuthLoading] = useState(true);       // true while Firebase resolves auth on load
  const [authError, setAuthError]     = useState('');         // Last login error message

  // ── App state ─────────────────────────────────────────────
  const [rating, setRatingState]           = useState(60);     // Reinforcement meter value (0–100)
  const [isRecording, setIsRecording]      = useState(false);  // Whether screen recording is active
  const [recordingUploading, setRecordingUploading] = useState(false); // Uploading to Firebase Storage
  const [maximizedPanel, setMaximizedPanel] = useState(null); // ID of the currently maximised panel, or null
  const [currentLesson, setCurrentLesson]  = useState('Basic Shapes (Unit 1)'); // Active lesson title
  const [sessionHistory, setSessionHistory] = useState([]);   // Past sessions array
  const [firebaseStatus, setFirebaseStatus] = useState('checking'); // 'checking' | 'connected' | 'not-configured'
  // Fixed shared room — ALL users (teacher + students) must join the same room ID
  // for socket events (panel sync, rating, whiteboard) to reach everyone.
  const sessionRoomId = 'hurshbin-main-room';

  const mediaRecorderRef = useRef(null); // Holds the active MediaRecorder instance
  const chunksRef        = useRef([]);   // Accumulates video chunks during recording

  // ── Auth listener — runs once on mount ────────────────────
  /**
   * Subscribes to Firebase auth state changes.
   * When a user is detected (returning session or after login),
   * loads their profile and session history automatically.
   * Cleans up the subscription when the component unmounts.
   */
  useEffect(() => {
    if (!firebaseReady) {
      setAuthLoading(false);
      setFirebaseStatus('not-configured');
      return;
    }
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        const profile  = await getUserProfile(firebaseUser.uid);
        setUserProfile(profile);
        setFirebaseStatus('connected');
        const sessions = await fetchSessionsFromFirestore(firebaseUser.uid);
        setSessionHistory(sessions);
        // CRITICAL: rejoin socket room on every page load / refresh
        // Without this, panel sync / whiteboard / rating only work
        // in the same browser session that called loginWithGoogle()
        const role = profile?.role || localStorage.getItem('hurshbin-role') || 'student';
        joinRoom({ roomId: sessionRoomId, userName: firebaseUser.displayName, role });
      } else {
        setUser(null);
        setUserProfile(null);
        setFirebaseStatus(firebaseReady ? 'connected' : 'not-configured');
      }
      setAuthLoading(false);
    });
    return () => unsub(); // unsubscribe on unmount
  }, []);

  /**
   * loginWithGoogle — Signs the user in with Google and loads their profile.
   *
   * Saves the chosen role to localStorage BEFORE the popup so it is never
   * lost. After sign-in, refreshes profile and joins the Socket.io room.
   *
   * @param {string} role - 'teacher' or 'student'
   * @returns {{ success: boolean, error?: string }}
   */
  const loginWithGoogle = async (role) => {
    setAuthError('');
    try {
      const { user: u } = await signInWithGoogle(role);
      // Re-fetch AFTER role is saved to ensure freshest data
      const freshProfile = await getUserProfile(u.uid);
      setUserProfile(freshProfile);
      const sessions = await fetchSessionsFromFirestore(u.uid);
      setSessionHistory(sessions);
      // Join socket room so real-time events are scoped to this session
      joinRoom({ roomId: sessionRoomId, userName: u.displayName, role });
      return { success: true };
    } catch (err) {
      setAuthError(err.message);
      return { success: false, error: err.message };
    }
  };

  /**
   * logout — Signs the user out and clears all local state.
   *
   * Also disconnects the Socket.io connection so the server
   * removes this user from their session room.
   */
  const logout = async () => {
    disconnectSocket();
    await signOutUser();
    setUser(null);
    setUserProfile(null);
    setSessionHistory([]);
    localStorage.removeItem('hurshbin-role');
  };

  /**
   * toggleMaximize — Toggles a panel between maximised and normal size.
   *
   * If the given panel is already maximised, it restores to normal.
   * Otherwise, it maximises the given panel (hiding the others).
   *
   * @param {string} id - Panel ID: 'zoom' | 'whiteboard' | 'video' | 'library'
   */
  const toggleMaximize = (id) => setMaximizedPanel((p) => p === id ? null : id);

  /**
   * setRating — Updates the reinforcement rating and broadcasts it via socket.
   *
   * Accepts a new value or an updater function (same API as React setState).
   * Always emits the new value to all users in the session room so students
   * see rating changes in real time.
   *
   * @param {number | ((prev: number) => number)} val - New rating or updater function
   */
  const setRating = (val) => {
    const newVal = typeof val === 'function' ? val(rating) : val;
    setRatingState(newVal);
    emitRatingUpdate(sessionRoomId, newVal);
  };

  /**
   * startRecording — Begins screen recording using the browser's MediaRecorder API.
   *
   * Steps:
   *  1. Ask for screen share permission (getDisplayMedia)
   *  2. Create a MediaRecorder with the best available codec (VP9 or WebM)
   *  3. Collect chunks as the recording progresses
   *  4. On stop: trigger local download AND attempt Firebase Storage upload
   *  5. If user closes the screen share tab — auto-stop recording cleanly
   */
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      chunksRef.current = [];

      // Pick the best supported codec — VP9 gives smaller files
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});

      /** Collect video data as it streams in */
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };

      /** When recording stops — download locally, then try cloud upload */
      recorder.onstop = async () => {
        const blob      = new Blob(chunksRef.current, { type: 'video/webm' });
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const fileName  = `hurshbin-session-${timestamp}.webm`;

        // Always download locally first — guaranteed, no network needed
        const localUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = localUrl; a.download = fileName;
        document.body.appendChild(a); a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(localUrl);

        // Also try uploading to Firebase Storage (non-blocking)
        const cloudFileName = `recordings/${user?.uid || 'anon'}/session-${Date.now()}.webm`;
        setRecordingUploading(true);
        try {
          const result = await uploadRecordingToStorage(blob, cloudFileName);
          if (result.source === 'firebase-storage' && result.url) {
            console.log('✅ Also uploaded to Firebase Storage:', result.url);
          }
        } catch (uploadErr) {
          console.warn('Cloud upload skipped:', uploadErr.message);
        } finally {
          setRecordingUploading(false);
        }
      };

      /** Auto-stop if user ends the screen share from the browser UI */
      stream.getTracks().forEach(track => {
        track.onended = () => stopRecording();
      });

      recorder.start(1000); // collect a chunk every 1 second
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
    } catch (err) {
      if (err.name === 'NotAllowedError') {
        alert('Screen sharing was denied. Please click "Allow" when the browser asks for permission.');
      } else {
        alert('Could not start recording: ' + err.message);
      }
    }
  };

  /**
   * stopRecording — Stops the active screen recording.
   *
   * Calls recorder.stop() which triggers the onstop handler above
   * (download + cloud upload). Also stops all media tracks to
   * release the screen share indicator in the browser.
   */
  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
      mediaRecorderRef.current = null;
      setIsRecording(false);
    }
  };

  /**
   * toggleRecording — Starts recording if idle, stops if active.
   * Used by the Header button which alternates between both states.
   */
  const toggleRecording = () => { if (isRecording) stopRecording(); else startRecording(); };

  /**
   * endSession — Saves the current session score to Firestore / localStorage.
   *
   * Collects the current lesson, rating, and user info into a session record.
   * Updates sessionHistory state so the Profile modal shows the new entry.
   *
   * @returns {{ success: boolean, source: string }} - Result from saveSessionToFirestore
   */
  const endSession = async () => {
    const result = await saveSessionToFirestore({
      instructorName: userProfile?.role === 'teacher' ? (user?.displayName || 'Teacher') : 'Teacher',
      studentName:    user?.displayName || 'Unknown',
      lesson:         currentLesson,
      rating,
      userId:         user?.uid || null,
      role:           userProfile?.role || 'unknown',
    });
    if (result.success) {
      // Prepend new session to local history for instant UI update
      setSessionHistory((prev) => [{
        studentName: user?.displayName, lesson: currentLesson,
        rating, timestamp: new Date().toISOString(),
      }, ...prev]);
    }
    return result;
  };

  return (
    <AppContext.Provider value={{
      // Auth
      user, userProfile, authLoading, authError,
      loginWithGoogle, logout,
      // Rating
      rating, setRating, setRatingLocal: setRatingState,
      // Recording
      isRecording, toggleRecording, recordingUploading,
      // Panels
      maximizedPanel, setMaximizedPanel, toggleMaximize,
      // Lessons & Sessions
      currentLesson, setCurrentLesson,
      sessionHistory, endSession,
      // System
      firebaseStatus, sessionRoomId,
    }}>
      {children}
    </AppContext.Provider>
  );
}

/**
 * useApp — Custom hook to access AppContext from any component.
 *
 * Usage:
 *   const { user, rating, setRating } = useApp();
 *
 * @returns {Object} - All global state and actions from AppProvider
 */
export function useApp() { return useContext(AppContext); }