import { useEffect, useState } from "react";

/** Whole seconds ticking down to 0 (used for lockout / resend cooldowns). */
export function useCountdown(initial: number): [number, (seconds: number) => void] {
  const [remaining, setRemaining] = useState(Math.max(0, Math.round(initial || 0)));
  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setRemaining((n) => Math.max(0, n - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);
  const restart = (seconds: number) => setRemaining(Math.max(0, Math.round(seconds || 0)));
  return [remaining, restart];
}
