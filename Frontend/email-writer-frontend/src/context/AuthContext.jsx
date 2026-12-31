import React, { createContext, useState, useEffect, useRef } from 'react';
import { authService } from '../services/authService';
import { onSessionEnded } from '../services/api';
import { draftBelongsTo, dropDraft } from '../utils/draft';
import {
  getStoredToken, removeStoredToken,
  getStoredUser, setStoredUser, removeStoredUser
} from '../utils/storage';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionEnded, setSessionEnded] = useState(false); // shown on the sign-in screen
  const logoutTimerRef = useRef(null);
  const userRef = useRef(null);
  userRef.current = user;

  // ── Timer helpers ──────────────────────────────────────────────────────

  const clearLogoutTimer = () => {
    if (logoutTimerRef.current) {
      clearTimeout(logoutTimerRef.current);
      logoutTimerRef.current = null;
    }
  };

  // The sign-in ran out or the server ended it: say so. What was typed is kept for when they are back.
  const endSession = () => {
    if (!userRef.current) return; // already signed out
    forgetSignIn();
    setSessionEnded(true);
  };

  // Sign out at the moment the JWT expires, not at the first request refused afterwards.
  const scheduleAutoLogout = (expiresAtMs) => {
    clearLogoutTimer();
    const delay = expiresAtMs - Date.now();
    if (delay > 0) {
      logoutTimerRef.current = setTimeout(endSession, delay);
    }
  };

  useEffect(() => {
    onSessionEnded(endSession);
    return () => onSessionEnded(() => {});
  }, []);

  // ── Startup ────────────────────────────────────────────────────────────

  useEffect(() => {
    const initializeAuth = () => {
      try {
        const token = getStoredToken();
        if (!token) return; // No token — stay logged out

        // Validate JWT structure (must be 3 dot-separated parts)
        const parts = token.split('.');
        if (parts.length !== 3) throw new Error('Invalid token format');

        // Decode and check expiry entirely client-side.
        // JWTs are self-validating for expiry — no network call needed.
        // The backend filter validates the signature on every real API call.
        const payload = JSON.parse(atob(parts[1]));
        if (!payload?.sub || !payload?.exp) throw new Error('Invalid token payload');

        const expiresAtMs = payload.exp * 1000;
        if (expiresAtMs <= Date.now()) throw new Error('Token expired');

        // Restore the full user object (email, firstName, lastName, id)
        // saved to localStorage during login/register.
        // Falls back to username-only for old sessions created before this fix.
        const storedUser = getStoredUser();
        if (storedUser && storedUser.username === payload.sub) {
          // Earlier versions saved the token in here too; write it back without.
          const { token: copy, ...profile } = storedUser;
          if (copy) setStoredUser(profile);
          draftBelongsTo(profile.username);
          setUser(profile);
        } else {
          draftBelongsTo(payload.sub);
          setUser({ username: payload.sub });
        }

        scheduleAutoLogout(expiresAtMs);

      } catch (error) {
        console.error('Auth initialization failed:', error.message);
        removeStoredToken();
        removeStoredUser();
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    initializeAuth();

    return () => clearLogoutTimer(); // clean up timer if component unmounts
  }, []);

  // ── Auth actions ───────────────────────────────────────────────────────

  const login = async (credentials) => {
    const response = await authService.login(credentials);

    const userObj = {
      id: response.id,
      username: response.username,
      email: response.email,
      firstName: response.firstName,
      lastName: response.lastName
    };

    setSessionEnded(false);
    draftBelongsTo(userObj.username);
    setUser(userObj);
    // Persist to localStorage so full user data survives page refresh
    setStoredUser(userObj);

    // Set up proactive auto-logout for this session
    try {
      const payload = JSON.parse(atob(response.token.split('.')[1]));
      if (payload?.exp) scheduleAutoLogout(payload.exp * 1000);
    } catch {
      // If token decode fails here the session still works; expiry
      // will be caught on the next initializeAuth if the user refreshes
    }

    return response;
  };

  const register = async (userData) => {
    const response = await authService.register(userData);

    const userObj = {
      id: response.id,
      username: response.username,
      email: response.email,
      firstName: response.firstName,
      lastName: response.lastName
    };

    setSessionEnded(false);
    draftBelongsTo(userObj.username);
    setUser(userObj);
    setStoredUser(userObj);

    try {
      const payload = JSON.parse(atob(response.token.split('.')[1]));
      if (payload?.exp) scheduleAutoLogout(payload.exp * 1000);
    } catch {
      // same reasoning as in login
    }

    return response;
  };

  // Drops the sign-in from this browser only, for when the server has already ended it.
  const forgetSignIn = () => {
    clearLogoutTimer();      // cancel any pending auto-logout
    removeStoredToken();
    removeStoredUser();      // was missing before — clears persisted user data
    setUser(null);
  };

  const logout = () => {
    authService.logout();    // reads the token now, before it is removed below
    dropDraft();             // signing out on purpose leaves nothing behind
    forgetSignIn();
  };

  // ── Context value ──────────────────────────────────────────────────────

  const value = {
    user,
    login,
    register,
    logout,
    forgetSignIn,
    sessionEnded,
    loading,
    isAuthenticated: !!user
  };

  return (
      <AuthContext.Provider value={value}>
        {children}
      </AuthContext.Provider>
  );
};

export { AuthContext };