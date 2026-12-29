import React, { useState } from 'react';
import { authService } from '../../services/authService';
import { validateEmail } from '../../utils/helpers';
import { useSlowRequest } from '../../hooks/useSlowRequest';
import LoadingSpinner from '../Common/LoadingSpinner';

const ForgotPassword = ({ onBack }) => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const { loading, slow, run } = useSlowRequest();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateEmail(email.trim())) {
      setError('Please enter a valid email address');
      return;
    }
    setError('');
    try {
      await run(() => authService.forgotPassword(email.trim()));
      setSent(true);
    } catch (failure) {
      setError(failure.message);
    }
  };

  if (sent) {
    return (
      <div className="auth-form">
        <h2 className="form-title">Check your email</h2>
        <p role="status">If an account uses that email, a link is on its way. It lasts 30 minutes. Check spam too.</p>
        <div className="link-buttons">
          <button type="button" className="btn btn-primary" onClick={onBack}>Back to sign in</button>
          <button type="button" className="btn btn-link" onClick={() => setSent(false)}>Try another email</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="auth-form" noValidate>
      <h2 className="form-title">Reset your password</h2>
      <p>Enter the email you registered with.</p>
      <div className="form-group">
        <label htmlFor="reset-email" className="form-label">Email Address</label>
        <input
          type="email"
          id="reset-email"
          className={`form-input ${error ? 'error' : ''}`}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={loading}
          autoComplete="email"
        />
        {error && <div className="form-error" role="alert">{error}</div>}
      </div>

      {slow && (
        <div className="cold-start-message">
          <span>Waking up the server… After a quiet spell this can take a few minutes.</span>
        </div>
      )}

      <button type="submit" className="btn btn-primary btn-full-width btn-large" disabled={loading}>
        {loading ? <><LoadingSpinner size="small" />Sending...</> : 'Send reset link'}
      </button>
      <button type="button" className="btn btn-link btn-full-width" onClick={onBack}>Back to sign in</button>
    </form>
  );
};

export default ForgotPassword;
