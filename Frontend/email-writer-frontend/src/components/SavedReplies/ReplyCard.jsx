import React, { useState } from 'react';
import { formatDateTime, truncateText, copyToClipboard } from '../../utils/helpers';
import { useNotification } from '../../hooks/useNotification';
import Modal from '../Common/Modal';

const ReplyCard = ({ reply, onToggleFavorite, onDelete }) => {
  const { showSuccess, showError } = useNotification();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showFullReply, setShowFullReply] = useState(false);
  const [actionLoading, setActionLoading] = useState({
    favorite: false,
    delete: false
  });

  const handleCopyReply = async () => {
    try {
      await copyToClipboard(reply.replyText);
      showSuccess('Reply copied to clipboard!');
    } catch (error) {
      showError('Failed to copy reply');
    }
  };

  const handleToggleFavorite = async () => {
    setActionLoading(prev => ({ ...prev, favorite: true }));
    try {
      await onToggleFavorite(reply.id);
    } finally {
      setActionLoading(prev => ({ ...prev, favorite: false }));
    }
  };

  const handleDelete = async () => {
    setActionLoading(prev => ({ ...prev, delete: true }));
    try {
      await onDelete(reply.id);
    } catch (error) {
      // Error toast is shown by the parent (SavedReplies.handleDeleteReply)
    } finally {
      // Moved from try to finally — modal now closes whether delete
      // succeeds or fails, preventing the modal + error toast overlap.
      setShowDeleteConfirm(false);
      setActionLoading(prev => ({ ...prev, delete: false }));
    }
  };

  return (
      <>
        <div className="reply-card">
          <div className="reply-card-header">
            <div className="reply-meta">
              <h3 className="reply-subject">
                {reply.emailSubject || 'Untitled Reply'}
              </h3>
              <div className="reply-details">
              <span className="reply-date">
                {formatDateTime(reply.createdAt)}
              </span>
                {reply.tone && (
                    <span className="reply-tone">
                      {reply.tone}
                </span>
                )}
              </div>
            </div>

            <div className="reply-actions">
              <button
                  onClick={handleToggleFavorite}
                  className={`action-btn ${reply.isFavorite ? 'favorited' : ''}`}
                  disabled={actionLoading.favorite}
                  title={reply.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              >
                {actionLoading.favorite ? '...' : reply.isFavorite ? 'Unfavorite' : 'Favorite'}
              </button>

              <button
                  onClick={handleCopyReply}
                  className="action-btn"
                  title="Copy to clipboard"
              >
                Copy
              </button>

              <button
                  onClick={() => setShowFullReply(true)}
                  className="action-btn"
                  title="View full reply"
              >
                View
              </button>

              <button
                  onClick={() => setShowDeleteConfirm(true)}
                  className="action-btn danger"
                  title="Delete reply"
              >
                Delete
              </button>
            </div>
          </div>

          <div className="reply-card-content">
            {reply.summary && (
                <div className="reply-summary">
                  <span>{truncateText(reply.summary, 100)}</span>
                </div>
            )}

            <div className="reply-text">
              <p>{truncateText(reply.replyText, 200)}</p>
            </div>
          </div>

          {reply.isFavorite && (
              <div className="reply-card-footer">
                <div className="favorite-indicator">
                  <span>Favorite</span>
                </div>
              </div>
          )}
        </div>

        {/* Full Reply Modal */}
        {showFullReply && (
            <Modal
                isOpen={true}
                onClose={() => setShowFullReply(false)}
                title={reply.emailSubject || 'Reply Details'}
                size="large"
            >
              <div className="full-reply-modal">
                <div className="full-reply-meta">
                  <div className="meta-grid">
                    <div className="meta-item">
                      <label>Created:</label>
                      <span>{formatDateTime(reply.createdAt)}</span>
                    </div>
                    {reply.tone && (
                        <div className="meta-item">
                          <label>Tone:</label>
                          <span className="tone-badge">{reply.tone}</span>
                        </div>
                    )}
                  </div>
                </div>

                {reply.summary && (
                    <div className="full-reply-summary">
                      <h4>Summary</h4>
                      <p>{reply.summary}</p>
                    </div>
                )}

                <div className="full-reply-content">
                  <h4>Reply Content</h4>
                  <div className="reply-text-full">
                    <p>{reply.replyText}</p>
                  </div>
                </div>

                <div className="full-reply-actions">
                  <button onClick={handleCopyReply} className="btn btn-outline">
                    Copy to Clipboard
                  </button>

                  <button
                      onClick={handleToggleFavorite}
                      className={`btn ${reply.isFavorite ? 'btn-secondary' : 'btn-primary'}`}
                      disabled={actionLoading.favorite}
                  >
                    {actionLoading.favorite ? (
                        <>
                          Updating...
                        </>
                    ) : (
                        <>
                          {reply.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                        </>
                    )}
                  </button>
                </div>
              </div>
            </Modal>
        )}

        {/* Delete Confirmation Modal */}
        {showDeleteConfirm && (
            <Modal
                isOpen={true}
                onClose={() => setShowDeleteConfirm(false)}
                title="Delete Reply"
                size="small"
            >
              <div className="delete-confirm-modal">

                <div className="confirm-content">
                  <h3>Delete this reply?</h3>
                  <p>
                    This action cannot be undone. The reply will be permanently removed
                    from your saved replies.
                  </p>
                </div>

                <div className="confirm-actions">
                  <button
                      onClick={() => setShowDeleteConfirm(false)}
                      className="btn btn-secondary"
                      disabled={actionLoading.delete}
                  >
                    Cancel
                  </button>

                  <button
                      onClick={handleDelete}
                      className="btn btn-danger"
                      disabled={actionLoading.delete}
                  >
                    {actionLoading.delete ? (
                        <>
                          Deleting...
                        </>
                    ) : (
                        <>
                          Delete Reply
                        </>
                    )}
                  </button>
                </div>
              </div>
            </Modal>
        )}
      </>
  );
};

export default ReplyCard;