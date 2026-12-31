import { useLayoutEffect, useRef } from 'react';
import { animate } from '../utils/motion';

// The part of each screen that changes. The header above it stays still.
const CHANGING = '.content-container, .auth-container > :not(.auth-header)';

// `screen` is null until it is known which screen comes first.
export const useScreenFade = (screen) => {
  const shown = useRef(null);

  useLayoutEffect(() => {
    if (screen === null || shown.current === screen) return undefined;
    const first = shown.current === null; // the first screen does not fade in
    shown.current = screen;
    if (first) return undefined;
    return animate((gsap) => gsap.from(CHANGING, { opacity: 0, duration: 0.2, clearProps: 'opacity' }));
  }, [screen]);
};
