/**
 * firebase.js — Firebase Service Layer
 *
 * Initialises Firebase (Auth, Firestore, Storage) from .env variables
 * and exports helper functions used throughout the app.
 *
 * Design principle: localStorage is ALWAYS the source of truth for role
 * and basic profile. Firestore is a secondary sync that may fail
 * (strict rules, network issues) without breaking the app.
 */
import { initializeApp } from 'firebase/app';
import {
  getFirestore, collection, addDoc, getDocs,
  doc, setDoc, getDoc, serverTimestamp,
  query, orderBy, limit, where,
} from 'firebase/firestore';
import {
  getAuth, signInWithPopup, GoogleAuthProvider,
  signOut, onAuthStateChanged,
} from 'firebase/auth';
import {
  getStorage, ref, uploadBytes, getDownloadURL,
} from 'firebase/storage';

// ── Firebase config — values come from .env (REACT_APP_FIREBASE_*) ──────────
const firebaseConfig = {
  apiKey:            process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain:        process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId:         process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket:     process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId:             process.env.REACT_APP_FIREBASE_APP_ID,
};

/** Warn early in console if any .env variable is missing */
const missingVars = Object.entries(firebaseConfig).filter(([, v]) => !v).map(([k]) => k);
if (missingVars.length > 0) {
  console.warn('⚠️ Firebase: Missing .env variables:', missingVars.join(', '));
}

let app, db, auth, storage;
export let firebaseReady = false;

/** Initialise Firebase SDK — silently fails if config is incomplete */
try {
  app           = initializeApp(firebaseConfig);
  db            = getFirestore(app);
  auth          = getAuth(app);
  storage       = getStorage(app);
  firebaseReady = missingVars.length === 0;
} catch (err) {
  console.error('Firebase init failed:', err.message);
}

export { db, auth, storage };
export { onAuthStateChanged };

// ════════════════════════════════════════════════════════════
//  GOOGLE AUTHENTICATION
// ════════════════════════════════════════════════════════════

/** Google OAuth provider — always shows account chooser dialog */
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * signInWithGoogle — Opens Google popup and signs the user in.
 *
 * Steps:
 *  1. Save chosen role to localStorage immediately (never lost)
 *  2. Open Google sign-in popup
 *  3. Cache name/email/photo in localStorage (offline fallback)
 *  4. Try to persist profile to Firestore (non-fatal if it fails)
 *
 * @param {string} role - 'teacher' or 'student'
 * @returns {{ user, role }} - Firebase user object and selected role
 * @throws Error with user-friendly message on auth failure
 */
export async function signInWithGoogle(role) {
  if (!firebaseReady) throw new Error('Firebase not configured. Check your .env file.');
  try {
    // Step 1: Save role first — if anything below fails, role is already persisted
    localStorage.setItem('hurshbin-role', role);

    // Step 2: Google popup sign-in
    const result = await signInWithPopup(auth, googleProvider);
    const user   = result.user;

    // Step 3: Cache profile info locally so app works without Firestore
    localStorage.setItem('hurshbin-name',  user.displayName || '');
    localStorage.setItem('hurshbin-email', user.email || '');
    localStorage.setItem('hurshbin-photo', user.photoURL || '');

    // Step 4: Sync to Firestore — failure is non-fatal (localStorage has everything)
    try {
      const userRef = doc(db, 'users', user.uid);
      await setDoc(userRef, {
        uid:       user.uid,
        name:      user.displayName || '',
        email:     user.email || '',
        photoURL:  user.photoURL || '',
        role,
        updatedAt: serverTimestamp(),
      }, { merge: true });
    } catch (firestoreErr) {
      console.warn('Firestore write skipped (using localStorage):', firestoreErr.code || firestoreErr.message);
    }

    return { user, role };
  } catch (err) {
    if (err.code === 'auth/popup-closed-by-user') throw new Error('Sign-in cancelled. Please try again.');
    if (err.code === 'auth/popup-blocked')         throw new Error('Popup blocked. Allow popups for this site.');
    throw new Error(err.message);
  }
}

/**
 * signOutUser — Signs the user out of Firebase Auth.
 * Silently handles the case where Firebase is not configured.
 */
export async function signOutUser() {
  if (!firebaseReady) return;
  try { await signOut(auth); } catch (err) { console.error('Sign out failed:', err); }
}

/**
 * getUserProfile — Retrieves the user's role and profile info.
 *
 * localStorage is ALWAYS trusted for role because it is set synchronously
 * at login time, before any Firestore write. Firestore may lag behind
 * due to network, so we never let a Firestore role override localRole.
 *
 * @param {string} uid - Firebase user UID
 * @returns {{ role, name, email, photoURL }} - User profile object
 */
