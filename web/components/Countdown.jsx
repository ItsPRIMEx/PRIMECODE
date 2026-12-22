'use client';

import { useEffect, useMemo, useState } from 'react';

/**
 * Live 36:00:00 countdown + remaining ratio.
 * Mirrors the "EXPIRES IN 35:59:07" access key card of the real site.
 */
export function useCountdown(expiresAt) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return useMemo(() => {
    if (!expiresAt) return null;
    const ms = Math.max(0, expiresAt - now);
    const h = Math.floor(ms / 3.6e6);
    const m = Math.floor((ms % 3.6e6) / 6e4);
    const s = Math.floor((ms % 6e4) / 1000);
    const pad = x => String(x).padStart(2, '0');
    const total = 36 * 3.6e6;
    return { label: `${pad(h)}:${pad(m)}:${pad(s)}`, ratio: Math.min(1, ms / total), ms };
  }, [expiresAt, now]);
}

export function CountdownLabel({ expiresAt }) {
  const cd = useCountdown(expiresAt);
  return <span className="cp-mono">{cd ? cd.label : '36:00:00'}</span>;
}

export function CountdownBar({ expiresAt }) {
  const cd = useCountdown(expiresAt);
  return <span style={{ width: `${((cd?.ratio ?? 1) * 100).toFixed(2)}%`, display: 'block', height: '100%', background: 'var(--white)' }} />;
}
