import gsap from 'gsap';

// Nothing on the site moves for someone who asked their device for less motion.
export const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Runs a GSAP animation unless motion is turned down. Returns what undoes it, for an effect's cleanup.
export const animate = (make) => {
  if (reducedMotion()) return undefined;
  const tween = make(gsap);
  return () => tween.revert();
};
