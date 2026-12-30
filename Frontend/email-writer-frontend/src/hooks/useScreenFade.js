import { useLayoutEffect, useRef } from 'react';
import { animate } from '../utils/motion';

// The part of each screen that changes. The header above it stays still.
const CHANGING = '.content-container, .auth-container > :not(.auth-header)';

export const useScreenFade = (screen) => {
  const shown = useRef(screen);

  useLayoutEffect(() => {
    if (shown.current === screen) return undefined; // the first screen does not fade in
    shown.current = screen;
    return animate((gsap) => gsap.from(CHANGING, { opacity: 0, duration: 0.2, clearProps: 'opacity' }));
  }, [screen]);
};
