import React from 'react';
import { useTheme } from '../../hooks/useTheme';

// For the signed-out screens. After sign-in the same switch is in the header menu.
const ThemeToggle = () => {
  const { theme, toggleTheme } = useTheme();
  return (
    <button type="button" className="btn btn-small theme-toggle" onClick={toggleTheme}>
      {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
    </button>
  );
};

export default ThemeToggle;
