import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNotification } from '../../hooks/useNotification';
import { animate } from '../../utils/motion';

const FADE_MS = 250;

/**
 * Notification toast component.
 *
 * Fix N1/N9 — double timer race condition:
 * Before: NotificationContext.js set a setTimeout(duration) to clear the
 *         notification (with an ID guard). Notification.js ALSO set its own
 *         setTimeout(duration) then called hideNotification() with NO ID guard
 *         after +300ms. If a new notification appeared while the old timer
 *         was still running, the old component's timer fired and blindly
 *         called hideNotification(), wiping out the new notification.
 *
 * After:  The component timer only starts the fade-out. It does not call
 *         hideNotification() — the context's own ID-guarded timer already handles
 *         that correctly. The fade starts early enough to finish before then.
 *         App.jsx keys this component by the message's id, so each message is
 *         a new popup and a closed one cannot take the next message with it.
 */
const Notification = ({ type = 'info', message, duration = 5000 }) => {
  const { hideNotification } = useNotification();
  const [leaving, setLeaving] = useState(false);
  const box = useRef(null);
  const closeTimer = useRef(null);

  useLayoutEffect(() => animate((gsap) =>
      gsap.from(box.current, { opacity: 0, y: 12, duration: FADE_MS / 1000 })), []);

  useLayoutEffect(() => {
    if (!leaving) return undefined;
    return animate((gsap) => gsap.to(box.current, { opacity: 0, y: 12, duration: FADE_MS / 1000 }));
  }, [leaving]);

  useEffect(() => {
    if (duration <= 0) return;

    // Only animate the fade-out — do NOT call hideNotification() here.
    const fadeTimer = setTimeout(() => setLeaving(true), duration - FADE_MS - 50);

    return () => clearTimeout(fadeTimer);
  }, [duration]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const handleClose = () => {
    setLeaving(true);
    // Slight delay so the fade-out plays before the component disappears
    closeTimer.current = setTimeout(hideNotification, FADE_MS);
  };

  return (
      <div ref={box} className={`notification notification-${type} ${leaving ? 'leaving' : 'visible'}`}>
        <div className="notification-content">
          <span className="notification-message">{message}</span>
          <button
              className="notification-close"
              onClick={handleClose}
              aria-label="Close notification"
          >
            Close
          </button>
        </div>
      </div>
  );
};

export default Notification;