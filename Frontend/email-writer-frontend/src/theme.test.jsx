import React from 'react';
import { afterEach, expect, test } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { STORAGE_KEYS } from './utils/constants';

afterEach(() => {
  cleanup();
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

  const payload = btoa(JSON.stringify({ sub: 'sam', exp: Math.floor(Date.now() / 1000) + 3600 }));
  localStorage.setItem(STORAGE_KEYS.TOKEN, `header.${payload}.signature`);
  open();
  fireEvent.click(screen.getByRole('button', { name: /sam/ }));

  expect(theme()).toBe('light');
  expect(screen.getByRole('button', { name: 'Dark Mode' })).toBeTruthy();
});
