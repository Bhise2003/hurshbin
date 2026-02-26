/**
 * RoleGuard.jsx — Role-Based Access Control Component
 *
 * A wrapper component that restricts access to its children based on the
 * logged-in user's role. If the role doesn't match, it shows an "Access
 * Denied" screen with a sign-out option so the user can switch roles.
 *
 * Usage:
 *   <RoleGuard require="teacher">
 *     <TeacherOnlyFeature />
 *   </RoleGuard>
 *
 *   <RoleGuard require="teacher" fallback={<p>Students can't see this</p>}>
 *     <SomeControl />
 *   </RoleGuard>
 */
import React from 'react';
import { useApp } from '../../context/AppContext';
import './RoleGuard.css';

/**
 * RoleGuard — Conditionally renders children only if the user has the required role.
 *
 * Role is read from userProfile (Firestore) with localStorage as fallback,
 * so it works even when Firestore is offline or not configured.
 *
 * @param {{ require: string, children: React.ReactNode, fallback?: React.ReactNode }} props
 * @param {string}           props.require  - The role required to see the content ('teacher' | 'student')
 * @param {React.ReactNode}  props.children - Content to show if the role matches
 * @param {React.ReactNode}  [props.fallback] - Optional custom UI to show on access denied
 */
export default function RoleGuard({ require: requiredRole, children, fallback }) {
  const { userProfile, logout } = useApp();

  /** Read role from context, fall back to localStorage, default to 'student' */
  const role = userProfile?.role || localStorage.getItem('hurshbin-role') || 'student';

  /** Role matches — show children normally */
  if (role === requiredRole) return children;

  /** Role mismatch with custom fallback provided — show that instead */
  if (fallback) return fallback;

  /** Role mismatch — show built-in access denied screen */
  const isTeacherPage = requiredRole === 'teacher';

  return (
    <div className="rg-denied">
      <div className="rg-denied__icon">{isTeacherPage ? '🚫' : '👨‍🎓'}</div>
      <h2 className="rg-denied__title">Access Denied</h2>
      <p className="rg-denied__msg">
        {isTeacherPage
          ? `This area is for Teachers only. You are logged in as a Student.`
          : `This area is for Students only. You are logged in as a Teacher.`}
      </p>
      <div className="rg-denied__role-badge rg-denied__role-badge--current">
        Your role: {role === 'teacher' ? '👨‍🏫 Teacher' : '👨‍🎓 Student'}
      </div>
      <p className="rg-denied__hint">
        If you believe this is a mistake, please sign out and log in again with the correct role.
      </p>
      {/* Sign-out button lets user switch to the correct role */}
      <button className="rg-denied__logout-btn" onClick={logout}>
        🚪 Sign Out & Switch Role
      </button>
    </div>
  );
}
