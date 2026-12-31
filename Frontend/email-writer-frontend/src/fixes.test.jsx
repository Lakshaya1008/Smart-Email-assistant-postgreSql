import React from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { apiService } from './services/api';
import { dropDraft } from './utils/draft';
import { rateLimiter } from './utils/rateLimiter';
import { STORAGE_KEYS } from './utils/constants';

const EMAIL = 'Can you move the demo to Friday? Could you send the price list?';
const option = (label, sentence) => ({ label, sentence });
const found = {
  summary: 'Two questions.', greeting: 'Hi Priya,', signoff: 'Thanks,',
  asks: [
    { question: 'Move the demo?', start: 0, end: 32,
      options: [option('Yes', 'Friday works.'), option('No', 'Friday does not work.')] },
    { question: 'Send the price list?', start: 33, end: 63, options: [option('Today', 'I will send it today.')] }
  ]
};

const token = (extra = '') => {
  const payload = btoa(JSON.stringify({ sub: 'sam', exp: Math.floor(Date.now() / 1000) + 3600 }));
  return `header.${payload}.signature${extra}`;
};

let server; // path ending -> [status, body]
const answer = (status, body) => new Response(JSON.stringify(body),
  { status, headers: { 'Content-Type': 'application/json' } });
const calls = (path) => fetch.mock.calls.filter(([url]) => String(url).endsWith(path));

beforeEach(() => {
  rateLimiter.requests = []; // the browser's own limit counts across tests
  rateLimiter.tokenUsage = [];
  server = {
    '/email/asks': [200, found],
    '/auth/login': [200, { token: token(), username: 'sam', firstName: 'Sam' }],
    '/auth/logout': [200, {}]
  };
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const [status, body] = server[Object.keys(server).find((path) => String(url).endsWith(path))]
      ?? [200, { content: [], totalElements: 0, totalPages: 0 }];
    return answer(status, body);
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  dropDraft();
  window.history.replaceState(null, '', '/');
});

const click = async (name) => act(async () => fireEvent.click(screen.getByRole('button', { name })));
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const content = () => screen.getByLabelText(/Email Content/);
const reply = () => screen.getByLabelText('Your reply');
const status = () => document.querySelector('.reply-status').textContent;

const open = async (path = '/home') => {
  localStorage.setItem(STORAGE_KEYS.TOKEN, token());
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify({ username: 'sam', firstName: 'Sam', token: token() }));
  window.history.replaceState(null, '', path);
  render(<NotificationProvider><AuthProvider><App /></AuthProvider></NotificationProvider>);
  await act(async () => {});
};

const readEmail = async () => {
  type('Email Subject', 'Friday');
  type(/Email Content/, EMAIL);
  await click('Show what it asks');
};

const signIn = async () => {
  type('Username or email', 'sam');
  type('Password', 'secret-pass');
  await click('Sign In');
};

/* ── The reply screen ── */

test('an answer changed after a hand edit is not reported as answered', async () => {
  await open();
  await readEmail();
  await click('Yes');
  fireEvent.change(reply(), { target: { value: 'My own words' } });
  expect(status()).toBe('1 still to answer');

  await click('Today');

  expect(reply().value).toBe('My own words');
  expect(status()).toBe('1 answer changed after your edit. Check your reply.');
  fireEvent.change(reply(), { target: { value: 'My own words, spelled right' } });
  expect(status()).toBe('1 answer changed after your edit. Check your reply.');
  await click('Rewrite from my answers');
  expect(status()).toBe('All answered');
});

test('asks without a ready answer or past the list are not counted as answered', async () => {
  server['/email/asks'] = [200, { ...found, leftOut: 2,
    asks: [found.asks[1], { question: 'Anything else?', options: [] }] }];
  await open();
  await readEmail();
  await click('Today');

  expect(screen.getByText('No ready answer for this one. Write it into your reply.')).toBeTruthy();
  expect(screen.getByText(/The email asks 2 more things not listed here/)).toBeTruthy();
  expect(status()).toBe('3 to answer in your own words');
});

test('asking for three replies instead keeps the answers when it fails', async () => {
  server['/email/generate'] = [503, { message: 'The AI is busy right now.' }];
  await open();
  await readEmail();
  await click('Yes');
  fireEvent.change(reply(), { target: { value: 'My own words' } });

  await click('Generate three replies instead');

  await waitFor(() => expect(screen.getByText('The AI is busy right now.')).toBeTruthy());
  expect(reply().value).toBe('My own words');
  expect(screen.getByRole('button', { name: 'Yes' }).getAttribute('aria-pressed')).toBe('true');
});

test('looking at the email again and coming back keeps the answers, without reading it twice', async () => {
  await open();
  await readEmail();
  await click('Yes');

  await click('Change the email');
  await click('Show what it asks');

  expect(screen.getByRole('button', { name: 'Yes' }).getAttribute('aria-pressed')).toBe('true');
  expect(calls('/email/asks')).toHaveLength(1);
});

