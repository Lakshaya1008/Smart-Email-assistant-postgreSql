import React, { useLayoutEffect, useRef } from 'react';
import { animate } from '../../utils/motion';

// Faint lines where the three replies will appear. They say "working", not how far along.
const ReplyPlaceholders = () => {
  const box = useRef(null);

  useLayoutEffect(() => animate((gsap) => gsap.fromTo(box.current.querySelectorAll('.shine'),
      { xPercent: -100 }, { xPercent: 100, duration: 1.4, ease: 'none', repeat: -1 })), []);

  return (
      <div ref={box} className="replies-grid placeholders" aria-hidden="true">
        {[0, 1, 2].map((card) => (
            <div key={card} className="reply-card">
              {[40, 100, 92, 70].map((width) => (
                  <span key={width} className="placeholder-line" style={{ width: `${width}%` }}>
                    <span className="shine" />
                  </span>
              ))}
            </div>
        ))}
      </div>
  );
};

export default ReplyPlaceholders;
