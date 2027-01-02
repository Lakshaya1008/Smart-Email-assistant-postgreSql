import React from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { apiService } from './services/api';
import { startSession } from './services/session';
import { dropDraft } from './utils/draft';
import { STORAGE_KEYS } from './utils/constants';

const ENDED = 'Your sign-in ended. Sign in again to carry on.';
const week = () => Date.now() + 7 * 24 * 60 * 60 * 1000;
const session = (token, extra) => ({ token, id: 1, username: 'sam', firstName: 'Sam', refreshExpiresAt: week(), ...extra });

let server; // path ending -> [status, body], a function returning that, or an Error for no answer
const calls = (path) => fetch.mock.calls.filter(([url]) => String(url).includes(path));
const sentWith = (call) => call[1].headers?.Authorization;

beforeEach(() => {
  let issued = 0;
  server = {
    '/auth/refresh': () => [200, session(`renewed-${++issued}`)],
    '/auth/login': [200, session('from-login')],
    '/auth/logout': [200, {}]
  };
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const found = server[Object.keys(server).find((path) => String(url).includes(path))]
      ?? [200, { content: [], totalElements: 0, totalPages: 0 }];
    const reply = typeof found === 'function' ? found() : found;
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply[1]), { status: reply[0], headers: { 'Content-Type': 'application/json' } });
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  dropDraft();
  window.history.replaceState(null, '', '/');
});

const remember = (extra) => localStorage.setItem(STORAGE_KEYS.USER,
  JSON.stringify({ id: 1, username: 'sam', firstName: 'Sam', refreshExpiresAt: week(), ...extra }));

const openAt = async (path = '/home') => {
  window.history.replaceState(null, '', path);
  render(<NotificationProvider><AuthProvider><App /></AuthProvider></NotificationProvider>);
  await act(async () => {});
};

const click = async (name) => act(async () => fireEvent.click(screen.getByRole('button', { name })));
const signIn = async () => {
  fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'sam' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret-pass' } });
  await click('Sign In');
};
const everythingStored = () => JSON.stringify({ ...localStorage });

test('signing in keeps the token out of the browser storage and lets the server set its cookie', async () => {
  await openAt('/login');

  await signIn();
  await act(() => apiService.get('/api/v1/replies/stats'));

  expect(calls('/auth/login')[0][1].credentials).toBe('include');
  expect(sentWith(calls('/replies/stats')[0])).toBe('Bearer from-login');
  expect(everythingStored()).not.toContain('from-login');
});

test('a reload shows the screen at once and renews the token with the cookie', async () => {
  remember();

  await openAt('/saved');

  expect(window.location.pathname).toBe('/saved');
  expect(calls('/auth/refresh')).toHaveLength(1);
  expect(calls('/auth/refresh')[0][1]).toMatchObject({ method: 'POST', credentials: 'include' });
  expect(sentWith(calls('/replies/history')[0])).toBe('Bearer renewed-1');
});

test('requests that need a token at the same time renew it once', async () => {
  remember();
  await openAt('/home');
  server['/replies/stats'] = () => (calls('/auth/refresh').length < 2 ? [401, {}] : [200, { total: 0 }]);

  await act(() => Promise.all([1, 2, 3].map(() => apiService.get('/api/v1/replies/stats'))));

  expect(calls('/auth/refresh')).toHaveLength(2); // one on load, one for the three refusals
});

test('a refused token is renewed and the request sent again', async () => {
  remember();
  await openAt('/home');
  let tries = 0;
  server['/replies/stats'] = () => (++tries === 1 ? [401, {}] : [200, { total: 7 }]);

  let answer;
  await act(async () => { answer = await apiService.get('/api/v1/replies/stats'); });

  expect(answer).toEqual({ total: 7 });
  expect(calls('/replies/stats').map(sentWith)).toEqual(['Bearer renewed-1', 'Bearer renewed-2']);
  expect(screen.queryByText(ENDED)).toBeNull();
});

test('a download with a refused token is renewed too', async () => {
  remember();
  await openAt('/home');
  let tries = 0;
  server['/replies/export'] = () => (++tries === 1 ? [401, {}] : [200, {}]);
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  await act(() => apiService.download('/api/v1/replies/export', 'replies.csv'));

  expect(calls('/replies/export').map(sentWith)).toEqual(['Bearer renewed-1', 'Bearer renewed-2']);
});

test('when the server no longer renews, the sign-in screen says the sign-in ended', async () => {
  remember();
  server['/auth/refresh'] = [401, {}];

  await openAt('/saved');

  expect(screen.getByText(ENDED)).toBeTruthy();
  expect(localStorage.getItem(STORAGE_KEYS.USER)).toBeNull();
});

test.each([
  ['answers with an error', [500, { message: 'no' }]],
  ['cannot be reached', new TypeError('Failed to fetch')]
])('a server that %s while renewing does not sign anyone out', async (_, reply) => {
  remember();
  server['/auth/refresh'] = reply;

  await openAt('/home');
  await expect(apiService.get('/api/v1/replies/stats')).rejects.toThrow("Couldn't reach the server");

  expect(screen.queryByText(ENDED)).toBeNull();
  expect(localStorage.getItem(STORAGE_KEYS.USER)).toContain('sam');
  expect(calls('/replies/stats')).toHaveLength(0);
});

