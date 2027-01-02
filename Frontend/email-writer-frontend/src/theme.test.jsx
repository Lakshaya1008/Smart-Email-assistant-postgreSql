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
  document.documentElement.removeAttribute('data-theme');
});

const open = () => render(
  <NotificationProvider><AuthProvider><App /></AuthProvider></NotificationProvider>
);

const theme = () => document.documentElement.getAttribute('data-theme');

const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

test('a dark choice made before sign-in is kept after a reload', () => {
  open();
  click('Dark Mode');
  expect(theme()).toBe('dark');

  cleanup();
  document.documentElement.removeAttribute('data-theme');
  open();

  expect(screen.getByRole('button', { name: 'Light Mode' })).toBeTruthy();
  expect(localStorage.getItem('answermark_theme')).toBe('dark');
});

test('the choice is still there in the menu after sign-in', () => {
  open();
  click('Dark Mode');
  cleanup();

  const signedIn = { id: 1, username: 'sam', refreshExpiresAt: Date.now() + 60_000 };
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(signedIn));
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ token: 'access', ...signedIn }),
    { status: 200, headers: { 'Content-Type': 'application/json' } })));
  open();
  fireEvent.click(screen.getByRole('button', { name: /sam/ }));

  expect(screen.getByRole('button', { name: 'Light Mode' })).toBeTruthy();
});

test('both switches agree while the free trial is kept out of sight', () => {
  window.history.replaceState(null, '', '/try');
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
  click('Dark Mode'); // on the sign-in screen; the trial's switch is still mounted

  expect(theme()).toBe('dark');
  expect(screen.getAllByRole('button', { name: 'Light Mode', hidden: true })).toHaveLength(2);
  window.history.replaceState(null, '', '/');
});
