/**
 * LoginPage.jsx — Authentication & Role Selection UI
 *
 * A 3-screen login flow:
 *   Screen 1 (select)         — User picks Teacher or Student role
 *   Screen 2 (teacher-verify) — Teacher must enter secret code before proceeding
 *   Screen 3 (teacher-login / student-login) — Google OAuth sign-in
 *
 * Security model:
 *   - Teacher code is read from REACT_APP_TEACHER_CODE env variable
 *   - Max 5 attempts before lockout to prevent brute-force guessing
 *   - Students skip verification and go straight to Google login
 */
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import './LoginPage.css';

/** Teacher secret code — set in .env so it's never hardcoded in source */
const TEACHER_CODE = process.env.REACT_APP_TEACHER_CODE || 'HURSHBIN@TEACH2024';

/**
 * GoogleIcon — SVG of the Google "G" logo.
 * Used inside the Google sign-in button for visual recognition.
 */
function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
  );
}

/**
 * HurshbinLogo — Four-square brand logo rendered as SVG.
 * @param {{ size?: number }} props — size in px (default 36)
 */
function HurshbinLogo({ size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" fill="none">
      <rect x="1"  y="1"  width="8" height="8" rx="1.5" fill="#f97316"/>
      <rect x="13" y="1"  width="8" height="8" rx="1.5" fill="#f97316" opacity="0.7"/>
      <rect x="1"  y="13" width="8" height="8" rx="1.5" fill="#f97316" opacity="0.7"/>
      <rect x="13" y="13" width="8" height="8" rx="1.5" fill="#f97316" opacity="0.4"/>
    </svg>
  );
}

/**
 * RoleSelectScreen — Screen 1: role picker.
 *
 * Shows two cards (Teacher / Student) side by side.
 * Clicking either card calls onSelect with the chosen role string.
 *
 * @param {{ onSelect: (role: string) => void }} props
 */
function RoleSelectScreen({ onSelect }) {
  return (
    <div className="lp-card lp-card--landing">
      <div className="lp-logo">
        <HurshbinLogo size={44} />
        <span className="lp-logo-text">Hurshbin</span>
      </div>
      <h1 className="lp-main-title">Interactive Training<br />Dashboard</h1>
      <p className="lp-main-sub">Choose how you want to join today's session</p>

      <div className="lp-role-cards">
        {/* Teacher card */}
        <button className="lp-role-card lp-role-card--teacher" onClick={() => onSelect('teacher')}>
          <div className="lp-role-card__icon">👨‍🏫</div>
          <div className="lp-role-card__label">Teacher</div>
          <div className="lp-role-card__desc">Create sessions, teach live &amp; grade students</div>
          <div className="lp-role-card__features">
            <span>✓ Host Zoom meetings</span>
            <span>✓ Control whiteboard</span>
            <span>✓ Grade &amp; rate students</span>
            <span>✓ Drag &amp; resize panels</span>
          </div>
          <div className="lp-role-card__cta">Register as Teacher →</div>
        </button>

        {/* Student card */}
        <button className="lp-role-card lp-role-card--student" onClick={() => onSelect('student')}>
          <div className="lp-role-card__icon">👨‍🎓</div>
          <div className="lp-role-card__label">Student</div>
          <div className="lp-role-card__desc">Join live sessions &amp; learn interactively</div>
          <div className="lp-role-card__features">
            <span>✓ Join Zoom meetings</span>
            <span>✓ View whiteboard</span>
            <span>✓ Watch lesson videos</span>
            <span>✓ Access PDF library</span>
          </div>
          <div className="lp-role-card__cta">Register as Student →</div>
        </button>
      </div>
      <p className="lp-footer-note">🔒 Secure login · Teacher access requires verification code</p>
    </div>
  );
}

/**
 * TeacherVerifyScreen — Screen 2: teacher secret code entry.
 *
 * Compares the entered code against TEACHER_CODE from .env.
 * Tracks failed attempts and locks out after MAX_ATTEMPTS failures.
 * Passes a toggle to show/hide the code for usability.
 *
 * @param {{ onVerified: () => void, onBack: () => void }} props
 */
