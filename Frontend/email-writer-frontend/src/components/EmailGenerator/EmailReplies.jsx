import React, { useLayoutEffect, useRef, useState } from 'react';
import { replyService } from '../../services/replyService';
import { useNotification } from '../../hooks/useNotification';
import { copyToClipboard } from '../../utils/helpers';
import LoadingSpinner from '../Common/LoadingSpinner';
import Modal from '../Common/Modal';
import { animate } from '../../utils/motion';

const EmailReplies = ({ replies, originalEmail, onRegenerate, onClear, canRegenerate, loading, deletedIds, canSave }) => {
  const { showSuccess, showError } = useNotification();
  const [savingIndex, setSavingIndex] = useState(null);
  const [savedIds, setSavedIds] = useState({}); // reply index -> id it was saved under
  const [expandedReply, setExpandedReply] = useState(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);

  const list = useRef(null);

  // Each new set of replies arrives card by card.
  useLayoutEffect(() => {
    if (!replies) return undefined;
    return animate((gsap) => gsap.from(list.current.querySelectorAll('.reply-card'),
        { opacity: 0, y: 12, duration: 0.3, stagger: 0.1, clearProps: 'opacity,transform' }));
  }, [replies]);

  const isIndexSaved = (index) => index in savedIds && !deletedIds?.has(savedIds[index]);

  const handleCopySummary = async () => {
    try {
      await copyToClipboard(replies.summary);
      showSuccess('Email summary copied to clipboard!');
    } catch (error) {
      showError('Failed to copy summary to clipboard');
    }
  };

  const openSummaryModal = () => setShowSummaryModal(true);
  const closeSummaryModal = () => setShowSummaryModal(false);

  const truncateText = (text, maxLength = 150) => {
    if (!text || text.length <= maxLength) return text;
    return text.slice(0, maxLength) + '...';
  };

  const handleCopyReply = async (reply, index) => {
    try {
      await copyToClipboard(reply);
      showSuccess(`Reply ${index + 1} copied to clipboard!`);
    } catch (error) {
      showError('Failed to copy reply to clipboard');
    }
  };

  const handleSaveReply = async (reply, index) => {
    // Prevent saving the same reply again
    if (isIndexSaved(index)) {
      showSuccess('This reply is already saved.');
      return;
    }

    setSavingIndex(index);
    try {
      const { id } = await replyService.saveReply({
        emailSubject: originalEmail?.subject || 'Generated Reply',
        emailContent: originalEmail?.emailContent || '',
        tone: originalEmail?.tone || 'professional',
        language: originalEmail?.language || 'en',
        replyText: reply,
        summary: replies.summary
      });

      // Mark this index as saved
      setSavedIds(prev => ({ ...prev, [index]: id }));
      showSuccess(`Reply ${index + 1} saved successfully!`);
    } catch (error) {
      showError('Failed to save reply');
    } finally {
      setSavingIndex(null);
    }
  };

  const handleExpandReply = (reply, index) => setExpandedReply({ reply, index });
  const closeExpandedReply = () => setExpandedReply(null);

  if (!replies) return null;

  return (
      <div className="email-replies" ref={list}>
        {/* Email Summary Section */}
        {replies.summary && (
            <div className="reply-card summary-card fade-in">
              <div className="reply-header">
                <h3 className="reply-number">
                  Email Summary
                </h3>
                <div className="reply-actions">
                  <button
                      onClick={handleCopySummary}
                      className="action-btn"
                      title="Copy summary to clipboard"
                  >
                    Copy
                  </button>
                  {replies.summary && replies.summary.length > 200 && (
                      <button
                          onClick={openSummaryModal}
                          className="action-btn"
                          title="View full summary"
                      >
                        View
                      </button>
                  )}
                </div>
              </div>
              <div className="reply-content">
                <p className="reply-text">
                  {truncateText(replies.summary, 200)}
                </p>
              </div>
              {replies.summary && replies.summary.length > 180 && (
                  <div className="reply-footer">
                    <button
                        onClick={openSummaryModal}
                        className="btn btn-outline btn-small"
                    >
                      Read More
                    </button>
                  </div>
              )}
            </div>
        )}

        {/* Generated Replies Header */}
        <div className="replies-header">
          <div className="replies-title-section">
            <h2 className="replies-title">
              Generated Replies
            </h2>
          </div>

          <div className="replies-actions">
            <button
                onClick={onRegenerate}
                className="btn btn-outline"
                disabled={!canRegenerate || loading}
            >
              {loading ? (
                  <>
                    <LoadingSpinner size="small" />
                    Generating...
                  </>
              ) : (
                  <>
                    Regenerate
                  </>
              )}
            </button>
            <button
                onClick={onClear}
                className="btn btn-secondary"
                disabled={loading}
            >
              Clear
            </button>
          </div>
        </div>

        {/* Reply Cards */}
        <div className="replies-grid">
          {replies.replies && replies.replies.map((reply, index) => {
            const isSaved = isIndexSaved(index);
            return (
                <div key={index} className="reply-card">
                  <div className="reply-header">
                    <h3 className="reply-number">
                      Reply Option {index + 1}
                    </h3>
                    <div className="reply-actions">
                      <button
                          onClick={() => handleCopyReply(reply, index)}
                          className="action-btn"
                          title="Copy to clipboard"
                      >
                        Copy
                      </button>
                      {canSave && (
                        <button
                            onClick={() => handleSaveReply(reply, index)}
                            className={`action-btn ${isSaved ? 'saved' : ''}`}
                            disabled={savingIndex === index}
                            title={isSaved ? 'Already saved' : 'Save reply'}
                        >
                          {savingIndex === index ? 'Saving...' : isSaved ? 'Saved' : 'Save'}
                        </button>
                      )}
                      <button
                          onClick={() => handleExpandReply(reply, index)}
                          className="action-btn"
                          title="View full reply"
                      >
                        View
                      </button>
                    </div>
                  </div>

                  <div className="reply-content">
                    <p className="reply-text">{reply}</p>
                  </div>
                </div>
            );
          })}
        </div>

        {/* Expanded Reply Modal */}
        {expandedReply && (
            <Modal
                isOpen={true}
                onClose={closeExpandedReply}
                title={`Reply Option ${expandedReply.index + 1} - Full View`}
                size="large"
            >
              <div className="expanded-reply">
                <div className="expanded-reply-content">
                  <p className="expanded-reply-text">{expandedReply.reply}</p>
                </div>
                <div className="expanded-reply-actions">
                  <button
                      onClick={() => handleCopyReply(expandedReply.reply, expandedReply.index)}
                      className="btn btn-outline"
                  >
                    Copy to Clipboard
                  </button>
                  {canSave && (
                    <button
                        onClick={() => handleSaveReply(expandedReply.reply, expandedReply.index)}
                        className="btn btn-primary"
                        disabled={savingIndex === expandedReply.index || isIndexSaved(expandedReply.index)}
                    >
                      {savingIndex === expandedReply.index ? (
                          <>
                            <LoadingSpinner size="small" />
                            Saving...
                          </>
                      ) : isIndexSaved(expandedReply.index) ? (
                          <>
                            Saved
                          </>
                      ) : (
                          <>
                            Save Reply
                          </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </Modal>
        )}

        {/* Summary Modal */}
        {showSummaryModal && (
            <Modal
                isOpen={true}
                onClose={closeSummaryModal}
                title="Email Summary - Full View"
                size="large"
            >
              <div className="expanded-reply">
                <div className="expanded-reply-content">
                  <p className="expanded-reply-text">{replies.summary}</p>
                </div>
                <div className="expanded-reply-actions">
                  <button
                      onClick={handleCopySummary}
                      className="btn btn-outline"
                  >
                    Copy to Clipboard
                  </button>
                </div>
              </div>
            </Modal>
        )}
      </div>
  );
};

export default EmailReplies;