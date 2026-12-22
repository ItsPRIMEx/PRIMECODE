import { kvGet, kvPut } from './db';

const BASELINE_DOWNLOADS = [
  { id: 'desktop', fileName: 'PrimeCode.zip', size: '331.5 MB', bytes: 347600000, version: '1.0.0', platform: 'Windows', label: 'Desktop', description: 'Desktop client', downloads: 0 },
];

export async function getDownloads() {
  const counts = (await kvGet('downloads:counts')) || {};
  return BASELINE_DOWNLOADS.map(b => ({
    ...b,
    downloads: counts[b.id] ?? b.downloads,
  }));
}

export async function incrementDownload(build) {
  const counts = (await kvGet('downloads:counts')) || {};
  const base = BASELINE_DOWNLOADS.find(b => b.id === build)?.downloads ?? 0;
  const next = (counts[build] ?? base) + 1;
  counts[build] = next;
  await kvPut('downloads:counts', counts);
  return next;
}

export function keySystemStatus() {
  return {
    online: true,
    discord: 'Operational',
    desktopSync: 'Operational',
  };
}
