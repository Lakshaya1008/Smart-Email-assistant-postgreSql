import React from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import App from './App';
import { NotificationProvider } from './context/NotificationContext';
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

const EMAIL = 'Can you move the demo to Friday? Could you send the price list?';
const option = (label, sentence) => ({ label, sentence });
const found = {
  summary: 'Priya wants a new day and the prices.',
  greeting: 'Hi Priya,',
  signoff: 'Thanks,',
  asks: [
    { question: 'Move the demo?', start: 0, end: 32,
      options: [option('Yes', 'Friday works.'), option('No', 'Friday does not work.')] },
    { question: 'Send the price list?', start: 33, end: 63,
      options: [option('Today', 'I will send it today.'), option('Not yet', 'I cannot share it yet.')] }
  ]
};

beforeEach(() => {
  localStorage.clear();
  emailService.findAsks.mockReset().mockResolvedValue(found);
  emailService.generateReplies.mockReset().mockResolvedValue({ summary: 's', replies: ['One', 'Two', 'Three'] });
  replyService.saveReply.mockReset().mockResolvedValue({ id: 7 });
});

afterEach(() => cleanup());

const type = (field, value) => fireEvent.change(field, { target: { value } });
const click = async (name) => act(async () => fireEvent.click(screen.getByRole('button', { name })));
const reply = () => screen.getByLabelText('Your reply');

const readEmail = async () => {
  render(<NotificationProvider><App /></NotificationProvider>);
  type(screen.getByLabelText('Email Subject'), 'Friday');
  type(screen.getByLabelText(/Email Content/), EMAIL);
  await click('Show what it asks');
};

test('the asks are marked in the email and counted', async () => {
  await readEmail();

  expect(emailService.findAsks).toHaveBeenLastCalledWith(
    expect.objectContaining({ subject: 'Friday', emailContent: EMAIL, tone: 'professional', language: 'en' }));
  const marks = [...document.querySelectorAll('.letter a')].map((mark) => mark.textContent);
  expect(marks).toEqual(['Can you move the demo to Friday?', 'Could you send the price list?']);
  expect(document.querySelector('.letter-body').textContent).toBe(EMAIL);
  expect(screen.getByRole('heading', { name: '2 things to answer' })).toBeTruthy();
});

test('each tapped answer writes its part of the reply', async () => {
  await readEmail();
  expect(reply().value).toBe('');
  expect(screen.getByText('2 still to answer')).toBeTruthy();

  await click('Not yet');
  await click('Yes');

  expect(reply().value).toBe('Hi Priya,\n\nFriday works. I cannot share it yet.\n\nThanks,\nSam');
  expect(screen.getByText('All answered')).toBeTruthy();

  await click('Yes'); // tapped again, the answer comes back out
  expect(reply().value).toBe('Hi Priya,\n\nI cannot share it yet.\n\nThanks,\nSam');
});

test('words typed by hand are not overwritten by a tap', async () => {
  await readEmail();
  await click('Yes');
  type(reply(), 'My own words');

  await click('Today');
  expect(reply().value).toBe('My own words');

  await click('Rewrite from my answers');
  expect(reply().value).toBe('Hi Priya,\n\nFriday works. I will send it today.\n\nThanks,\nSam');
});

test('the reply on screen is what gets saved, once', async () => {
  await readEmail();
  expect(screen.getByRole('button', { name: 'Save reply' }).disabled).toBe(true);
  await click('Yes');
  await click('Save reply');

  expect(replyService.saveReply).toHaveBeenLastCalledWith({
    emailSubject: 'Friday', emailContent: EMAIL, tone: 'professional', language: 'en',
    replyText: 'Hi Priya,\n\nFriday works.\n\nThanks,\nSam', summary: found.summary
  });
  expect(screen.getByRole('button', { name: 'Saved' }).disabled).toBe(true);

  await click('Today'); // a changed reply can be saved again
  expect(screen.getByRole('button', { name: 'Save reply' }).disabled).toBe(false);
});

test('an email that asks nothing offers ready replies', async () => {
  emailService.findAsks.mockResolvedValue({ ...found, asks: [] });
  await readEmail();

  expect(screen.getByText('This email does not ask you anything directly.')).toBeTruthy();
  await click('Generate Replies');

  expect(emailService.generateReplies).toHaveBeenLastCalledWith(
    expect.objectContaining({ subject: 'Friday', emailContent: EMAIL }));
  expect(screen.getByText('One')).toBeTruthy();
});

test('going back keeps the email that was typed', async () => {
  await readEmail();
  await click('Change the email');

  expect(screen.getByLabelText(/Email Content/).value).toBe(EMAIL);
  expect(screen.queryByLabelText('Your reply')).toBeNull();
});

test('a failed reading says why and keeps the form', async () => {
  emailService.findAsks.mockRejectedValue(new Error('The AI is busy right now.'));
  await readEmail();

  expect(screen.getByText('The AI is busy right now.')).toBeTruthy();
  expect(screen.getByLabelText(/Email Content/).value).toBe(EMAIL);
});
