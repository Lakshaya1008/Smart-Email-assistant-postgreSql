import React from 'react';

// A capital A struck through by a highlighter: the answer and the mark. public/favicon.svg is the same drawing.
const Logo = ({ size = 32 }) => (
  <svg className="logo" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <rect className="logo-tile" width="100" height="100" rx="18" />
    <path className="logo-stroke" d="M15 59 L86 53 L87 66 L16 72 Z" />
    <g className="logo-letter">
      <path d="M45 18 L57 18 L81 79 L66 79 Z" />
      <path d="M45 18 L51 27 L31 79 L24 79 Z" />
      <path d="M17 77 H38 V83 H17 Z M60 77 H87 V83 H60 Z" />
    </g>
  </svg>
);

export default Logo;
