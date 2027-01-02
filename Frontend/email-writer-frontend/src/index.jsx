import React from 'react';
import ReactDOM from 'react-dom/client';
import './theme.css';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { applyTheme, savedTheme } from './hooks/useTheme';

applyTheme(savedTheme()); // before the first screen, so a dark choice does not flash light

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <NotificationProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </NotificationProvider>
  </React.StrictMode>
);