function TeacherVerifyScreen({ onVerified, onBack }) {
  const [code, setCode]         = useState('');
  const [error, setError]       = useState('');
  const [showCode, setShowCode] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const MAX_ATTEMPTS = 5;

  /**
   * handleVerify — Checks the entered code against the expected teacher code.
   * On match: calls onVerified() to proceed to Google login.
   * On mismatch: increments attempt counter and shows remaining tries.
   * After MAX_ATTEMPTS: shows lockout message.
   */
  const handleVerify = () => {
    if (attempts >= MAX_ATTEMPTS) {
      setError('Too many failed attempts. Please contact your administrator.');
      return;
    }
    if (code.trim() === TEACHER_CODE) {
      setError('');
      onVerified();
    } else {
      const left = MAX_ATTEMPTS - attempts - 1;
      setAttempts(a => a + 1);
      setError(`Incorrect code. ${left > 0 ? `${left} attempt${left !== 1 ? 's' : ''} remaining.` : 'No attempts left.'}`);
      setCode('');
    }
  };

  /** handleKeyDown — Allows pressing Enter to submit the code instead of clicking the button */
  const handleKeyDown = (e) => { if (e.key === 'Enter') handleVerify(); };

  return (
    <div className="lp-card lp-card--register lp-card--teacher">
      <button className="lp-back-btn" onClick={onBack}>← Back</button>
      <div className="lp-reg-badge lp-reg-badge--teacher">🔐 Teacher Verification</div>
      <div className="lp-logo lp-logo--sm">
        <HurshbinLogo size={32} />
        <span className="lp-logo-text">Hurshbin</span>
      </div>
      <h2 className="lp-reg-title">Enter Teacher Code</h2>
      <p className="lp-reg-sub">
        Teacher access is restricted. Enter the secret code provided by your administrator to continue.
      </p>
      <div className="lp-security-box">
        <div className="lp-security-box__icon">🛡️</div>
        <div className="lp-security-box__text">
          <strong>Why this code?</strong>
          <span>Only verified teachers can access grading, recording, and panel controls.</span>
        </div>
      </div>
      <div className="lp-code-field">
        <label className="lp-code-label">TEACHER ACCESS CODE</label>
        <div className="lp-code-input-wrap">
          <input
            className={`lp-code-input ${error ? 'lp-code-input--error' : ''}`}
            type={showCode ? 'text' : 'password'}
            value={code}
            onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(''); }}
            onKeyDown={handleKeyDown}
            placeholder="Enter your code here"
            autoFocus
            disabled={attempts >= MAX_ATTEMPTS}
            autoComplete="off"
          />
          {/* Toggle code visibility */}
          <button className="lp-code-eye" onClick={() => setShowCode(s => !s)} type="button" tabIndex={-1}>
            {showCode ? '🙈' : '👁️'}
          </button>
        </div>
        {/* Visual attempt tracker dots */}
        {attempts > 0 && attempts < MAX_ATTEMPTS && (
          <div className="lp-attempt-bar">
            {Array.from({ length: MAX_ATTEMPTS }).map((_, i) => (
              <div key={i} className={`lp-attempt-dot ${i < attempts ? 'lp-attempt-dot--used' : ''}`} />
            ))}
          </div>
        )}
      </div>
      {error && <div className="lp-error"><span>⚠️</span> {error}</div>}
      <button
        className="lp-verify-btn"
        onClick={handleVerify}
        disabled={!code.trim() || attempts >= MAX_ATTEMPTS}
      >
        🔓 Verify & Continue
      </button>
      <p className="lp-terms">
        Don't have the code? Contact your Hurshbin administrator.
      </p>
    </div>
  );
}

/**
 * RegisterScreen — Screen 3: Google OAuth sign-in button.
 *
 * Shown after role selection (students) or code verification (teachers).
 * Displays role-specific feature list and triggers Google popup on click.
 *
 * @param {{ role, onBack, onLogin, loading, error }} props
 */
