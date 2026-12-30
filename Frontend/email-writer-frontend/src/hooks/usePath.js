import { useSyncExternalStore } from 'react';

// The screens have flat, fixed addresses, so the browser's own history is all the routing needed.
const listeners = new Set();

const subscribe = (listener) => {
  listeners.add(listener);
  window.addEventListener('popstate', listener); // Back and Forward
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
};

export const navigate = (path, { replace = false, state = null } = {}) => {
  // Choosing the screen already shown must not add a step for Back.
  if (!replace && path === window.location.pathname) return;
  window.history[replace ? 'replaceState' : 'pushState'](state, '', path);
  listeners.forEach((listener) => listener());
};

export const usePath = () =>
  useSyncExternalStore(subscribe, () => window.location.pathname.replace(/\/+$/, '') || '/');
