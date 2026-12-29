import React from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import App from './App';
import SavedReplies from './components/SavedReplies/SavedReplies';
import EmailForm from './components/EmailGenerator/EmailForm';
import { replyService } from './services/replyService';
import { apiService } from './services/api';
import { formatDate, formatDateTime, getRelativeTime } from './utils/helpers';

// A clock away from UTC, so that time zone mistakes show up.
process.env.TZ = 'Asia/Kolkata';
const india = expect.stringMatching(/^Asia\/(Kolkata|Calcutta)$/);

const auth = vi.hoisted(() => ({ user: null }));
vi.mock('./hooks/useAuth', () => ({
  useAuth: () => ({ user: auth.user, loading: false, logout: () => {}, login: () => {}, register: () => {} })
}));
vi.mock('./services/replyService', () => ({
  replyService: {
    getReplyHistory: vi.fn(), getFavoriteReplies: vi.fn(), searchReplies: vi.fn(),
    deleteReply: vi.fn(), getReplyStatistics: vi.fn(), saveReply: vi.fn(), toggleFavorite: vi.fn()
  }
}));
vi.mock('./services/emailService', () => ({
  emailService: { generateReplies: vi.fn(async () => ({ summary: 'About a meeting', replies: ['See you at ten', 'Two', 'Three'] })) }
}));
vi.mock('./hooks/useNotification', () => {
  const notify = { showError: () => {}, showSuccess: () => {}, notification: null };
  return { useNotification: () => notify };
});

const reply = (id) => ({ id, emailSubject: `Subject ${id}`, replyText: 'Hello', tone: 'casual', createdAt: '2026-01-01T00:00:00' });
const page = (ids, more = {}) => ({ content: ids.map(reply), totalElements: ids.length, totalPages: 1, currentPage: 0, ...more });
const type = (field, value) => fireEvent.change(field, { target: { value } });
const dateFields = () => document.querySelectorAll('input[type="date"]');
const searchBox = () => screen.getByPlaceholderText('Search replies...');

beforeEach(() => {
  auth.user = { username: 'sam' };
  replyService.getReplyHistory.mockReset().mockResolvedValue(page([1, 2]));
  replyService.getFavoriteReplies.mockReset().mockResolvedValue({ favorites: [], total: 0 });
  replyService.searchReplies.mockReset().mockResolvedValue({ results: [reply(1)], total: 1 });
  replyService.deleteReply.mockReset().mockResolvedValue({});
  replyService.getReplyStatistics.mockReset().mockResolvedValue({ totalReplies: 2 });
  replyService.saveReply.mockReset().mockResolvedValue({ id: 1 });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('times from the server are shown in local time', () => {
  expect(formatDateTime('2026-12-28T10:00:00.123456')).toContain('03:30 PM');
  expect(formatDateTime('2026-12-28T10:00:00Z')).toContain('03:30 PM');
  expect(formatDate('2026-12-27T20:00:00')).toBe('Dec 28, 2026');

  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-28T10:05:00Z'));
  expect(getRelativeTime('2026-12-28T10:00:00')).toBe('5 minutes ago');
});

test('the date filter tells the server the time zone', async () => {
  render(<SavedReplies />);
  await screen.findByText('2 replies');

  type(dateFields()[0], '2026-03-10');

  await waitFor(() => expect(replyService.getReplyHistory).toHaveBeenLastCalledWith(
    expect.objectContaining({ fromDate: '2026-03-10', zone: india })));
});

test('search follows the date and favourites filters', async () => {
  render(<SavedReplies />);
  await screen.findByText('2 replies');
  type(dateFields()[1], '2026-03-10');
  type(searchBox(), 'invoice');

  await waitFor(() => expect(replyService.searchReplies).toHaveBeenLastCalledWith(
    'invoice', expect.objectContaining({ toDate: '2026-03-10', zone: india })));

  fireEvent.click(screen.getByRole('checkbox'));

  await waitFor(() => expect(replyService.searchReplies).toHaveBeenLastCalledWith(
    'invoice', expect.objectContaining({ toDate: '2026-03-10', favorite: true })));
  expect(screen.getByText('Search Results for "invoice"')).toBeTruthy();
});

test('changing a filter while searching keeps the search', async () => {
  render(<SavedReplies />);
  await screen.findByText('2 replies');
  type(searchBox(), 'invoice');
  await screen.findByText('Search Results for "invoice"');

  type(screen.getByDisplayValue('All tones'), 'casual');

  await waitFor(() => expect(replyService.searchReplies).toHaveBeenLastCalledWith(
    'invoice', expect.objectContaining({ tone: 'casual' })));
  expect(screen.getByText('Search Results for "invoice"')).toBeTruthy();
  expect(await screen.findByText('1 reply')).toBeTruthy();
});

test('a failed search says so and can be retried', async () => {
  replyService.searchReplies.mockRejectedValueOnce(new Error('Server is down'));
  render(<SavedReplies />);
  await screen.findByText('2 replies');
  type(searchBox(), 'invoice');

  expect(await screen.findByText('Server is down')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }));

  expect(await screen.findByText('Subject 1')).toBeTruthy();
});

