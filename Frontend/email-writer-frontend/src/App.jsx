import React, { useState } from 'react';
import { useAuth } from './hooks/useAuth';
import { useNotification } from './hooks/useNotification';

// Components
import Login from './components/Auth/Login';
import Register from './components/Auth/Register';
import Layout from './components/Layout/Layout';
import EmailGenerator from './components/EmailGenerator/EmailGenerator';
import SavedReplies from './components/SavedReplies/SavedReplies';
import Statistics from './components/SavedReplies/Statistics';
import Notification from './components/Common/Notification';
import LoadingSpinner from './components/Common/LoadingSpinner';
import Logo from './components/Common/Logo';

function App() {
  const { user, loading: authLoading } = useAuth();
  const { notification } = useNotification();
  const [currentView, setCurrentView] = useState('generator');
  const [showLogin, setShowLogin] = useState(true);
  // So the generator can offer "save" again for a reply deleted under Saved Replies.
  const [deletedIds, setDeletedIds] = useState(new Set());

  if (authLoading) {
    return (
        <div className="app-loading">
          <LoadingSpinner size="large" />
          <p>Loading Answermark...</p>
        </div>
    );
  }

  if (!user) {
    return (
        <div className="App">
          <div className="auth-container">
            <div className="auth-header">
              <h1><Logo size={44} />Answermark</h1>
              <p>See what an email asks, tap your answers and get the reply.</p>
            </div>

            <figure className="example">
              <figcaption>An example</figcaption>
              <p>Hi Sam, <span className="mark mark-0 done">can you move our demo to Friday?</span></p>
              <p className="example-answer">You tap <strong>Yes, Friday</strong>. The reply says: “Friday works for the demo.”</p>
            </figure>

            <div className="auth-toggle">
              <button
                  className={showLogin ? 'active' : ''}
                  onClick={() => setShowLogin(true)}
              >
                Login
              </button>
              <button
                  className={!showLogin ? 'active' : ''}
                  onClick={() => setShowLogin(false)}
              >
                Register
              </button>
            </div>

            <div className="auth-form">
              {showLogin ? <Login /> : <Register />}
            </div>
          </div>

          {notification && <Notification {...notification} />}
        </div>
    );
  }

  const renderOtherView = () => {
    switch (currentView) {
      case 'saved':
        return (
            <SavedReplies
                onReplyDeleted={(id) => setDeletedIds(prev => new Set([...prev, id]))}
                onViewChange={setCurrentView}
            />
        );
      case 'statistics':
        return <Statistics />;
      default:
        return null;
    }
  };

  return (
      <div className="App">
        <Layout currentView={currentView} onViewChange={setCurrentView}>
          {/* Stays mounted, so generated replies survive a visit to another screen. */}
          <div hidden={currentView !== 'generator'}>
            <EmailGenerator deletedIds={deletedIds} />
          </div>
          {renderOtherView()}
        </Layout>

        {notification && <Notification {...notification} />}
      </div>
  );
}

export default App;