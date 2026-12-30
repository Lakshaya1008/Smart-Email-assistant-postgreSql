import React from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import App from './App';
import { NotificationProvider } from './context/NotificationContext';
import { useNotification } from './hooks/useNotification';
import Notification from './components/Common/Notification';
import { emailService } from './services/emailService';
import { replyService } from './services/replyService';

vi.mock('./hooks/useAuth', () => ({
  useAuth: () => ({ user: { username: 'sam', firstName: 'Sam' }, loading: false, logout: () => {} })
}));
vi.mock('./services/replyService', () => ({
  replyService: { saveReply: vi.fn(), getReplyHistory: vi.fn(), deleteReply: vi.fn() }
}));
vi.mock('./services/emailService', () => ({
  emailService: { findAsks: vi.fn(), generateReplies: vi.fn(), regenerateReplies: vi.fn() }
}));

const option = (label, sentence) => ({ label, sentence });
const found = {
  summary: 'Two questions.',
  greeting: 'Hi Priya,',
  signoff: 'Thanks,',
  asks: [
    { question: 'Move the demo?', options: [option('Yes', 'Friday works.'), option('No', 'Friday does not work.')] },
    // The same words as the greeting: the glow must find the sentence by position, not by search.
    { question: 'Say hello?', options: [option('Greet', 'Hi Priya,'), option('Skip', 'No greeting.')] }
  ]
};

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/home');
  emailService.findAsks.mockReset().mockResolvedValue(found);
  emailService.generateReplies.mockReset().mockResolvedValue({ summary: 's', replies: ['One', 'Two', 'Three'] });
  replyService.getReplyHistory.mockReset().mockResolvedValue({ content: [], totalElements: 0, totalPages: 0 });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete window.matchMedia;
});

const click = async (name) => act(async () => fireEvent.click(screen.getByRole('button', { name })));
const glowing = () => document.querySelector('.glow-layer mark');

const open = () => {
  render(<React.StrictMode><NotificationProvider><App /></NotificationProvider></React.StrictMode>);
  fireEvent.change(screen.getByLabelText('Email Subject'), { target: { value: 'Friday' } });
  fireEvent.change(screen.getByLabelText(/Email Content/), { target: { value: 'Can you move the demo to Friday?' } });
};

const lessMotion = () => { window.matchMedia = () => ({ matches: true }); };

test('the words an answer adds glow in that ask\'s colour', async () => {
  open();
  await click('Show what it asks');
  await click('Yes');
  expect(glowing().textContent).toBe('Friday works.');
  expect(glowing().className).toBe('mark-0');

  await click('Greet');
  expect(glowing().textContent).toBe('Hi Priya,');
  expect(glowing().className).toBe('mark-1');
  const before = glowing().previousSibling.textContent;
  expect(before).toBe('Hi Priya,\n\nFriday works. ');

  await click('Greet'); // taken out again: nothing was added
  expect(glowing()).toBeNull();
});

test('nothing glows over a reply that was typed by hand', async () => {
  open();
  await click('Show what it asks');
  await click('Yes');
  fireEvent.change(screen.getByLabelText('Your reply'), { target: { value: 'My own words' } });
  expect(glowing()).toBeNull();

  await click('Greet');
  expect(glowing()).toBeNull();
});

test('placeholder lines show while replies are written, not while the email is read', async () => {
  let answer;
  emailService.findAsks.mockReturnValue(new Promise(() => {}));
  emailService.generateReplies.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  open();
  await click(/Generate Replies/);
  expect(document.querySelectorAll('.placeholders .reply-card')).toHaveLength(3);

  await act(async () => answer({ summary: 's', replies: ['One', 'Two', 'Three'] }));
  expect(document.querySelector('.placeholders')).toBeNull();

  cleanup();
  open();
  await click('Show what it asks');
  expect(screen.getByText('Reading the email...')).toBeTruthy();
  expect(document.querySelector('.placeholders')).toBeNull();
});

test('reply cards end up fully visible', async () => {
  open();
  await click(/Generate Replies/);

  await waitFor(() => {
    const cards = [...document.querySelectorAll('.email-replies .reply-card')];
    expect(cards).toHaveLength(4);
    cards.forEach((card) => expect(card.style.opacity).toBe(''));
  }, { timeout: 3000 });
});

test('another screen fades in and is left fully visible', async () => {
  open();
  const content = () => document.querySelector('.content-container');
  expect(content().style.opacity).toBe(''); // the first screen does not fade

  await click('Saved Replies');
  expect(Number(content().style.opacity)).toBeLessThan(1);
  expect(content().style.opacity).not.toBe('');
  await waitFor(() => expect(content().style.opacity).toBe(''), { timeout: 3000 });
});

test('with less motion asked for, nothing is animated', async () => {
  lessMotion();
  open();
  await click(/Generate Replies/);
  document.querySelectorAll('.reply-card').forEach((card) => expect(card.getAttribute('style')).toBeNull());
  expect(document.querySelector('.notification').getAttribute('style')).toBeNull();

  await click('Show what it asks');
  await click('Yes');
  expect(glowing()).toBeNull();

  await click('Saved Replies');
  expect(document.querySelector('.content-container').getAttribute('style')).toBeNull();
});

const Messages = () => {
  const { notification, showError } = useNotification();
  return (
    <>
      <button onClick={() => showError('First', 0)}>first</button>
      <button onClick={() => showError('Second', 0)}>second</button>
      {notification && <Notification key={notification.id} {...notification} />}
    </>
  );
};

test('closing a message does not take the next one with it', () => {
  vi.useFakeTimers();
  render(<NotificationProvider><Messages /></NotificationProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'first' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close notification' }));
  act(() => { vi.advanceTimersByTime(100); });
  fireEvent.click(screen.getByRole('button', { name: 'second' }));
  act(() => { vi.advanceTimersByTime(1000); });

  expect(screen.getByText('Second').closest('.notification').className).toContain('visible');
});

test('a timed message starts fading before it is removed', async () => {
  vi.useFakeTimers();
  open();
  await click(/Generate Replies/);
  const popup = () => document.querySelector('.notification');
  expect(popup().className).toContain('visible');
  act(() => { vi.advanceTimersByTime(4750); });
  expect(popup().className).toContain('leaving');
  act(() => { vi.advanceTimersByTime(300); });
  expect(popup()).toBeNull();
});