export async function getUserProfile(uid) {
  const localRole = localStorage.getItem('hurshbin-role') || 'student';

  /** No Firebase or no uid — return from localStorage only */
  if (!firebaseReady || !uid) {
    return {
      role:     localRole,
      name:     localStorage.getItem('hurshbin-name')  || '',
      email:    localStorage.getItem('hurshbin-email') || '',
      photoURL: localStorage.getItem('hurshbin-photo') || '',
    };
  }

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data();
      // KEY: always override Firestore role with localRole to prevent stale role bugs
      return { ...data, role: localRole };
    }
    return { role: localRole, name: '', email: '', photoURL: '' };
  } catch (err) {
    console.warn('getUserProfile Firestore failed, using localStorage:', err.message);
    return { role: localRole, name: '', email: '', photoURL: '' };
  }
}

// ════════════════════════════════════════════════════════════
//  FIREBASE STORAGE — Screen Recording Upload
// ════════════════════════════════════════════════════════════

/**
 * uploadRecordingToStorage — Uploads a recorded video blob to Firebase Storage.
 *
 * If Firebase Storage is unavailable (not configured, permission denied, etc.)
 * it falls back to triggering a local browser download instead, so the
 * recording is never lost.
 *
 * @param {Blob} blob - The recorded video blob (video/webm)
 * @param {string} fileName - Storage path e.g. "recordings/uid/session-123.webm"
 * @returns {{ success, source, url }} - Result with source='firebase-storage' or 'local-download'
 */
export async function uploadRecordingToStorage(blob, fileName) {
  /** Firebase not ready — download locally instead */
  if (!firebaseReady || !storage) {
    const url = URL.createObjectURL(blob);
    const a   = document.createElement('a');
    a.href = url; a.download = fileName; a.click();
    URL.revokeObjectURL(url);
    return { success: true, source: 'local-download', url: null };
  }

  try {
    const storageRef = ref(storage, `recordings/${fileName}`);
    const snapshot   = await uploadBytes(storageRef, blob, { contentType: 'video/webm' });
    const url        = await getDownloadURL(snapshot.ref);
    console.log('✅ Recording uploaded to Firebase Storage:', url);
    return { success: true, source: 'firebase-storage', url };
  } catch (err) {
    console.warn('Storage upload failed, downloading locally:', err.message);
    // Fallback: download locally so recording is never lost
    const url = URL.createObjectURL(blob);
    const a   = document.createElement('a');
    a.href = url; a.download = fileName; a.click();
    URL.revokeObjectURL(url);
    return { success: true, source: 'local-download', url: null };
  }
}

// ════════════════════════════════════════════════════════════
//  FIRESTORE — Session History
// ════════════════════════════════════════════════════════════

/**
 * saveSessionToFirestore — Saves an end-of-session record.
 *
 * Always writes to localStorage first (guaranteed), then attempts
 * to persist to Firestore. If Firestore fails, the session is still
 * saved locally and visible in the profile panel.
 *
 * @param {{ instructorName, studentName, lesson, rating, userId, role }} param
 * @returns {{ success, source }} - 'firestore' or 'localStorage'
 */
export async function saveSessionToFirestore({ instructorName, studentName, lesson, rating, userId, role }) {
  const record = {
    instructorName: instructorName || 'Unknown',
    studentName:    studentName    || 'Unknown',
    lesson:         lesson         || 'Unknown',
    rating:         Number(rating) || 0,
    userId:         userId         || null,
    role:           role           || 'unknown',
    timestamp:      new Date().toISOString(),
  };

  /** Always persist locally so sessions survive offline/Firestore errors */
  const history = JSON.parse(localStorage.getItem('hurshbin-sessions') || '[]');
  history.push(record);
  localStorage.setItem('hurshbin-sessions', JSON.stringify(history));

  if (!firebaseReady) return { success: true, source: 'localStorage' };

  try {
    const docRef = await addDoc(collection(db, 'sessions'), {
      ...record,
      createdAt: serverTimestamp(),
    });
    return { success: true, id: docRef.id, source: 'firestore' };
  } catch (err) {
    console.warn('Firestore save failed (saved to localStorage):', err.message);
    return { success: true, source: 'localStorage', error: err.message };
  }
}

/**
 * fetchSessionsFromFirestore — Retrieves recent session history.
 *
 * Tries Firestore first (newest 20 sessions for this user),
 * falls back to localStorage if Firestore is unavailable.
 *
 * @param {string|null} userId - Filter by user UID, or null for all sessions
 * @returns {Array} - Array of session objects, newest first
 */
export async function fetchSessionsFromFirestore(userId = null) {
  /** No Firebase — read from localStorage */
  if (!firebaseReady) {
    const local = JSON.parse(localStorage.getItem('hurshbin-sessions') || '[]');
    return [...local].reverse().slice(0, 20);
  }
  try {
    let q;
    if (userId) {
      q = query(collection(db, 'sessions'), where('userId', '==', userId), orderBy('createdAt', 'desc'), limit(20));
    } else {
      q = query(collection(db, 'sessions'), orderBy('createdAt', 'desc'), limit(20));
    }
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.warn('Firestore fetch failed, using localStorage:', err.message);
    const local = JSON.parse(localStorage.getItem('hurshbin-sessions') || '[]');
    return [...local].reverse().slice(0, 20);
  }
}
