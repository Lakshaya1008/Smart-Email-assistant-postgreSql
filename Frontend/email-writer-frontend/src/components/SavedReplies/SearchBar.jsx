import React, { useState, useRef } from 'react';

const SearchBar = ({ value, onChange, placeholder = "Search..." }) => {
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef(null);

  const handleClear = () => {
    onChange('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      // Clear the search query and blur — standard UX for search inputs.
      // Previously only blurred without clearing, leaving results filtered
      // with no visible query in the input.
      onChange('');
      inputRef.current?.blur();
    }
  };

  return (
      <div className={`search-bar ${isFocused ? 'focused' : ''}`}>
        <div className="search-input-container">
          <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              className="search-input"
          />
          {value && (
              <button
                  onClick={handleClear}
                  className="search-clear"
                  type="button"
                  title="Clear search"
              >
                Clear
              </button>
          )}
        </div>

        {value && (
            <div className="search-status">
              <span>Searching for "{value}"</span>
            </div>
        )}
      </div>
  );
};

export default SearchBar;