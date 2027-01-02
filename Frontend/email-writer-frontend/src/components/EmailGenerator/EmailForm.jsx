import React, { useImperativeHandle, useState, useEffect } from 'react';
import { EMAIL_TONES, LANGUAGE_OPTIONS } from '../../utils/constants';
import { rateLimiter } from '../../utils/rateLimiter';
import { keptDraft, keepDraft } from '../../utils/draft';

const EMPTY = { subject: '', emailContent: '', replyNotes: '', tone: 'professional', language: 'en' };

const EmailForm = ({ ref, onFindAsks, onGenerate, onReturn, loading }) => {
  const [formData, setFormData] = useState(() => keptDraft() ?? EMPTY);
  const [errors, setErrors] = useState({});
  const [rateLimitStatus, setRateLimitStatus] = useState(null);

  useEffect(() => {
    keepDraft(formData);
  }, [formData]);

  // Lift the block once its wait is over, so the button does not stay disabled.
  useEffect(() => {
    if (!rateLimitStatus || rateLimitStatus.canProceed) return undefined;
    const { reasons, timeUntilReset } = rateLimitStatus;
    const seconds = reasons.dailyLimitReached ? timeUntilReset.daily * 3600 : timeUntilReset.minute;
    const timer = setTimeout(() => setRateLimitStatus(null), Math.ceil(seconds) * 1000);
    return () => clearTimeout(timer);
  }, [rateLimitStatus]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
    // Rate limiter check removed from here — it was being called on every
    // single keystroke (issue #35). canMakeRequest() iterates arrays, filters
    // by date, and estimates tokens — unnecessary work + re-render on every
    // character. Now called only on submit where it actually matters.
  };

  const validateForm = () => {
    const newErrors = {};

    if (!formData.subject.trim()) {
      newErrors.subject = 'Email subject is required';
    }

    if (!formData.emailContent.trim()) {
      newErrors.emailContent = 'Email content is required';
    } else if (formData.emailContent.trim().length < 10) {
      newErrors.emailContent = 'Email content should be at least 10 characters';
    } else if (formData.emailContent.trim().length > 2000) {
      newErrors.emailContent = 'Email content too long (max 2000 characters)';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const currentRequest = () => ({
    subject:      formData.subject.trim(),
    emailContent: formData.emailContent.trim(),
    replyNotes:   formData.replyNotes.trim(),
    tone:         formData.tone,
    language:     formData.language
  });

  const send = (action) => {
    if (!validateForm()) return 'Check the email form, then try again.';

    // Rate limit check happens once here at submit time — correct placement
    const canRequest = rateLimiter.canMakeRequest(formData.emailContent, formData.subject);
    setRateLimitStatus(canRequest);
    if (!canRequest.canProceed) return warningFor(canRequest)?.message;

    rateLimiter.recordRequest(formData.emailContent, formData.subject);
    action(currentRequest());
    return null;
  };

  // Regenerate asks for the form as it is now. Null means something is missing, and the form says what.
  useImperativeHandle(ref, () => ({
    read: () => (validateForm() ? currentRequest() : null),
    generate: () => send(onGenerate)
  }));

  const handleSubmit = (e) => {
    e.preventDefault();
    // Going back to an email already read sends nothing, so it uses none of the limit.
    if (validateForm() && onReturn?.(currentRequest())) return;
    send(onFindAsks);
  };

  const handleClear = () => {
    setFormData(EMPTY);
    setErrors({});
    setRateLimitStatus(null);
  };

  const warningFor = (status) => {
    if (!status || status.canProceed) return null;
    const { reasons, timeUntilReset } = status;
    if (reasons.dailyLimitReached) {
      return { type: 'error', message: `Daily API limit reached (200 requests). Resets in ${timeUntilReset.daily} hours.` };
    }
    if (reasons.rateLimited) {
      return { type: 'warning', message: `Rate limit reached (8 requests per minute). Please wait ${Math.ceil(timeUntilReset.minute)} seconds.` };
    }
    if (reasons.tokenLimitReached) {
      return { type: 'warning', message: `Token limit reached. Please shorten your email content or wait ${Math.ceil(timeUntilReset.minute)} seconds.` };
    }
    return null;
  };

  const warning = warningFor(rateLimitStatus);
  const canSubmit = !loading && (!rateLimitStatus || rateLimitStatus.canProceed);

  return (
      <div className="email-form-container">
        <div className="form-header">
          <h2 className="form-title">
            The email you got
          </h2>
          <p className="form-description">
            Paste it in. Answermark marks each thing it asks, and your answers write the reply.
          </p>
        </div>

        {warning && (
            <div className={`rate-limit-warning ${warning.type}`}>
              <span>{warning.message}</span>
            </div>
        )}

        <form onSubmit={handleSubmit} className="email-form">
          <div className="sheet">
            <div className="form-group">
              <label htmlFor="subject" className="form-label">Email Subject</label>
              <input
                  type="text"
                  id="subject"
                  name="subject"
                  value={formData.subject}
                  onChange={handleChange}
                  className={`form-input ${errors.subject ? 'error' : ''}`}
                  placeholder="e.g., Meeting Request, Project Update, Follow-up..."
                  disabled={loading}
                  maxLength="100"
              />
              {errors.subject && <div className="form-error">{errors.subject}</div>}
            </div>

            <div className="form-group">
              <label htmlFor="emailContent" className="form-label">
                Email Content
                <span className="char-counter">{formData.emailContent.length}/2000 characters</span>
              </label>
              <textarea
                  id="emailContent"
                  name="emailContent"
                  value={formData.emailContent}
                  onChange={handleChange}
                  className={`form-input form-textarea ${errors.emailContent ? 'error' : ''}`}
                  placeholder="Paste the original email content here..."
                  rows="6"
                  disabled={loading}
                  maxLength="2000"
              />
              {errors.emailContent && <div className="form-error">{errors.emailContent}</div>}
              <div className="form-hint">
                Keep content under 2000 characters
              </div>
            </div>
          </div>

          <div className="brief">

            <div className="form-group">
              <label htmlFor="replyNotes" className="form-label">What should the reply say? (optional)</label>
              <textarea
                  id="replyNotes"
                  name="replyNotes"
                  value={formData.replyNotes}
                  onChange={handleChange}
                  className="form-input form-textarea"
                  placeholder="e.g. Friday works. The report is not ready yet."
                  rows="3"
                  disabled={loading}
                  maxLength="1000"
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="tone" className="form-label">Reply Tone</label>
                <select id="tone" name="tone" value={formData.tone} onChange={handleChange}
                        className="form-select" disabled={loading}>
                  {EMAIL_TONES.map(tone => (
                      <option key={tone.value} value={tone.value}>{tone.label}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="language" className="form-label">Language</label>
                <select id="language" name="language" value={formData.language} onChange={handleChange}
                        className="form-select" disabled={loading}>
                  {LANGUAGE_OPTIONS.map(lang => (
                      <option key={lang.value} value={lang.value}>{lang.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-actions">
              <button type="button" onClick={handleClear} className="btn btn-secondary" disabled={loading}>
                Clear
              </button>

              <button type="button" onClick={() => send(onGenerate)} className="btn btn-secondary" disabled={!canSubmit}>
                Generate Replies
              </button>

              <button
                  type="submit"
                  className="btn btn-primary btn-large"
                  disabled={!canSubmit}
                  title={!canSubmit && rateLimitStatus ? warning?.message : ''}
              >
                Show what it asks
              </button>
            </div>
          </div>
        </form>
      </div>
  );
};

export default EmailForm;