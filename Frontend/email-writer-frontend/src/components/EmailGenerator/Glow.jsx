import React, { useLayoutEffect, useRef } from 'react';
import { animate } from '../../utils/motion';

// A textarea cannot colour part of its text, so an unseen copy of the text lies over it
// and only the newly added words get a background, which then fades away.
const Glow = ({ field, text, start, length, colour, onDone }) => {
  const layer = useRef(null);

  useLayoutEffect(() => {
    const box = field.current;
    // Exactly over the textarea's inside, leaving out its border and scrollbar.
    Object.assign(layer.current.style, {
      top: `${box.offsetTop + box.clientTop}px`,
      left: `${box.offsetLeft + box.clientLeft}px`,
      width: `${box.clientWidth}px`,
      height: `${box.clientHeight}px`
    });
    const over = layer.current;
    const mark = over.querySelector('mark');
    // In a long reply the new words can be out of sight: bring them into the box.
    if (mark.offsetTop < box.scrollTop || mark.offsetTop + mark.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, mark.offsetTop - box.clientHeight / 3);
    }
    const follow = () => { over.scrollTop = box.scrollTop; };
    follow();
    box.addEventListener('scroll', follow);
    const undo = animate((gsap) => gsap.to(mark, { opacity: 0, delay: 0.5, duration: 1, onComplete: onDone }));
    return () => {
      box.removeEventListener('scroll', follow);
      undo?.();
    };
  }, []);

  return (
      <div ref={layer} className="glow-layer" aria-hidden="true">
        {text.slice(0, start)}
        <mark className={`mark-${colour}`}>{text.slice(start, start + length)}</mark>
        {text.slice(start + length)}
      </div>
  );
};

export default Glow;
