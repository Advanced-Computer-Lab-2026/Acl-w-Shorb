import { useEffect, useState } from 'react';

const DISPLAY_MS = 5000;
const FADE_MS = 180;

export default function TransientStatus({ message, onDismiss }) {
  const [fadingMessage, setFadingMessage] = useState(null);

  useEffect(() => {
    const fade = window.setTimeout(() => setFadingMessage(message), DISPLAY_MS);
    const dismiss = window.setTimeout(() => onDismiss(null), DISPLAY_MS + FADE_MS);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(dismiss);
    };
  }, [message, onDismiss]);

  return (
    <p role="status" className={`text-ink motion-safe:transition-opacity motion-safe:duration-[180ms] ${fadingMessage === message ? 'motion-safe:opacity-0' : ''}`}>
      {message}
    </p>
  );
}
