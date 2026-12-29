import { useState, useEffect } from 'react';

const THEME_STORAGE_KEY = 'answermark_theme';

export const useTheme = () => {
  const [theme, setTheme] = useState(() => {
    // Get theme from localStorage or default to 'dark', the wine page
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    return savedTheme || 'dark';
  });

  useEffect(() => {
    // Apply theme to document root element
    const root = document.documentElement;

    // Remove any existing theme attribute first
    root.removeAttribute('data-theme');

    // Apply new theme
    root.setAttribute('data-theme', theme);

    // Also apply to body for better coverage
    document.body.setAttribute('data-theme', theme);

    // Save to localStorage
    localStorage.setItem(THEME_STORAGE_KEY, theme);

  }, [theme]);

  const toggleTheme = () => {
    setTheme(prevTheme => prevTheme === 'light' ? 'dark' : 'light');
  };

  return { theme, toggleTheme };
};