test('tapping a marked ask goes to it without adding a step for Back', async () => {
  await open();
  await readEmail();
  const steps = window.history.length;

  fireEvent.click(document.querySelector('.letter a'));

  expect(window.location.hash).toBe('');
  expect(window.history.length).toBe(steps);
  expect(document.activeElement.id).toBe('ask-0');
});

test('the glow follows the text box and brings the new words into view', async () => {
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function () {
    return this.tagName === 'MARK' ? 600 : 0;
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(300);
  await open();
  await readEmail();
  await click('Yes');

  expect(reply().scrollTop).toBe(500);
  expect(document.querySelector('.glow-layer').scrollTop).toBe(500);

  reply().scrollTop = 120;
  fireEvent.scroll(reply());
  expect(document.querySelector('.glow-layer').scrollTop).toBe(120);
});

/* ── Sign-ins that end ── */

test('a refused sign-in says so, keeps the typed email and leaves nothing of the sign-in stored', async () => {
  server['/email/asks'] = [401, {}];
  await open();
  await readEmail();

  await waitFor(() => expect(screen.getByText('Your sign-in ended. Sign in again to carry on.')).toBeTruthy());
  expect(localStorage.getItem(STORAGE_KEYS.TOKEN)).toBeNull();
  expect(localStorage.getItem(STORAGE_KEYS.USER)).toBeNull();

  await signIn();

  await waitFor(() => expect(content().value).toBe(EMAIL));
  expect(localStorage.getItem(STORAGE_KEYS.USER)).not.toContain('token');
});

test('signing out on purpose does not keep the typed email', async () => {
  await open();
  type(/Email Content/, EMAIL);
  await click(/sam/i);
  await click('Sign Out');
  expect(screen.queryByText(/Your sign-in ended/)).toBeNull();

  await signIn();

  await waitFor(() => expect(content().value).toBe(''));
});

test('someone else signing in does not see what was typed', async () => {
  server['/email/asks'] = [401, {}];
  await open();
  await readEmail();
  server['/auth/login'] = [200, { token: token(), username: 'priya' }];

  await signIn();

  await waitFor(() => expect(content().value).toBe(''));
});

test('a token saved inside the stored user by an earlier version is taken out', async () => {
  await open();

  expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.USER))).toEqual({ username: 'sam', firstName: 'Sam' });
});

test('a late refusal of an older sign-in does not end a newer one', async () => {
  localStorage.setItem(STORAGE_KEYS.TOKEN, token());
  let refuse;
  fetch.mockImplementationOnce(() => new Promise((resolve) => { refuse = resolve; }));
  const late = apiService.post('/api/v1/auth/logout');
  localStorage.setItem(STORAGE_KEYS.TOKEN, token('-newer'));

  refuse(answer(401, {}));

  await expect(late).rejects.toThrow('Authentication failed');
  expect(localStorage.getItem(STORAGE_KEYS.TOKEN)).toBe(token('-newer'));
});

/* ── Sign-in and sign-up forms ── */

test('an account whose name has other characters can sign in', async () => {
  render(<NotificationProvider><AuthProvider><App /></AuthProvider></NotificationProvider>);
  type('Username or email', 'john.doe');
  type('Password', 'secret-pass');

  await click('Sign In');

  expect(calls('/auth/login')).toHaveLength(1);
});

test('the sign-in box takes an email and sends it without stray spaces', async () => {
  render(<NotificationProvider><AuthProvider><App /></AuthProvider></NotificationProvider>);
  type('Username or email', ' Sam@Example.com ');
  type('Password', 'secret-pass');

  await click('Sign In');

  expect(JSON.parse(calls('/auth/login')[0][1].body))
    .toEqual({ username: 'Sam@Example.com', password: 'secret-pass' });
});

/* ── The first screen ── */

test('the first screen of a restored sign-in does not fade in', async () => {
  await open('/saved');

  expect(document.querySelector('.content-container').style.opacity).toBe('');
});

/* ── Hosting ── */

test('the site\'s content policy allows what the page loads and refuses framing', () => {
  const [{ headers }] = JSON.parse(readFileSync('vercel.json', 'utf8')).headers;
  const policy = headers.find(({ key }) => key === 'Content-Security-Policy').value;
  const page = readFileSync('index.html', 'utf8');

  for (const [, origin] of page.matchAll(/href="(https:\/\/[^/"]+)/g)) expect(policy).toContain(origin);
  // Nothing written straight into the page, which the policy would block.
  expect(page).not.toMatch(/<style|style="|<script(?![^>]*\bsrc=)/);
  expect(policy).toContain("frame-ancestors 'none'");
});
