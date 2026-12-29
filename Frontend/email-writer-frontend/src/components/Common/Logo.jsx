import React from 'react';

// The pen nib. public/favicon.svg is the same drawing.
const Logo = ({ size = 32 }) => (
  <svg width={size} height={size} viewBox="20 20 100 100" aria-hidden="true" focusable="false">
    <rect x="20" y="20" width="100" height="100" rx="22" fill="#4a1a24" />
    <path d="M70 34 L92 68 L78 92 L62 92 L48 68 Z" fill="#f3ead6" />
    <path d="M70 36 L70 66" stroke="#4a1a24" strokeWidth="3" />
    <circle cx="70" cy="70" r="5" fill="#4a1a24" />
    <rect x="52" y="99" width="36" height="6" rx="3" fill="#b8923f" />
  </svg>
);

export default Logo;