test('a tab does not carry on as someone who signed in from another tab', async () => {
  remember();
  await openAt('/home');
  server['/auth/refresh'] = [200, session('theirs', { id: 2, username: 'priya' })];
  server['/replies/stats'] = [401, {}];
  remember({ id: 2, username: 'priya' });

  await act(async () => { await apiService.get('/api/v1/replies/stats').catch(() => {}); });

  expect(screen.getByText(ENDED)).toBeTruthy();
  expect(calls('/replies/stats')).toHaveLength(1);
  expect(localStorage.getItem(STORAGE_KEYS.USER)).toContain('priya');
});

test('signing out ends the sign-in on the server and a reload asks for nothing', async () => {
  remember();
  await openAt('/home');

  await click(/sam/i);
  await click('Sign Out');

  expect(calls('/auth/logout')[0][1]).toMatchObject({ credentials: 'include', keepalive: true });
  expect(sentWith(calls('/auth/logout')[0])).toBe('Bearer renewed-1');
  expect(everythingStored()).not.toContain('sam');

  cleanup();
  fetch.mockClear();
  await openAt('/home');

  expect(fetch).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe('/login');
});

test('a sign-out the server did not hear is sent again the next time', async () => {
  remember();
  await openAt('/home');
  server['/auth/logout'] = new TypeError('Failed to fetch');
  await click(/sam/i);
  await click('Sign Out');

  cleanup();
  fetch.mockClear();
  server['/auth/logout'] = [200, {}];
  await openAt('/home');

  expect(calls('/auth/logout')).toHaveLength(1);
  expect(calls('/auth/logout')[0][1].credentials).toBe('include');
  expect(calls('/auth/refresh')).toHaveLength(0);

  cleanup();
  fetch.mockClear();
  await openAt('/home');
  expect(fetch).not.toHaveBeenCalled();
});

test('another open tab does not renew past a sign-out the server has not heard', async () => {
  remember();
  await openAt('/home');
  localStorage.removeItem(STORAGE_KEYS.USER); // another tab signed out while the server was away
  localStorage.setItem(STORAGE_KEYS.SIGNING_OUT, '1');
  server['/replies/stats'] = [401, {}];
  fetch.mockClear();

  await act(async () => { await apiService.get('/api/v1/replies/stats').catch(() => {}); });

  expect(calls('/auth/refresh')).toHaveLength(0);
  expect(screen.getByText(ENDED)).toBeTruthy();
});

test('signing in again drops a sign-out that was still waiting', async () => {
  remember();
  await openAt('/home');
  server['/auth/logout'] = new TypeError('Failed to fetch');
  await click(/sam/i);
  await click('Sign Out');
  await signIn();

  cleanup();
  fetch.mockClear();
  await openAt('/home');

  expect(calls('/auth/logout')).toHaveLength(0);
  expect(window.location.pathname).toBe('/home');
});

test('the sign-in an earlier version kept in storage is removed, and asks to sign in again', async () => {
  const old = `header.${btoa(JSON.stringify({ sub: 'sam', exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
  localStorage.setItem(STORAGE_KEYS.TOKEN, old);
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify({ id: 1, username: 'sam' }));

  await openAt('/home');

  expect(window.location.pathname).toBe('/login');
  expect(everythingStored()).not.toContain('signature');
  expect(localStorage.getItem(STORAGE_KEYS.USER)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test('a sign-in past its week asks for nothing and shows the sign-in screen', async () => {
  remember({ refreshExpiresAt: Date.now() - 1000 });

  await openAt('/saved');

  expect(window.location.pathname).toBe('/login');
  expect(fetch).not.toHaveBeenCalled();
});

test('a refusal that arrives after someone else signed in here is not sent again as them', async () => {
  startSession(1, 'mine');
  let refuse;
  fetch.mockImplementationOnce(() => new Promise((resolve) => { refuse = resolve; }));
  const late = apiService.post('/api/v1/replies/save', {});
  startSession(2, 'theirs');

  refuse(new Response('{}', { status: 401 }));

  await expect(late).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('two tabs renew one after the other, so each sends the newest cookie', async () => {
  let queue = Promise.resolve();
  vi.stubGlobal('navigator', {
    locks: { request: (name, work) => { const turn = queue.then(work); queue = turn.catch(() => {}); return turn; } }
  });
  const answers = [];
  vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => answers.push(() => resolve(new Response(
    JSON.stringify(session('t')), { status: 200, headers: { 'Content-Type': 'application/json' } }))))));
  vi.resetModules();
  const first = await import('./services/session');
  vi.resetModules();
  const second = await import('./services/session');
  first.startSession(1);
  second.startSession(1);

  const both = Promise.all([first.renewSession(), second.renewSession()]);
  await waitFor(() => expect(answers).toHaveLength(1));
  answers[0]();
  await waitFor(() => expect(answers).toHaveLength(2));
  answers[1]();

  await expect(both).resolves.toEqual(['renewed', 'renewed']);
});
