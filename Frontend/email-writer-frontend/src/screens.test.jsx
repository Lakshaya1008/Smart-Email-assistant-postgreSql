import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import SavedReplies from './components/SavedReplies/SavedReplies';
import EmailForm from './components/EmailGenerator/EmailForm';
import { replyService } from './services/replyService';
import { copyToClipboard } from './utils/helpers';

vi.mock('./services/replyService', () => ({
  replyService: { getReplyHistory: vi.fn(), getFavoriteReplies: vi.fn(), searchReplies: vi.fn() }
}));
vi.mock('./hooks/useNotification', () => {
  const notify = { showError: () => {}, showSuccess: () => {} };
  return { useNotification: () => notify };
});

const reply = { id: 1, emailSubject: 'Hi', replyText: 'Hello', tone: 'casual', createdAt: '2026-01-01T00:00:00' };

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const pickTone = async () => {
  // The server answers a filtered list with `total`, not `totalElements`.
  replyService.getReplyHistory.mockImplementation(async (params) => params.tone
    ? { content: [reply], total: 1, filtered: true }
    : { content: [reply, { ...reply, id: 2 }], totalElements: 2, totalPages: 1 });
  render(<SavedReplies />);
  await screen.findByText('2 replies');
  fireEvent.change(screen.getByDisplayValue('All tones'), { target: { value: 'casual' } });
};

test('a filtered list counts its replies', async () => {
  await pickTone();

  expect(await screen.findByText('1 reply')).toBeTruthy();
});

test('clearing the filters loads the full list again', async () => {
  await pickTone();
  await waitFor(() => expect(replyService.getReplyHistory).toHaveBeenLastCalledWith(
    expect.objectContaining({ tone: 'casual' })));

  fireEvent.click(screen.getByText('Clear Filters'));

  await waitFor(() => expect(replyService.getReplyHistory).toHaveBeenLastCalledWith({ page: 0, size: 20 }));
  expect(await screen.findByText('2 replies')).toBeTruthy();
});

test('the Generate button comes back once the limit has passed', () => {
  vi.useFakeTimers();
  const onGenerate = vi.fn();
  render(<EmailForm onGenerate={onGenerate} loading={false} />);
  fireEvent.change(screen.getByLabelText('Email Subject'), { target: { value: 'Meeting' } });
  fireEvent.change(screen.getByLabelText(/Email Content/), { target: { value: 'Can we meet tomorrow?' } });
  const button = screen.getByRole('button', { name: /Generate Replies/ });

  for (let i = 0; i < 9; i++) fireEvent.click(button);
  expect(onGenerate).toHaveBeenCalledTimes(8);
  expect(button.disabled).toBe(true);

  act(() => { vi.advanceTimersByTime(61000); });

  expect(button.disabled).toBe(false);
});

test('copying reports a failure when nothing was copied', async () => {
  Object.assign(navigator, { clipboard: { writeText: () => Promise.reject(new Error('blocked')) } });
  document.execCommand = () => false;

  await expect(copyToClipboard('text')).rejects.toThrow();
});
