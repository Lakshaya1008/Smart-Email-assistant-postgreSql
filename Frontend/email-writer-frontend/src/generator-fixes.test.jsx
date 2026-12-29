import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import App from './App';
import { NotificationProvider } from './context/NotificationContext';
import { emailService } from './services/emailService';

vi.mock('./hooks/useAuth', () => ({
  useAuth: () => ({ user: { username: 'sam' }, loading: false, logout: () => {} })
}));
vi.mock('./services/replyService', () => ({
  replyService: { getReplyStatistics: vi.fn(async () => ({ totalReplies: 0 })) }
}));
vi.mock('./services/emailService', () => ({
  emailService: { generateReplies: vi.fn(), regenerateReplies: vi.fn() }
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const submit = async (notes) => {
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type('Email Subject', 'Report');
  type(/Email Content/, 'Can you send the report?');
  if (notes !== undefined) type(/What should the reply say/, notes);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Generate Replies/ })));
};

const show = () => render(<NotificationProvider><App /></NotificationProvider>);

test('what the reply should say is sent along with the email', async () => {
  emailService.generateReplies.mockResolvedValue({ summary: 's', replies: ['a', 'b', 'c'] });
  show();

  await submit('  Friday works  ');

  expect(emailService.generateReplies).toHaveBeenLastCalledWith(
    expect.objectContaining({ replyNotes: 'Friday works' }));
});

test('a failed generation stays on screen until it is closed', async () => {
  vi.useFakeTimers();
  emailService.generateReplies.mockRejectedValue(new Error('The AI is busy right now.'));
  show();
  await submit();

  act(() => { vi.advanceTimersByTime(10 * 60 * 1000); });
  expect(screen.getByText('The AI is busy right now.').closest('.notification').className).toContain('visible');

  fireEvent.click(screen.getByRole('button', { name: 'Close notification' }));
  act(() => { vi.advanceTimersByTime(300); });
  expect(screen.queryByText('The AI is busy right now.')).toBeNull();
});

test('regenerate sends the form as it is now', async () => {
  const answer = { summary: 's', replies: ['a', 'b', 'c'] };
  emailService.generateReplies.mockResolvedValue(answer);
  emailService.regenerateReplies.mockResolvedValue(answer);
  show();
  await submit();

  fireEvent.change(screen.getByLabelText(/What should the reply say/), { target: { value: ' Friday works ' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Regenerate/ })));

  expect(emailService.regenerateReplies).toHaveBeenLastCalledWith(
    expect.objectContaining({ subject: 'Report', replyNotes: 'Friday works' }));
});

test('regenerate asks for the email again once the form is cleared', async () => {
  emailService.generateReplies.mockResolvedValue({ summary: 's', replies: ['a', 'b', 'c'] });
  emailService.regenerateReplies.mockClear();
  show();
  await submit();

  fireEvent.click(screen.getAllByRole('button', { name: /^\s*Clear$/ })[0]); // the form's own Clear
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Regenerate/ })));

  expect(emailService.regenerateReplies).not.toHaveBeenCalled();
  expect(screen.getByText('Email subject is required')).toBeTruthy();
});
