import { useEffect, useRef, useState } from 'react';

interface Options {
  enabled: boolean;
  timeoutMinutes: number;
  warningSeconds?: number;
  onLogout: () => void;
}

export function useIdleLogout({ enabled, timeoutMinutes, warningSeconds = 60, onLogout }: Options) {
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const onLogoutRef = useRef(onLogout);
  onLogoutRef.current = onLogout;

  const resetActivity = () => {
    lastActivityRef.current = Date.now();
    setRemainingSeconds(null);
  };

  useEffect(() => {
    if (!enabled) {
      setRemainingSeconds(null);
      return;
    }

    lastActivityRef.current = Date.now();
    const totalMs = Math.max(1, timeoutMinutes) * 60 * 1000;
    const warnMs = Math.min(warningSeconds * 1000, totalMs * 0.5);

    const events: (keyof WindowEventMap)[] = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    const handleActivity = () => {
      lastActivityRef.current = Date.now();
      setRemainingSeconds((prev) => (prev !== null ? null : prev));
    };

    events.forEach((evt) => window.addEventListener(evt, handleActivity, { passive: true }));

    const timer = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const leftMs = totalMs - elapsed;
      if (leftMs <= 0) {
        window.clearInterval(timer);
        setRemainingSeconds(null);
        onLogoutRef.current();
      } else if (leftMs <= warnMs) {
        setRemainingSeconds(Math.ceil(leftMs / 1000));
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
      events.forEach((evt) => window.removeEventListener(evt, handleActivity));
    };
  }, [enabled, timeoutMinutes, warningSeconds]);

  return { remainingSeconds, resetActivity };
}
