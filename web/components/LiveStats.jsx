'use client';

import { useEffect, useState } from 'react';

/**
 * Live counters + key-system status, wired to the replica API exactly like the
 * real site wires its landing page to the key backend:
 *   GET /api/stats  ->  { status: {...}, downloads: [...] }
 */
export function useStats() {
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch('/api/stats')
        .then(r => r.json())
        .then(d => { if (alive) setData(d); })
        .catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return data;
}

export function fmtCount(n) {
  return n == null ? '…' : n.toLocaleString('en-US');
}

export function DownloadsMeta({ builds, id }) {
  const b = builds?.find(x => x.id === id);
  return (
    <span className="build-meta">
      {b ? `${b.platform} · ${b.fileName} · ${b.size} · ${fmtCount(b.downloads)} downloads` : '…'}
    </span>
  );
}
