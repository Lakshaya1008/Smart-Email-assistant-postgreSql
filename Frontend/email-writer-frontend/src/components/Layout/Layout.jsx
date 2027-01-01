import React from 'react';
import Header from './Header';

const Layout = ({ currentView, onViewChange, children }) => (
  <div className="layout">
    <Header currentView={currentView} onViewChange={onViewChange} />

    <div className="layout-body">
      <main className="content-container">
        {children}
      </main>

      <footer className="main-footer">
        <span>Answermark, designed and developed by Lakshaya Jain</span>
        <a href="https://github.com/Lakshaya1008" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a href="https://www.linkedin.com/in/lakshaya-jain-195075252" target="_blank" rel="noopener noreferrer">LinkedIn</a>
      </footer>
    </div>
  </div>
);

export default Layout;
