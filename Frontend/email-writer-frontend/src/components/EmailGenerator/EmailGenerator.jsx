import React, { useRef, useState } from 'react';
import EmailForm from './EmailForm';
import EmailReplies from './EmailReplies';
import { emailService } from '../../services/emailService';
import { useNotification } from '../../hooks/useNotification';
import LoadingSpinner from '../Common/LoadingSpinner';
import './EmailGenerator.css';

const EmailGenerator = ({ onReplyGenerated, deletedIds }) => {
  const { showError, showSuccess } = useNotification();
  const [loading, setLoading] = useState(false);
  const [replies, setReplies] = useState(null);
  const [lastRequest, setLastRequest] = useState(null);
  const [coldStart, setColdStart] = useState(false);
  const formRef = useRef(null);

  const handleGenerateReplies = async (emailData) => {
    setLoading(true);
    setColdStart(false);

    const coldStartTimer = setTimeout(() => setColdStart(true), 7000);

    try {
      const response = await emailService.generateReplies(emailData);
      setReplies(response);
      setLastRequest(emailData);
      showSuccess('Email replies generated successfully!');
      if (onReplyGenerated) onReplyGenerated();
    } catch (error) {
      showError(error.message, 0); // stays until closed
      setReplies(null);
    } finally {
      clearTimeout(coldStartTimer);
      setLoading(false);
      setColdStart(false);
    }
  };

  const handleRegenerateReplies = async () => {
    if (!lastRequest) return;
    const request = formRef.current.read();
    if (!request) {
      showError('Check the email form above, then regenerate.');
      return;
    }

    setLoading(true);
    setColdStart(false);

    // Cold start timer was missing here — regenerate could hang 15-30s on
    // Render free tier with no explanation shown to the user (issue N4).
    const coldStartTimer = setTimeout(() => setColdStart(true), 7000);

    try {
      const response = await emailService.regenerateReplies(request);
      setReplies(response);
      setLastRequest(request); // saving a reply records the email it answers
      showSuccess('New reply variations generated!');
      if (onReplyGenerated) onReplyGenerated();
    } catch (error) {
      showError(error.message, 0);
    } finally {
      clearTimeout(coldStartTimer);
      setLoading(false);
      setColdStart(false);
    }
  };

  const handleClearReplies = () => {
    setReplies(null);
    setLastRequest(null);
  };

  return (
      <div className="email-generator">
        <div className="generator-header">
          <h1 className="generator-title">
            <i className="fas fa-magic"></i>
            Email Generator
          </h1>
          <p className="generator-description">
            Generate AI-powered email replies with different tones and styles.
            Simply paste the original email and let our AI create professional responses for you.
          </p>
        </div>

        <div className="generator-content">
          <div className="generator-form-section">
            <EmailForm ref={formRef} onGenerate={handleGenerateReplies} loading={loading} />
          </div>

          {loading && (
              <div className="generator-loading">
                <LoadingSpinner size="large" text="Generating email replies..." />
                <p className="loading-message">
                  Our AI is crafting personalized responses for you. This may take a few moments.
                </p>
                {coldStart && (
                    <div className="cold-start-message">
                      <i className="fas fa-clock"></i>
                      <span>Still working. After a quiet spell the server can take a few minutes to wake up.</span>
                    </div>
                )}
              </div>
          )}

          {replies && !loading && (
              <div className="generator-results-section">
                <EmailReplies
                    replies={replies}
                    originalEmail={lastRequest}
                    onRegenerate={handleRegenerateReplies}
                    onClear={handleClearReplies}
                    canRegenerate={!!lastRequest}
                    loading={loading}
                    onReplySaved={onReplyGenerated}
                    deletedIds={deletedIds}
                />
              </div>
          )}

          {!replies && !loading && (
              <div className="generator-placeholder">
                <div className="placeholder-content">
                  <i className="fas fa-envelope-open-text placeholder-icon"></i>
                  <h3>Ready to Generate Email Replies</h3>
                  <p>
                    Fill out the form above to get started. Our AI will analyze the email content
                    and generate multiple professional reply options for you to choose from.
                  </p>
                  <div className="placeholder-features">
                    <div className="feature-item">
                      <i className="fas fa-check-circle"></i>
                      <span>Multiple reply variations</span>
                    </div>
                    <div className="feature-item">
                      <i className="fas fa-check-circle"></i>
                      <span>Customizable tone and style</span>
                    </div>
                    <div className="feature-item">
                      <i className="fas fa-check-circle"></i>
                      <span>Multi-language support</span>
                    </div>
                    <div className="feature-item">
                      <i className="fas fa-check-circle"></i>
                      <span>Save your favorites</span>
                    </div>
                  </div>
                </div>
              </div>
          )}
        </div>
      </div>
  );
};

export default EmailGenerator;