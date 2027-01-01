import React, { useEffect, useState } from 'react';
import { useAuth } from './hooks/useAuth';
import { useNotification } from './hooks/useNotification';
import { navigate, usePath } from './hooks/usePath';
import { useScreenFade } from './hooks/useScreenFade';

// Components
import Login from './components/Auth/Login';
import Register from './components/Auth/Register';
import ForgotPassword from './components/Auth/ForgotPassword';
import NewPassword from './components/Auth/NewPassword';
import Layout from './components/Layout/Layout';
import EmailGenerator from './components/EmailGenerator/EmailGenerator';
import GuestTrial from './components/EmailGenerator/GuestTrial';
import SavedReplies from './components/SavedReplies/SavedReplies';
import Statistics from './components/SavedReplies/Statistics';
import Notification from './components/Common/Notification';
import LoadingSpinner from './components/Common/LoadingSpinner';
import Logo from './components/Common/Logo';
import ThemeToggle from './components/Common/ThemeToggle';

// Each screen's address. The first group needs a sign-in, the second is only for signed-out visitors.
const SIGNED_IN = { '/home': 'generator', '/saved': 'saved', '/statistics': 'statistics' };
const SIGNED_OUT = ['/login', '/register', '/forgot-password', '/try'];
const pathOf = (view) => Object.keys(SIGNED_IN).find((path) => SIGNED_IN[path] === view);

// The link in the reset mail ends in #reset=<token>.
const tokenInAddress = () => new URLSearchParams(window.location.hash.slice(1)).get('reset');

function App() {
  const { user, loading: authLoading, forgetSignIn, sessionEnded } = useAuth();
  const { notification } = useNotification();
  // So the generator can offer "save" again for a reply deleted under Saved Replies.
  const [deletedIds, setDeletedIds] = useState(new Set());
  const [resetToken, setResetToken] = useState(tokenInAddress);
  // Once opened, the free trial stays mounted until a sign-in, so its answers survive a look at another screen.
  const [trying, setTrying] = useState(false);
  const path = usePath();
  // The screen a signed-out visitor asked for, to open after sign-in.
  const from = SIGNED_IN[path] ? path : window.history.state?.from;
  let page = path;
  if (user && !SIGNED_IN[path]) page = SIGNED_IN[from] ? from : '/home';
  if (!user && !SIGNED_OUT.includes(path)) page = '/login';
  useScreenFade(authLoading ? null : resetToken ? 'new-password' : page);
  const tryOpen = !user && (trying || page === '/try');
  if (!authLoading && tryOpen !== trying) setTrying(tryOpen);

  useEffect(() => {
    // Take the token out of the address bar and history, also when a link is pasted into an open tab.
    const takeToken = () => {
      const token = tokenInAddress();
      if (!token) return;
      setResetToken(token);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };
    takeToken();
    window.addEventListener('hashchange', takeToken);
    return () => window.removeEventListener('hashchange', takeToken);
  }, []);

  // Put the address of the screen being shown in the address bar. A reset link is left alone.
  useEffect(() => {
    if (authLoading || resetToken || page === window.location.pathname) return;
    navigate(page, { replace: true, state: user ? null : { from } });
  }, [authLoading, resetToken, path, page]);

  if (authLoading) {
    return (
        <div className="app-loading">
          <LoadingSpinner size="large" />
          <p>Loading Answermark...</p>
        </div>
    );
  }

  // The ink cover beside (on a phone, above) every signed-out form.
  const brand = (example) => (
      <div className="auth-header">
        <ThemeToggle />
        <h1><Logo size={44} />Answermark</h1>
        <p className="tagline">See what an email asks, tap your answers and get the reply.</p>
        {example && (
            <figure className="example">
              <figcaption>An example</figcaption>
              <p>Hi Sam, <span className="mark mark-0 done">can you move our demo to Friday?</span></p>
              <p className="example-answer">You tap <strong>Yes, Friday</strong>. The reply says: “Friday works for the demo.”</p>
            </figure>
        )}
      </div>
  );

  const passwordScreen = (children) => (
      <div className="App">
        <div className="auth-container">
          {brand(false)}
          {children}
        </div>
      </div>
  );

  // Comes first: a reset link works even where someone is still signed in.
  if (resetToken) {
    return passwordScreen(
        <NewPassword
            key={resetToken}
            token={resetToken}
            onSaved={forgetSignIn}
            onDone={() => { setResetToken(null); navigate('/login', { replace: true }); }}
            onAskAgain={() => { forgetSignIn(); setResetToken(null); navigate('/forgot-password', { replace: true }); }}
        />
    );
  }

  // Moving between the signed-out screens keeps the screen to open after sign-in.
  const go = (to) => navigate(to, { state: { from } });

  if (!user) {
    const showLogin = page !== '/register';
    return (
        <div className="App">
          {trying && (
              <div hidden={page !== '/try'}>
                <GuestTrial onSignIn={() => go('/login')} onRegister={() => go('/register')} />
              </div>
          )}

          {page === '/forgot-password' && (
              <div className="auth-container">
                {brand(false)}
                <ForgotPassword onBack={() => go('/login')} />
              </div>
          )}

          {(page === '/login' || page === '/register') && (
              <div className="auth-container">
                {brand(true)}

                <div className="auth-panel">
                  {sessionEnded && (
                      <p className="session-ended" role="status">Your sign-in ended. Sign in again to carry on.</p>
                  )}

                  {/* Not offered to someone whose sign-in just ended: they have an account, and a draft in it. */}
                  {!sessionEnded && (
                      <button type="button" className="btn btn-secondary btn-full-width btn-large try-free"
                              onClick={() => go('/try')}>
                        Try it free, no account
                      </button>
                  )}

                  <div className="auth-toggle">
                    <button
                        className={showLogin ? 'active' : ''}
                        onClick={() => go('/login')}
                    >
                      Login
                    </button>
                    <button
                        className={!showLogin ? 'active' : ''}
                        onClick={() => go('/register')}
                    >
                      Register
                    </button>
                  </div>

                  <div className="auth-form">
                    {showLogin ? <Login onForgot={() => go('/forgot-password')} /> : <Register />}
                  </div>
                </div>
              </div>
          )}

          {notification && <Notification key={notification.id} {...notification} />}
        </div>
    );
  }

  const currentView = SIGNED_IN[page];
  const showView = (view) => navigate(pathOf(view));

  const renderOtherView = () => {
    switch (currentView) {
      case 'saved':
        return (
            <SavedReplies
                onReplyDeleted={(id) => setDeletedIds(prev => new Set([...prev, id]))}
                onViewChange={showView}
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
        <Layout currentView={currentView} onViewChange={showView}>
          {/* Stays mounted, so generated replies survive a visit to another screen. */}
          <div hidden={currentView !== 'generator'}>
            <EmailGenerator deletedIds={deletedIds} />
          </div>
          {renderOtherView()}
        </Layout>

        {notification && <Notification key={notification.id} {...notification} />}
      </div>
  );
}

export default App;