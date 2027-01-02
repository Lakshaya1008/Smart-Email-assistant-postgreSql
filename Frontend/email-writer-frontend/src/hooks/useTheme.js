import { useSyncExternalStore } from 'react';

const THEME_STORAGE_KEY = 'answermark_theme';
// The colour behind a phone's status bar: the ink rail of each theme.
const BAR = { light: '#281923', dark: '#101725' };

export const savedTheme = () => (localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light');

export const applyTheme = (theme) => {
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
};

// One choice for every switch: two can be mounted at once (sign-in and the hidden free trial).
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useTheme = () => {
  const theme = useSyncExternalStore(subscribe, savedTheme);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    localStorage.setItem(THEME_STORAGE_KEY, next);
    applyTheme(next);
    listeners.forEach((listener) => listener());
  };

  return { theme, toggleTheme };
};
