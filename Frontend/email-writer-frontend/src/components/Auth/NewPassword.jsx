import React, { useState } from 'react';
import { authService } from '../../services/authService';
import { validatePassword } from '../../utils/helpers';
import { useSlowRequest } from '../../hooks/useSlowRequest';
import LoadingSpinner from '../Common/LoadingSpinner';

const PasswordField = ({ id, label, value, onChange, disabled }) => {
  const [shown, setShown] = useState(false);
  return (
    <div className="form-group">
      <label htmlFor={id} className="form-label">{label}</label>
      <div className="password-input-wrapper">
        <input
          type={shown ? 'text' : 'password'}
          id={id}
          className="form-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          autoComplete="new-password"
        />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setShown(!shown)}
          aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        >
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  );
};

const NewPassword = ({ token, onSaved, onDone, onAskAgain }) => {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState(null); // 'saved' or 'dead-link'
  const { loading, slow, run } = useSlowRequest();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validatePassword(password)) {
      setError('Password must be at least 6 characters long');
      return;
    }
    if (password !== repeat) {
      setError('Passwords do not match');
      return;
    }
    setError('');
    try {
      await run(() => authService.resetPassword(token, password));
      setOutcome('saved');
      onSaved();
    } catch (failure) {
      if (failure.code === 'invalid_link') {
        setOutcome('dead-link');
      } else {
        setError(failure.message);
      }
    }
  };

  if (outcome === 'saved') {
    return (
      <div className="auth-form">
        <p role="status">Password changed. Sign in with your new password.</p>
        <button type="button" className="btn btn-primary btn-full-width btn-large" onClick={onDone}>
          Back to sign in
        </button>
      </div>
    );
  }

  if (outcome === 'dead-link') {
    return (
      <div className="auth-form">
        <p role="alert">This link has expired or was already used.</p>
        <button type="button" className="btn btn-primary btn-full-width btn-large" onClick={onAskAgain}>
          Send a new link
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="auth-form">
      <h2 className="form-title">New password</h2>
      <PasswordField id="new-password" label="New password" value={password} onChange={setPassword} disabled={loading} />
      <PasswordField id="repeat-password" label="Repeat password" value={repeat} onChange={setRepeat} disabled={loading} />
      {error && <div className="form-error" role="alert">{error}</div>}

      {slow && (
        <div className="cold-start-message">
          <span>Waking up the server… After a quiet spell this can take a few minutes.</span>
        </div>
      )}

      <button type="submit" className="btn btn-primary btn-full-width btn-large" disabled={loading}>
        {loading ? <><LoadingSpinner size="small" />Saving...</> : 'Save new password'}
      </button>
    </form>
  );
};

export default NewPassword;
