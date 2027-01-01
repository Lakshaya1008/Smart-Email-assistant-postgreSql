import { API_BASE_URL } from '../utils/constants';
import { currentToken, currentUserId, endLocalSession, needsToken, renewSession } from './session';

// Told when this tab's sign-in is over, so the screens can change without reloading the page.
let sessionEnded = () => {};
export const onSessionEnded = (listener) => { sessionEnded = listener; };

// A server that has been idle takes about 140 seconds to wake, and a busy AI can add up to 100 more.
const WAIT_MS = 240000;

class ApiService {
  constructor() {
    this.baseURL = API_BASE_URL;
  }

  // Create request headers
  getHeaders(includeAuth = true) {
    const headers = {
      'Content-Type': 'application/json',
    };

    if (includeAuth) {
      const token = currentToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    return headers;
  }

  // Gets a new access token, and ends this tab's sign-in if the server will not give one.
  async renew() {
    let outcome;
    try {
      outcome = await renewSession();
    } catch {
      throw new Error("Couldn't reach the server. Please try again.");
    }
    if (outcome === 'renewed') return;
    if (outcome !== 'gone' && currentUserId() !== null) {
      endLocalSession();
      sessionEnded(outcome);
    }
    throw new Error('Authentication failed. Please login again.');
  }

  // Sends a request with the access token. A refused token is renewed once and the request sent again:
  // a request refused for its token has not been acted on.
  async request(url, init, includeAuth) {
    if (includeAuth && needsToken()) await this.renew();

    const send = async () => {
      const headers = this.getHeaders(includeAuth);
      return { headers, response: await fetch(url, { ...init, headers }) };
    };
    const userId = currentUserId();
    const first = await send();
    const used = first.headers.Authorization;
    if (first.response.status !== 401 || !used || currentUserId() !== userId) return first.response;

    // Another request may have renewed it while this one was out.
    if (this.getHeaders().Authorization === used) await this.renew();
    return (await send()).response;
  }

  // Handle API responses
  async handleResponse(response) {
    if (response.status === 401) {
      throw new Error("That didn't go through. Please try again.");
    }

    const contentType = response.headers.get('Content-Type');
    let data;

    if (contentType && contentType.includes('application/json')) {
      data = await response.json();
    } else {
      data = await response.text();
    }

    if (!response.ok) {
      const error = new Error(data.message || data.reason || 'An error occurred');
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  }

  // GET request with AbortController timeout
  async get(endpoint, params = {}, options = {}) {
    const controller = new AbortController();
    const timeout = options.timeout || WAIT_MS;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const url = new URL(endpoint, this.baseURL || window.location.origin);

      Object.entries(params).forEach(([key, value]) => {
        if (value !== null && value !== undefined && value !== '') {
          url.searchParams.append(key, value);
        }
      });

      const response = await this.request(url.toString(), {
        method: 'GET',
        signal: controller.signal,
      }, options.includeAuth !== false);

      clearTimeout(timeoutId);
      return this.handleResponse(response);
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        throw new Error('Request timeout. Please try again.');
      }
      throw error;
    }
  }

  // POST request with AbortController timeout
  async post(endpoint, data = {}, options = {}) {
    const controller = new AbortController();
    const timeout = options.timeout || WAIT_MS;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await this.request(`${this.baseURL}${endpoint}`, {
        method: 'POST',
        body: JSON.stringify(data),
        signal: controller.signal,
        credentials: options.credentials, // for the calls that set or use a cookie: sign-in and the free trial
      }, options.includeAuth !== false);

      clearTimeout(timeoutId);
      return this.handleResponse(response);
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        throw new Error('Request timeout. Please try again.');
      }
      throw error;
    }
  }

  // PUT request with AbortController timeout
  async put(endpoint, data = {}, options = {}) {
    const controller = new AbortController();
    const timeout = options.timeout || WAIT_MS;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await this.request(`${this.baseURL}${endpoint}`, {
        method: 'PUT',
        body: JSON.stringify(data),
        signal: controller.signal,
      }, options.includeAuth !== false);

      clearTimeout(timeoutId);
      return this.handleResponse(response);
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        throw new Error('Request timeout. Please try again.');
      }
      throw error;
    }
  }

  // DELETE request with AbortController timeout
  async delete(endpoint, options = {}) {
    const controller = new AbortController();
    const timeout = options.timeout || WAIT_MS;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await this.request(`${this.baseURL}${endpoint}`, {
        method: 'DELETE',
        signal: controller.signal,
      }, options.includeAuth !== false);

      clearTimeout(timeoutId);
      return this.handleResponse(response);
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        throw new Error('Request timeout. Please try again.');
      }
      throw error;
    }
  }

  // Download file (used by replyService.exportReplies)
  async download(endpoint, filename, options = {}) {
    const response = await this.request(`${this.baseURL}${endpoint}`, { method: 'GET' },
      options.includeAuth !== false);

    if (!response.ok) {
      throw new Error('Download failed');
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  }
}

export const apiService = new ApiService();