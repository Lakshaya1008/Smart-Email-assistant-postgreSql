import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useNotification } from '../../hooks/useNotification';
import { useTheme } from '../../hooks/useTheme';
import { formatName } from '../../utils/helpers';
import { navigate } from '../../hooks/usePath';
import Modal from '../Common/Modal';
import Logo from '../Common/Logo';

const SCREENS = [
  { id: 'generator', label: 'Generator' },
  { id: 'saved', label: 'Saved Replies' },
  { id: 'statistics', label: 'Statistics' }
];

const Header = ({ currentView, onViewChange }) => {
  const { user, logout } = useAuth();
  const { showSuccess } = useNotification();
  const { theme, toggleTheme } = useTheme();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const menuContainerRef = useRef(null);

  // Close dropdown when clicking outside — previously only worked on mobile
  // via the mobile-overlay div. On desktop, clicking outside had no effect.
  useEffect(() => {
    if (!showUserMenu) return;

    const handleClickOutside = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showUserMenu]);

  const handleLogout = () => {
    logout();
    navigate('/login'); // a chosen sign-out doesn't bring the next person back to this screen
    showSuccess('You have been logged out successfully.');
    setShowUserMenu(false);
  };

  return (
      <header className="header">
        <div className="header-content">
          <div className="header-brand">
            <Logo />
            <span className="brand-title">Answermark</span>
          </div>

          <nav className="header-nav" aria-label="Screens">
            {SCREENS.map((screen) => (
                <button
                    key={screen.id}
                    className="nav-item"
                    aria-current={currentView === screen.id ? 'page' : undefined}
                    onClick={() => onViewChange(screen.id)}
                >
                  {screen.label}
                </button>
            ))}
          </nav>

          <div className="header-user">
            {/* ref attached so the outside-click handler knows the menu boundary */}
            <div className="user-menu-container" ref={menuContainerRef}>
              <button
                  className="user-menu-trigger"
                  onClick={() => setShowUserMenu(!showUserMenu)}
                  aria-expanded={showUserMenu}
                  aria-haspopup="true"
              >
                <div className="user-info">
                <span className="user-name">
                  {formatName(user?.firstName, user?.lastName) || user?.username}
                </span>
                  <span className="user-email">{user?.email}</span>
                </div>
              </button>

              {showUserMenu && (
                  <div className="user-menu-dropdown">
                    <div className="user-menu-header">
                      <div className="user-details">
                        <strong>{formatName(user?.firstName, user?.lastName) || user?.username}</strong>
                        <small>{user?.email}</small>
                      </div>
                    </div>

                    <div className="user-menu-divider"></div>

                    <div className="user-menu-items">
                      <button
                          className="user-menu-item"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleTheme();
                            setTimeout(() => setShowUserMenu(false), 300);
                          }}
                      >
                        {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
                      </button>

                      <button
                          className="user-menu-item"
                          onClick={() => { setShowAbout(true); setShowUserMenu(false); }}
                      >
                        About
                      </button>
                    </div>

                    <div className="user-menu-divider"></div>

                    <div className="user-menu-items">
                      <button className="user-menu-item danger" onClick={handleLogout}>
                        Sign Out
                      </button>
                    </div>
                  </div>
              )}
            </div>
          </div>
        </div>

        {/* About Modal — personal email removed (issue N10: privacy concern on public app) */}
        {showAbout && (
            <Modal
                isOpen={true}
                onClose={() => setShowAbout(false)}
                title="About Answermark"
                size="medium"
            >
              <div className="about-modal">
                <div className="about-header">
                  <h3>Answermark</h3>
                  <p className="about-version">Version 1.0.0</p>
                </div>

                <div className="about-description">
                  <p>See what an email asks, tap your answers and get the reply.</p>
                </div>

                <div className="about-developer">
                  <h4>Developer</h4>
                  <p>Lakshaya Jain</p>
                </div>

                <div className="about-links">
                  <h4>Connect</h4>
                  <div className="link-buttons">
                    <a
                        href="https://github.com/Lakshaya1008"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="about-link"
                    >
                      GitHub
                    </a>

                    <a
                        href="https://www.linkedin.com/in/lakshaya-jain-195075252"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="about-link"
                    >
                      LinkedIn
                    </a>
                  </div>
                </div>
              </div>
            </Modal>
        )}
      </header>
  );
};

export default Header;