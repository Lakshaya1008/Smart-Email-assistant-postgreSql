import React from 'react';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { flushSync } from 'react-dom';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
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

const week = () => Date.now() + 7 * 24 * 60 * 60 * 1000;
const session = () => ({ token: 'access', id: 1, username: 'sam', refreshExpiresAt: week() });
const signedIn = () => localStorage.setItem(STORAGE_KEYS.USER,
  JSON.stringify({ id: 1, username: 'sam', refreshExpiresAt: week() }));

const serverAnswers = () => vi.stubGlobal('fetch', vi.fn(async (url) => new Response(
  JSON.stringify(/\/auth\/(login|refresh)/.test(String(url))
    ? session()
    : { content: [], totalElements: 0, totalPages: 0 }),
  { status: 200, headers: { 'Content-Type': 'application/json' } }
)));

const openAt = (path) => {
  window.history.replaceState(null, '', path);
  return render(<NotificationProvider><AuthProvider><App /></AuthProvider></NotificationProvider>);
};

const at = (path) => waitFor(() => expect(window.location.pathname).toBe(path));
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const shown = (name) => screen.getByRole('button', { name }).getAttribute('aria-current') === 'page';

const signIn = () => {
  fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'sam' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret-pass' } });
  click('Sign In');
};

test.each([['/saved', 'Saved Replies'], ['/statistics', 'Statistics'], ['/saved/', 'Saved Replies']])(
  'a direct link to %s opens that screen when signed in', async (path, name) => {
    signedIn();
    serverAnswers();
    openAt(path);

    await at(path.replace(/\/$/, ''));
    expect(shown(name)).toBe(true);
  });

test.each(['/', '/no-such-page', '/login'])('%s leads to home when signed in', async (path) => {
  signedIn();
  serverAnswers();
  openAt(path);

  await at('/home');
  expect(shown('Generator')).toBe(true);
});

test('a signed-out visitor signs in and lands on the page they asked for, even after trying Register', async () => {
  serverAnswers();
  openAt('/statistics');
  await at('/login');

  click('Register');
  await at('/register');
  click('Login');
  await at('/login');
  signIn();

  await at('/statistics');
  expect(shown('Statistics')).toBe(true);
});

test('Back returns to the last screen and keeps what was typed there', async () => {
  signedIn();
  serverAnswers();
  openAt('/home');
  fireEvent.change(screen.getByLabelText('Email Subject'), { target: { value: 'Demo on Friday' } });
  click('Saved Replies');
  await at('/saved');
  click('Saved Replies'); // a second press adds no extra step for Back

  window.history.back();

  await at('/home');
  await waitFor(() => expect(shown('Generator')).toBe(true));
  expect(screen.getByLabelText('Email Subject').value).toBe('Demo on Friday');
});

test('Back closes a reply popup, so the screen it returns to can still scroll', async () => {
  signedIn();
  vi.stubGlobal('fetch', vi.fn(async (url) => new Response(
    JSON.stringify(String(url).includes('/email/generate')
      ? { summary: 'A demo.', replies: ['One', 'Two', 'Three'] }
      : String(url).includes('/auth/refresh') ? session()
      : { content: [], totalElements: 0, totalPages: 0 }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  )));
  openAt('/saved');
  click('Generator');
  await at('/home');
  fireEvent.change(screen.getByLabelText('Email Subject'), { target: { value: 'Demo' } });
  fireEvent.change(screen.getByLabelText(/Email Content/), { target: { value: 'Can you move the demo?' } });
  click('Generate Replies');
  const [view] = await screen.findAllByRole('button', { name: 'View' });
  // A browser lets React render between two popstate listeners; jsdom does not. This listener sits
  // between the router's and the popup's and renders there, as the browser would.
  const renderAsABrowserDoes = () => flushSync(() => {});
  window.addEventListener('popstate', renderAsABrowserDoes);
  onTestFinished(() => window.removeEventListener('popstate', renderAsABrowserDoes));
  fireEvent.click(view);
  expect(document.body.style.overflow).toBe('hidden');

  window.history.back();

  await at('/saved');
  await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).toBeNull());
  expect(document.body.style.overflow).toBe('');
});

test('signing out goes to login, and the next sign-in starts at home', async () => {
  signedIn();
  serverAnswers();
  openAt('/saved');
  click(/sam/);
  click('Sign Out');
  await at('/login');

  signIn();

  await at('/home');
});

test('Forgot password has its own address, and Back returns to login', async () => {
  openAt('/login');
  click('Forgot password?');
  await at('/forgot-password');

  window.history.back();

  await at('/login');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Sign In' })).toBeTruthy());
});
