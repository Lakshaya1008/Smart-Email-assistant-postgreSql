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

test('a light choice made before sign-in is kept after a reload', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Light Mode' }));
  expect(theme()).toBe('light');

  cleanup();
  document.documentElement.removeAttribute('data-theme');
  open();

  expect(theme()).toBe('light');
  expect(screen.getByRole('button', { name: 'Dark Mode' })).toBeTruthy();
});

test('the choice is still there in the menu after sign-in', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Light Mode' }));
  cleanup();

  const signedIn = { id: 1, username: 'sam', refreshExpiresAt: Date.now() + 60_000 };
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(signedIn));
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ token: 'access', ...signedIn }),
    { status: 200, headers: { 'Content-Type': 'application/json' } })));
  open();
  fireEvent.click(screen.getByRole('button', { name: /sam/ }));

  expect(theme()).toBe('light');
  expect(screen.getByRole('button', { name: 'Dark Mode' })).toBeTruthy();
});
