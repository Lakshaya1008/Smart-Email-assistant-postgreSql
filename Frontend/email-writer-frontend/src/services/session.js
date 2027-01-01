import { API_BASE_URL, API_ENDPOINTS } from '../utils/constants';
import { isSigningOut, setSigningOut, setStoredUser } from '../utils/storage';

// The access token is kept here and nowhere else. A reload gets a new one with the refresh cookie,
// which scripts cannot read.
let accessToken = null;
let userId = null; // whose screens this tab shows; null when signed out
let renewing = null;

const WAIT_MS = 240000; // a server that has been idle takes a while to wake

// One at a time, across tabs too: each renewal replaces the cookie that the next request has to send.
export const oneAtATime = (work) =>
  (navigator.locks ? navigator.locks.request('answermark-sign-in', work) : work());

/** What is kept in storage about who is signed in. Nothing here signs anyone in. */
export const profileOf = ({ id, username, email, firstName, lastName, refreshExpiresAt }) =>
  ({ id, username, email, firstName, lastName, refreshExpiresAt });

export const startSession = (id, token = null) => { userId = id; accessToken = token; };
export const endLocalSession = () => { userId = null; accessToken = null; };
export const currentUserId = () => userId;
export const currentToken = () => accessToken;
export const needsToken = () => userId !== null && !accessToken;

const askWithCookie = async (endpoint, options) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WAIT_MS);
  try {
    return await fetch(`${API_BASE_URL}${endpoint}`,
      { method: 'POST', credentials: 'include', signal: controller.signal, ...options });
  } finally {
    clearTimeout(timer);
  }
};

const renew = async () => {
  const asked = userId;
  if (asked === null) return 'gone';
  if (isSigningOut()) return 'ended'; // signed out in another tab; the server has yet to hear
  const response = await askWithCookie(API_ENDPOINTS.AUTH.REFRESH);
  const body = response.ok ? await response.json() : null;
  if (userId !== asked) return 'gone'; // signed out while waiting
  if (response.status === 401) return 'ended';
  if (!body) throw new Error(`Renewing the sign-in failed: ${response.status}`);
  if (body.id !== asked) return 'elsewhere';
  accessToken = body.token;
  setStoredUser(profileOf(body));
  return 'renewed';
};

/**
 * Gets a new access token. Answers 'renewed'; 'ended' when the server no longer knows this sign-in;
 * 'elsewhere' when another tab has signed in as someone else; 'gone' when this tab has signed out.
 * Throws when the server could not be asked, and then the sign-in stands.
 */
export const renewSession = () => {
  renewing ??= oneAtATime(renew).finally(() => { renewing = null; });
  return renewing;
};

/**
 * Ends the sign-in on the server. Until the server has heard, that is remembered, and it is sent again
 * the next time the app opens: the cookie is still in the browser, and only the server can remove it.
 */
export const endSignIn = () => {
  const token = accessToken;
  endLocalSession();
  setSigningOut(true);
  return oneAtATime(async () => {
    if (!isSigningOut()) return; // signed in again since: that cookie replaced this one
    const response = await askWithCookie(API_ENDPOINTS.AUTH.LOGOUT, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      keepalive: true, // goes on if the page is closed
    });
    if (response.ok || response.status === 401) setSigningOut(false);
  }).catch((error) => console.error('Server sign-out failed:', error.message));
};
