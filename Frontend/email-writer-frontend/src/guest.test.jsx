import React from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { dropDraft, draftBelongsTo, keepDraft } from './utils/draft';
import { rateLimiter } from './utils/rateLimiter';

const EMAIL = 'Can you move the demo to Friday?';
const found = (triesLeft) => ({
  summary: 'One question.', greeting: 'Hi Priya,', signoff: 'Thanks,', leftOut: 0, triesLeft,
  asks: [{ question: 'Move the demo?', start: 0, end: 32,
    options: [{ label: 'Yes', sentence: 'Friday works.' }, { label: 'No', sentence: 'Friday does not work.' }] }]
});
const used = { error: 'guest_limit', message: "You've used your 2 free tries. Sign in to keep going." };

const token = () => {
  const payload = btoa(JSON.stringify({ sub: 'sam', exp: Math.floor(Date.now() / 1000) + 3600 }));
  return `header.${payload}.signature`;
};

let server; // path ending -> [status, body]
const calls = (path) => fetch.mock.calls.filter(([url]) => String(url).endsWith(path));

beforeEach(() => {
  rateLimiter.requests = []; // the browser's own limit counts across tests
  rateLimiter.tokenUsage = [];
  server = {
    '/guest/asks': [200, found(1)],
    '/auth/login': [200, { token: token(), username: 'sam', firstName: 'Sam' }]
  };
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const [status, body] = server[Object.keys(server).find((path) => String(url).endsWith(path))]
      ?? [200, { content: [], totalElements: 0, totalPages: 0 }];
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  draftBelongsTo(null);
  dropDraft();
  window.history.replaceState(null, '', '/');
});

const openAt = async (path) => {
  window.history.replaceState(null, '', path);
  render(<NotificationProvider><AuthProvider><App /></AuthProvider></NotificationProvider>);
  await act(async () => {});
};
const at = (path) => waitFor(() => expect(window.location.pathname).toBe(path));
const click = async (name) => act(async () => fireEvent.click(screen.getByRole('button', { name })));
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const content = () => screen.getByLabelText(/Email Content/);
const readEmail = async (text = EMAIL) => {
  type('Email Subject', 'Friday');
  type(/Email Content/, text);
  await click('Show what it asks');
};
const signIn = async () => {
  type('Username or email', 'sam');
  type('Password', 'secret-pass');
  await click('Sign In');
};

test('a visitor answers an email without an account, and is not offered to save it', async () => {
  await openAt('/login');
  await click('Try it free, no account');
  await at('/try');

  await readEmail();
  await click('Yes');

  expect(screen.getByLabelText('Your reply').value).toBe('Hi Priya,\n\nFriday works.\n\nThanks,');
  expect(screen.getByRole('button', { name: 'Copy reply' }).disabled).toBe(false);
  expect(screen.queryByRole('button', { name: 'Save reply' })).toBeNull();
  expect(screen.getByText('1 free try left.')).toBeTruthy();
  const [[, sent]] = calls('/api/v1/guest/asks');
  expect(sent.credentials).toBe('include'); // or the server's cookie is neither kept nor sent back
  expect(sent.headers.Authorization).toBeUndefined();
  expect(calls('/api/v1/email/asks')).toEqual([]);
});

test('after the last free try the visitor is asked to sign in, and the email is still there afterwards', async () => {
  server['/guest/asks'] = [200, found(0)];
  await openAt('/try');
  await readEmail();
  expect(screen.getByText(/That was your last free try/)).toBeTruthy();

  await click('Sign in to keep going');
  await at('/login');
  await signIn();

  await at('/home');
  expect(content().value).toBe(EMAIL);
});

test('a refused try says why and offers to register, keeping the pasted email', async () => {
  server['/guest/asks'] = [429, used];
  await openAt('/try');

  await readEmail();

  expect(screen.getAllByText(used.message).length).toBeGreaterThan(0);
  expect(content().value).toBe(EMAIL);
  await click('Create an account');
  await at('/register');
});

test('Back from the sign-in screen returns to the answers already given', async () => {
  await openAt('/login');
  await click('Try it free, no account');
  await readEmail();
  await click('Yes');

  await click('Sign In');
  await at('/login');
  await act(async () => window.history.back());

  await at('/try');
  expect(screen.getByLabelText('Your reply').value).toContain('Friday works.');
  expect(calls('/api/v1/guest/asks').length).toBe(1);
});

test('three replies are not lost when another try is refused', async () => {
  server['/guest/generate'] = [200, { summary: 'A demo.', replies: ['One.', 'Two.', 'Three.'], triesLeft: 1 }];
  server['/guest/regenerate'] = [429, used];
  await openAt('/try');
  type('Email Subject', 'Friday');
  type(/Email Content/, EMAIL);
  await click('Generate Replies');
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();

  await click('Regenerate');
  await click('Generate Replies');

  expect(screen.getByText('Two.')).toBeTruthy();
  expect(calls('/api/v1/guest/generate').length).toBe(1); // no call once the server has said there are no more
});

test("the trial never shows the email of someone whose sign-in ended", async () => {
  draftBelongsTo('sam');
  keepDraft({ subject: 'Salary', emailContent: 'Private words for Sam only', replyNotes: '', tone: 'professional', language: 'en' });

  await openAt('/try');

  expect(content().value).toBe('');
});
