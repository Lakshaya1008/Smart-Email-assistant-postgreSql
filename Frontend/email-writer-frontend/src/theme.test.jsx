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

  const payload = btoa(JSON.stringify({ sub: 'sam', exp: Math.floor(Date.now() / 1000) + 3600 }));
  localStorage.setItem(STORAGE_KEYS.TOKEN, `header.${payload}.signature`);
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