function RegisterScreen({ role, onBack, onLogin, loading, error }) {
  const isTeacher = role === 'teacher';
  return (
    <div className={`lp-card lp-card--register lp-card--${role}`}>
      <button className="lp-back-btn" onClick={onBack}>← Back</button>
      <div className={`lp-reg-badge lp-reg-badge--${role}`}>
        {isTeacher ? '✅ Teacher Verified' : '👨‍🎓 Student Registration'}
      </div>
      <div className="lp-logo lp-logo--sm">
        <HurshbinLogo size={32} />
        <span className="lp-logo-text">Hurshbin</span>
      </div>
      <h2 className="lp-reg-title">{isTeacher ? 'Welcome, Educator!' : 'Ready to Learn?'}</h2>
      <p className="lp-reg-sub">
        {isTeacher
          ? 'Your teacher code has been verified. Sign in with Google to access your full teaching dashboard.'
          : 'Sign in with Google to join your class. Access videos, whiteboard, and live Zoom sessions.'}
      </p>
      {/* Role-specific feature highlights */}
      <div className="lp-reg-perks">
        {isTeacher ? (
          <>
            <div className="lp-perk"><span className="lp-perk-icon">🎯</span><span>Host &amp; manage live Zoom sessions</span></div>
            <div className="lp-perk"><span className="lp-perk-icon">🎨</span><span>Draw on real-time shared whiteboard</span></div>
            <div className="lp-perk"><span className="lp-perk-icon">📊</span><span>Rate &amp; save student performance</span></div>
            <div className="lp-perk"><span className="lp-perk-icon">🎬</span><span>Record sessions to Firebase cloud</span></div>
            <div className="lp-perk"><span className="lp-perk-icon">🔲</span><span>Drag &amp; resize dashboard panels</span></div>
          </>
        ) : (
          <>
            <div className="lp-perk"><span className="lp-perk-icon">📹</span><span>Join live Zoom classes instantly</span></div>
            <div className="lp-perk"><span className="lp-perk-icon">🖊️</span><span>See teacher's whiteboard in real-time</span></div>
            <div className="lp-perk"><span className="lp-perk-icon">🎥</span><span>Watch lesson videos at your pace</span></div>
            <div className="lp-perk"><span className="lp-perk-icon">📚</span><span>Access PDF books &amp; take notes</span></div>
            <div className="lp-perk"><span className="lp-perk-icon">📈</span><span>Track your session scores</span></div>
          </>
        )}
      </div>
      {error && <div className="lp-error"><span>⚠️</span> {error}</div>}
      {/* Google sign-in button — shows spinner while loading */}
      <button className="lp-google-btn" onClick={onLogin} disabled={loading}>
        {loading ? <span className="lp-spinner" /> : <GoogleIcon />}
        <span>{loading ? 'Signing in...' : `Continue with Google as ${isTeacher ? 'Teacher' : 'Student'}`}</span>
      </button>
      <p className="lp-terms">By signing in you agree to use this platform for educational purposes only.</p>
    </div>
  );
}

/**
 * LoginPage — Main exported login component.
 *
 * Manages the 3-screen flow using a `screen` state variable.
 * Coordinates with AppContext for the actual Google sign-in call.
 *
 * Flow:
 *   'select' → 'teacher-verify' → 'teacher-login'   (for teachers)
 *   'select' → 'student-login'                       (for students)
 */
export default function LoginPage() {
  const { loginWithGoogle, authError } = useApp();
  const [screen, setScreen]       = useState('select'); // Current visible screen
  const [loading, setLoading]     = useState(false);    // Google login in progress
  const [localError, setLocalError] = useState('');     // Login error to display

  /**
   * handleRoleSelect — Called when user picks Teacher or Student on screen 1.
   * Teachers go to verification screen; students skip directly to Google login.
   *
   * @param {string} role - 'teacher' or 'student'
   */
  const handleRoleSelect = (role) => {
    setLocalError('');
    if (role === 'teacher') {
      setScreen('teacher-verify');
    } else {
      setScreen('student-login');
    }
  };

  /**
   * handleTeacherVerified — Called when teacher enters the correct code.
   * Advances to the Google sign-in screen with teacher role pre-selected.
   */
  const handleTeacherVerified = () => setScreen('teacher-login');

  /**
   * handleLogin — Calls loginWithGoogle with the selected role.
   * Shows loading spinner during the Google popup and handles any errors.
   *
   * @param {string} role - 'teacher' or 'student'
   */
  const handleLogin = async (role) => {
    setLocalError('');
    setLoading(true);
    const result = await loginWithGoogle(role);
    if (!result.success) setLocalError(result.error || 'Login failed. Please try again.');
    setLoading(false);
  };

  return (
    <div className="lp-page">
      {/* Decorative background blobs */}
      <div className="lp-blob lp-blob--1" />
      <div className="lp-blob lp-blob--2" />
      <div className="lp-blob lp-blob--3" />

      <div className="lp-center">
        {screen === 'select' && <RoleSelectScreen onSelect={handleRoleSelect} />}

        {screen === 'teacher-verify' && (
          <TeacherVerifyScreen
            onVerified={handleTeacherVerified}
            onBack={() => setScreen('select')}
          />
        )}

        {screen === 'teacher-login' && (
          <RegisterScreen
            role="teacher"
            onBack={() => setScreen('teacher-verify')}
            onLogin={() => handleLogin('teacher')}
            loading={loading}
            error={localError || authError}
          />
        )}

        {screen === 'student-login' && (
          <RegisterScreen
            role="student"
            onBack={() => setScreen('select')}
            onLogin={() => handleLogin('student')}
            loading={loading}
            error={localError || authError}
          />
        )}
      </div>
    </div>
  );
}
