import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { STORAGE_KEYS } from './utils/constants';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

const answer = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' }
});

const serverAnswers = (status, body) => {
  const fetch = vi.fn(async () => answer(status, body));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

const open = () => render(
  <NotificationProvider><AuthProvider><App /></AuthProvider></NotificationProvider>
);

const signedIn = () => localStorage.setItem(STORAGE_KEYS.USER,
  JSON.stringify({ id: 1, username: 'sam', refreshExpiresAt: Date.now() + 60_000 }));

const saveNewPassword = (password, repeat = password) => {
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Repeat password'), { target: { value: repeat } });
  fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
};

test('asking for a link answers without saying whether the account exists', async () => {
  const fetch = serverAnswers(200, { message: 'ok' });
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: ' sam@example.com ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));

  expect(await screen.findByText(/If an account uses that email/)).toBeTruthy();
  const [url, options] = fetch.mock.calls[0];
  expect(url).toContain('/api/v1/auth/password/forgot');
  expect(JSON.parse(options.body)).toEqual({ email: 'sam@example.com' });
});

test('the link opens the new password screen for a signed-in browser and leaves the address bar', async () => {
  signedIn();
  serverAnswers(200, {});
  window.history.replaceState(null, '', '/#reset=abc123');

  open();

  expect(await screen.findByLabelText('New password')).toBeTruthy();
  expect(window.location.hash).toBe('');
});

test('saving signs this browser out without calling sign-out on the server', async () => {
  signedIn();
  const fetch = serverAnswers(200, { message: 'Password changed' });
  window.history.replaceState(null, '', '/#reset=abc123');
  open();
  await screen.findByLabelText('New password');

  saveNewPassword('brand-new-pass');

  expect(await screen.findByText(/Password changed/)).toBeTruthy();
  const sentTo = (path) => fetch.mock.calls.filter(([url]) => String(url).endsWith(path));
  expect(JSON.parse(sentTo('/auth/password/reset')[0][1].body)).toEqual({ token: 'abc123', password: 'brand-new-pass' });
  expect(sentTo('/auth/logout')).toHaveLength(0);
  expect(localStorage.getItem(STORAGE_KEYS.USER)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
  expect(screen.getByRole('button', { name: 'Sign In' })).toBeTruthy();
});

test('a used link offers a new one', async () => {
  serverAnswers(400, { error: 'invalid_link', message: 'This link has expired or was already used.' });
  window.history.replaceState(null, '', '/#reset=old');
  open();
  await screen.findByLabelText('New password');

  saveNewPassword('brand-new-pass');
  fireEvent.click(await screen.findByRole('button', { name: 'Send a new link' }));

  expect(screen.getByRole('button', { name: 'Send reset link' })).toBeTruthy();
});

test('two different passwords are not sent', async () => {
  const fetch = serverAnswers(200, {});
  window.history.replaceState(null, '', '/#reset=abc123');
  open();
  await screen.findByLabelText('New password');

  saveNewPassword('brand-new-pass', 'brand-new-pas');

  expect(screen.getByRole('alert').textContent).toBe('Passwords do not match');
  expect(fetch).not.toHaveBeenCalled();
});