test('a slow old search does not replace the newer one', async () => {
  let answerFirst;
  replyService.searchReplies
    .mockImplementationOnce(() => new Promise((resolve) => { answerFirst = resolve; }))
    .mockResolvedValue({ results: [reply(7)], total: 1 });
  render(<SavedReplies />);
  await screen.findByText('2 replies');
  type(searchBox(), 'in');
  await waitFor(() => expect(replyService.searchReplies).toHaveBeenCalledTimes(1));
  type(searchBox(), 'invoice');
  await screen.findByText('Subject 7');

  await act(async () => answerFirst({ results: [reply(9)], total: 1 }));

  expect(screen.queryByText('Subject 9')).toBeNull();
  expect(screen.getByText('Subject 7')).toBeTruthy();
});

const deleteFirst = () => {
  fireEvent.click(screen.getAllByTitle('Delete reply')[0]);
  fireEvent.click(screen.getByRole('button', { name: /Delete Reply/ }));
};

test('the count updates after a delete', async () => {
  replyService.getReplyHistory.mockResolvedValueOnce(page([1, 2])).mockResolvedValue(page([2]));
  render(<SavedReplies />);
  await screen.findByText('2 replies');

  deleteFirst();

  expect(await screen.findByText('1 reply')).toBeTruthy();
});

test('deleting the only reply of a last page goes back a page', async () => {
  let deleted = false;
  replyService.deleteReply.mockImplementation(async () => { deleted = true; });
  replyService.getReplyHistory.mockImplementation(async ({ page: number }) => {
    if (number === 0) return page([1], { totalElements: deleted ? 1 : 2, totalPages: deleted ? 1 : 2 });
    return page(deleted ? [] : [2], { totalElements: deleted ? 1 : 2, totalPages: deleted ? 1 : 2, currentPage: 1 });
  });
  render(<SavedReplies />);
  fireEvent.click(await screen.findByRole('button', { name: /Next/ }));
  await screen.findByText('Subject 2');

  deleteFirst();

  expect(await screen.findByText('Subject 1')).toBeTruthy();
});

test('a list that fails to load says so and can be retried', async () => {
  replyService.getReplyHistory.mockRejectedValueOnce(new Error('Server is down'));
  render(<SavedReplies />);

  expect(await screen.findByText('Server is down')).toBeTruthy();
  expect(screen.queryByText('No Saved Replies')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }));

  expect(await screen.findByText('2 replies')).toBeTruthy();
});

const goTo = (name) => fireEvent.click(screen.getAllByRole('button', { name })[0]);

const generate = async () => {
  type(screen.getByLabelText('Email Subject'), 'Meeting');
  type(screen.getByLabelText(/Email Content/), 'Can we meet tomorrow?');
  fireEvent.click(screen.getByRole('button', { name: /Generate Replies/ }));
  await screen.findByText('See you at ten');
};

test('generated replies are kept when you switch screens', async () => {
  render(<App />);
  await generate();

  goTo(/Saved Replies/);
  await screen.findByText('2 replies');
  goTo(/Email Generator|Generator/);

  expect(screen.getByText('See you at ten')).toBeTruthy();
});

test('generated replies are cleared on sign-out', async () => {
  const view = render(<App />);
  await generate();

  auth.user = null;
  view.rerender(<App />);
  auth.user = { username: 'alex' };
  view.rerender(<App />);

  expect(screen.queryByText('See you at ten')).toBeNull();
});

