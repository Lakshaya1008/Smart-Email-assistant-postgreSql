import React, { createContext, useState, useEffect } from 'react';
import { authService } from '../services/authService';
import { apiService, onSessionEnded } from '../services/api';
import { endLocalSession, profileOf, startSession } from '../services/session';
import { draftBelongsTo, dropDraft } from '../utils/draft';
import {
  removeStoredToken, isSigningOut,
  getStoredUser, setStoredUser, removeStoredUser
} from '../utils/storage';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionEnded, setSessionEnded] = useState(false); // shown on the sign-in screen

  // The server ended the sign-in: say so. What was typed is kept for when they are back.
  const endSession = (reason) => {
    // After another tab signed in as someone else, what is stored is theirs and stays.
    if (reason !== 'elsewhere') removeStoredUser();
    setUser(null);
    setSessionEnded(true);
  };

  useEffect(() => {
    onSessionEnded(endSession);
    return () => onSessionEnded(() => {});
  }, []);

  // ── Startup ────────────────────────────────────────────────────────────

  useEffect(() => {
    removeStoredToken(); // earlier versions kept the sign-in itself here: sign in once more
    if (isSigningOut()) authService.logout(); // the server has not heard it yet

    const stored = getStoredUser();
    if (stored?.refreshExpiresAt > Date.now()) {
      // Shown at once: the server can take a while to wake, and the first request waits for the token.
      startSession(stored.id);
      draftBelongsTo(stored.username);
      setUser(stored);
      apiService.renew().catch(() => {}); // a failure that matters shows at the next request
    } else {
      endLocalSession();
      if (stored) removeStoredUser();
    }
    setLoading(false);
  }, []);

  // ── Auth actions ───────────────────────────────────────────────────────

  const signedIn = (response) => {
    const userObj = profileOf(response);
    setSessionEnded(false);
    draftBelongsTo(userObj.username);
    setUser(userObj);
    // Who is signed in, without the sign-in itself, so the screens are back after a reload
    setStoredUser(userObj);
    return response;
  };

  const login = async (credentials) => signedIn(await authService.login(credentials));

  const register = async (userData) => signedIn(await authService.register(userData));

  // Drops the sign-in from this tab and from storage, for when the server has already ended it.
  const forgetSignIn = () => {
    endLocalSession();
    removeStoredUser();
    setUser(null);
  };

  const logout = () => {
    authService.logout();    // takes the access token now, before it is dropped below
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