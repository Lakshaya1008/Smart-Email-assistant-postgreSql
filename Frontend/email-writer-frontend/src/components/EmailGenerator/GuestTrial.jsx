import React, { useState } from 'react';
import EmailGenerator from './EmailGenerator';
import Logo from '../Common/Logo';
import ThemeToggle from '../Common/ThemeToggle';
import { startGuestDraft } from '../../utils/draft';

// The app's main screen for someone without an account.
const GuestTrial = ({ onSignIn, onRegister }) => {
  useState(startGuestDraft); // once, before the form reads the kept draft

  return (
      <main className="content-container">
        <div className="guest-bar">
          <div className="header-brand">
            <Logo />
            <span className="brand-title">Answermark</span>
          </div>
          <div className="guest-bar-actions">
            <ThemeToggle />
            <button type="button" className="btn btn-secondary" onClick={onSignIn}>Sign In</button>
          </div>
        </div>
        <p className="guest-note">2 free tries without an account. Nothing you do here is saved.</p>
        <EmailGenerator guest={{ onSignIn, onRegister }} />
      </main>
  );
};

export default GuestTrial;