test('the Generate button stays off for a full minute', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-28T12:00:55Z'));
  render(<EmailForm onGenerate={() => {}} loading={false} />);
  type(screen.getByLabelText('Email Subject'), 'Meeting');
  type(screen.getByLabelText(/Email Content/), 'Can we meet tomorrow?');
  const button = screen.getByRole('button', { name: /Generate Replies/ });
  for (let i = 0; i < 9; i++) fireEvent.click(button);
  expect(button.disabled).toBe(true);

  act(() => { vi.advanceTimersByTime(30000); });
  expect(button.disabled).toBe(true);

  act(() => { vi.advanceTimersByTime(31000); });
  expect(button.disabled).toBe(false);
});

test('the website waits long enough for a sleeping server', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', (url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }));
  let failure = null;
  apiService.post('/slow').catch((error) => { failure = error.message; });

  await act(() => vi.advanceTimersByTimeAsync(230000));
  expect(failure).toBeNull();

  await act(() => vi.advanceTimersByTimeAsync(11000));
  expect(failure).toBe('Request timeout. Please try again.');
});

test('search and export send the filters and the time zone', async () => {
  const { replyService: real } = await vi.importActual('./services/replyService');
  const get = vi.spyOn(apiService, 'get').mockResolvedValue({});
  const download = vi.spyOn(apiService, 'download').mockResolvedValue();

  await real.searchReplies('invoice', { tone: 'casual', favorite: true });
  await real.exportReplies();

  expect(get).toHaveBeenCalledWith('/api/v1/replies/search', { q: 'invoice', tone: 'casual', favorite: true });
  expect(download.mock.calls[0][0]).toMatch(/\/export\?zone=Asia%2F(Kolkata|Calcutta)$/);
});

test('favourites only follows the tone and date filters', async () => {
  render(<SavedReplies />);
  await screen.findByText('2 replies');
  fireEvent.click(screen.getByRole('checkbox'));
  type(screen.getByDisplayValue('All tones'), 'casual');
  type(dateFields()[0], '2026-03-10');

  await waitFor(() => expect(replyService.getReplyHistory).toHaveBeenLastCalledWith(
    expect.objectContaining({ favorite: true, tone: 'casual', fromDate: '2026-03-10', zone: india })));
  expect(screen.getByText('Favorite Replies')).toBeTruthy();
});

test('a saved reply that is deleted can be saved again', async () => {
  render(<App />);
  await generate();
  fireEvent.click(screen.getAllByTitle('Save reply')[0]);
  await screen.findByTitle('Already saved');

  goTo(/Saved Replies/);
  await screen.findByText('2 replies');
  deleteFirst();
  await waitFor(() => expect(replyService.deleteReply).toHaveBeenCalled());
  goTo(/Email Generator|Generator/);

  await waitFor(() => expect(screen.queryByTitle('Already saved')).toBeNull());
  expect(screen.getAllByTitle('Save reply')).toHaveLength(3);
});

test('a reply removed from favourites leaves the favourites list', async () => {
  replyService.getReplyHistory.mockResolvedValue(page([1, 2].map((id) => id), { content: [1, 2].map((id) => ({ ...reply(id), isFavorite: true })) }));
  replyService.toggleFavorite.mockResolvedValue({ isFavorite: false, message: 'Removed' });
  render(<SavedReplies />);
  await screen.findByText('2 replies');
  fireEvent.click(screen.getByRole('checkbox'));
  await screen.findByText('Favorite Replies');
  await screen.findByText('2 replies');

  replyService.getReplyHistory.mockResolvedValue({ content: [{ ...reply(2), isFavorite: true }], total: 1 });
  fireEvent.click(screen.getAllByTitle('Remove from favorites')[0]);

  expect(await screen.findByText('1 reply')).toBeTruthy();
  expect(screen.queryByText('Subject 1')).toBeNull();
});

test('a filter that matches nothing does not say nothing was saved', async () => {
  render(<SavedReplies />);
  await screen.findByText('2 replies');
  replyService.getReplyHistory.mockResolvedValue({ content: [], total: 0 });

  type(screen.getByDisplayValue('All tones'), 'casual');
  expect(await screen.findByText('No saved replies match these filters')).toBeTruthy();

  fireEvent.click(screen.getByRole('checkbox'));
  expect(await screen.findByText('No favorites match these filters')).toBeTruthy();
});

test('the export file is named with the local date', async () => {
  const { replyService: real } = await vi.importActual('./services/replyService');
  const download = vi.spyOn(apiService, 'download').mockResolvedValue();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-28T20:00:00Z')); // already the 29th in India

  await real.exportReplies();

  expect(download.mock.calls[0][1]).toBe('saved_replies_2026-12-29.csv');
});
