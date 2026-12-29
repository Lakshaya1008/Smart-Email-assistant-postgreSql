import React, { useState, useEffect, useRef, useCallback } from 'react';
import { replyService } from '../../services/replyService';
import { useNotification } from '../../hooks/useNotification';
import { viewerTimeZone } from '../../utils/helpers';
import SearchBar from './SearchBar';
import FilterPanel from './FilterPanel';
import ReplyCard from './ReplyCard';
import LoadingSpinner from '../Common/LoadingSpinner';
import './SavedReplies.css';

const SavedReplies = ({ onReplyUpdated, onReplyDeleted, onViewChange }) => {
  const { showError, showSuccess } = useNotification();
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exportLoading, setExportLoading] = useState(false);
  const [coldStart, setColdStart] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState({
    tone: '',
    fromDate: '',
    toDate: '',
    showFavoritesOnly: false
  });
  const [currentView, setCurrentView] = useState('all');
  const [pagination, setPagination] = useState({
    currentPage: 0,
    totalPages: 0,
    totalElements: 0,
    size: 20
  });

  const [loadError, setLoadError] = useState('');

  // The loader reads the latest filters and search text from these.
  const filtersRef = useRef(filters);
  const queryRef = useRef(searchQuery);
  const pageRef = useRef(0);
  const requestRef = useRef(0);

  // ── Core data loader ───────────────────────────────────────────────────
  // Shows the search, the favorites or the full history, whichever the search box
  // and the filters ask for.
  const loadReplies = useCallback(async (page = 0) => {
    const request = ++requestRef.current; // only the newest answer is shown
    const { tone, fromDate, toDate, showFavoritesOnly } = filtersRef.current;
    const query = queryRef.current.trim();
    const dates = {
      ...(fromDate && { fromDate }),
      ...(toDate && { toDate }),
      ...((fromDate || toDate) && { zone: viewerTimeZone() })
    };
    pageRef.current = page;

    setLoading(true);
    setColdStart(false);
    setLoadError('');
    setCurrentView(query ? 'search' : showFavoritesOnly ? 'favorites' : 'all');

    const coldStartTimer = setTimeout(() => setColdStart(true), 7000);

    try {
      if (query) {
        const response = await replyService.searchReplies(query, {
          ...(tone && { tone }),
          ...dates,
          ...(showFavoritesOnly && { favorite: true })
        });
        if (request !== requestRef.current) return;
        setReplies(response.results || []);
        setPagination(prev => ({ ...prev, totalElements: response.total || 0 }));
      } else {
        const response = await replyService.getReplyHistory({
          page,
          size: 20,
          ...(tone && { tone }),
          ...dates,
          ...(showFavoritesOnly && { favorite: true })
        });
        if (request !== requestRef.current) return;
        setReplies(response.content || []);
        setPagination({
          currentPage: response.currentPage || 0,
          totalPages: response.totalPages || 0,
          totalElements: response.totalElements ?? response.total ?? 0, // filtered lists send `total`
          size: response.size || 20
        });
      }
    } catch (error) {
      if (request !== requestRef.current) return;
      setReplies([]);
      setLoadError(error.message);
    } finally {
      clearTimeout(coldStartTimer);
      if (request === requestRef.current) {
        setLoading(false);
        setColdStart(false);
      }
    }
  }, []);

  // ── Initial load + favorites toggle ───────────────────────────────────
  // Other filter changes load from handleFilterChange.
  useEffect(() => {
    loadReplies(0);
  }, [filters.showFavoritesOnly, loadReplies]);

  // ── Search — waits for a pause in typing ──────────────────────────────
  useEffect(() => {
    queryRef.current = searchQuery;
    if (searchQuery.trim()) {
      const timer = setTimeout(() => loadReplies(0), 500);
      return () => clearTimeout(timer);
    }
    if (currentView === 'search') loadReplies(0);
    return undefined;
  }, [searchQuery]);

  // ── Filter changes ─────────────────────────────────────────────────────
  const handleFilterChange = (newFilters) => {
    const mergedFilters = { ...filtersRef.current, ...newFilters };
    const favoritesToggled = mergedFilters.showFavoritesOnly !== filtersRef.current.showFavoritesOnly;
    filtersRef.current = mergedFilters;
    setFilters(mergedFilters);

    // Switching favorites on or off is handled by the useEffect above.
    if (!favoritesToggled) {
      loadReplies(0);
    }
  };

  // ── Action handlers ───────────────────────────────────────────────────
  const handleToggleFavorite = async (replyId) => {
    try {
      const response = await replyService.toggleFavorite(replyId);
      setReplies(prev => prev.map(reply =>
          reply.id === replyId
              ? { ...reply, isFavorite: response.isFavorite }
              : reply
      ));
      // A reply that is no longer a favorite leaves the favorites list and its count.
      if (filtersRef.current.showFavoritesOnly) loadReplies(pageRef.current);
      if (onReplyUpdated) onReplyUpdated();
      showSuccess(response.message);
    } catch (error) {
      showError(error.message);
    }
  };

  const handleDeleteReply = async (replyId) => {
    try {
      await replyService.deleteReply(replyId);
      if (onReplyDeleted) onReplyDeleted(replyId);
      // Reload, so the count and the pages stay right.
      const emptiedPage = replies.length === 1 && pagination.currentPage > 0;
      loadReplies(emptiedPage ? pagination.currentPage - 1 : pagination.currentPage);
      if (onReplyUpdated) onReplyUpdated();
      showSuccess('Reply deleted successfully');
    } catch (error) {
      showError(error.message);
    }
  };

  const handleExportReplies = async () => {
    if (exportLoading) return; // prevent double-click
    setExportLoading(true);
    try {
      await replyService.exportReplies('csv');
      showSuccess('Replies exported successfully');
    } catch (error) {
      showError(error.message);
    } finally {
      setExportLoading(false);
    }
  };

  const handlePageChange = (page) => {
    if (currentView === 'all') {
      loadReplies(page);
    }
  };

  const getViewTitle = () => {
    switch (currentView) {
      case 'favorites': return 'Favorite Replies';
      case 'search': return `Search Results for "${searchQuery}"`;
      default: return 'All Saved Replies';
    }
  };

  const filtered = Boolean(filters.tone || filters.fromDate || filters.toDate);

  // ── Render ─────────────────────────────────────────────────────────────
  return (
      <div className="saved-replies">
        <div className="saved-replies-header">
          <div className="header-title-section">
            <h1 className="page-title">
              <i className="fas fa-bookmark"></i>
              Saved Replies
            </h1>
            <p className="page-description">
              Manage and search through your saved email replies
            </p>
          </div>

          <div className="header-actions">
            <button
                onClick={handleExportReplies}
                className="btn btn-outline"
                title="Export replies to CSV"
                disabled={exportLoading}
            >
              {exportLoading ? (
                  <>
                    <LoadingSpinner size="small" />
                    Exporting...
                  </>
              ) : (
                  <>
                    <i className="fas fa-download"></i>
                    Export
                  </>
              )}
            </button>
          </div>
        </div>

        <div className="saved-replies-content">
          <div className="replies-sidebar">
            <SearchBar
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search replies..."
            />

            <FilterPanel
                filters={filters}
                onFilterChange={handleFilterChange}
                totalCount={pagination.totalElements}
            />
          </div>

          <div className="replies-main">
            <div className="replies-view-header">
              <div className="view-info">
                <h2 className="view-title">{getViewTitle()}</h2>
                <span className="view-count">
                {loading ? '...' : !loadError && `${pagination.totalElements} ${pagination.totalElements === 1 ? 'reply' : 'replies'}`}
              </span>
              </div>

              {currentView === 'search' && (
                  <button
                      onClick={() => setSearchQuery('')}
                      className="btn btn-ghost btn-small"
                  >
                    <i className="fas fa-times"></i>
                    Clear Search
                  </button>
              )}
            </div>

            {loading ? (
                <div className="replies-loading">
                  <LoadingSpinner size="large" text="Loading saved replies..." />
                  {coldStart && (
                      <div className="cold-start-message">
                        <i className="fas fa-clock"></i>
                        <span>Waking up the server… This may take a few seconds.</span>
                      </div>
                  )}
                </div>
            ) : loadError ? (
                <div className="replies-empty">
                  <div className="empty-state" role="alert">
                    <i className="fas fa-exclamation-triangle empty-icon"></i>
                    <h3>Could not load replies</h3>
                    <p>{loadError}</p>
                    <button className="btn btn-primary" onClick={() => loadReplies(pageRef.current)}>
                      <i className="fas fa-redo"></i>
                      Retry
                    </button>
                  </div>
                </div>
            ) : replies.length > 0 ? (
                <>
                  <div className="replies-grid">
                    {replies.map(reply => (
                        <ReplyCard
                            key={reply.id}
                            reply={reply}
                            onToggleFavorite={handleToggleFavorite}
                            onDelete={handleDeleteReply}
                        />
                    ))}
                  </div>

                  {currentView === 'all' && pagination.totalPages > 1 && (
                      <div className="replies-pagination">
                        <div className="pagination-info">
                          Showing {replies.length} of {pagination.totalElements} replies
                        </div>

                        <div className="pagination-controls">
                          <button
                              onClick={() => handlePageChange(pagination.currentPage - 1)}
                              disabled={pagination.currentPage === 0}
                              className="btn btn-ghost btn-small"
                          >
                            <i className="fas fa-chevron-left"></i>
                            Previous
                          </button>

                          <span className="pagination-current">
                      Page {pagination.currentPage + 1} of {pagination.totalPages}
                    </span>

                          <button
                              onClick={() => handlePageChange(pagination.currentPage + 1)}
                              disabled={pagination.currentPage >= pagination.totalPages - 1}
                              className="btn btn-ghost btn-small"
                          >
                            Next
                            <i className="fas fa-chevron-right"></i>
                          </button>
                        </div>
                      </div>
                  )}
                </>
            ) : (
                <div className="replies-empty">
                  <div className="empty-state">
                    <i className="fas fa-bookmark empty-icon"></i>
                    <h3>{filtered && currentView !== 'search' ? 'Nothing matches' : 'No Saved Replies'}</h3>
                    <p>
                      {currentView === 'search'
                          ? `No replies found matching "${searchQuery}"`
                          : filtered
                              ? `No ${currentView === 'favorites' ? 'favorites' : 'saved replies'} match these filters`
                          : currentView === 'favorites'
                              ? "You haven't marked any replies as favorites yet"
                              : "You haven't saved any email replies yet. Generate some replies to get started!"
                      }
                    </p>
                    {currentView === 'all' && !filtered && (
                        <button
                            className="btn btn-primary"
                            onClick={() => onViewChange && onViewChange('generator')}
                        >
                          <i className="fas fa-magic"></i>
                          Generate Replies
                        </button>
                    )}
                  </div>
                </div>
            )}
          </div>
        </div>
      </div>
  );
};

export default SavedReplies;