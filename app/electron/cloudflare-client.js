import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Cloudflare One Client (1.1.1.1 + WARP) is installed system-wide by the installer.
// Start it whenever Prime Code starts, unless it is already running.
const CLIENT_NAME = 'Cloudflare WARP.exe';
const CLIENT_PATHS = [
  join(process.env.ProgramW6432 || process.env.ProgramFiles || 'C:\\Program Files', 'Cloudflare', 'Cloudflare WARP', CLIENT_NAME),
  join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Cloudflare', 'Cloudflare WARP', CLIENT_NAME),
];

function isClientRunning() {
  try {
    const out = execFileSync('tasklist.exe', ['/FI', `IMAGENAME eq ${CLIENT_NAME}`, '/NH'], {
      encoding: 'utf8',
      timeout: 2000,
      windowsHide: true,
    });
    return out.toLowerCase().includes(CLIENT_NAME.toLowerCase());
  } catch {
    return false;
  }
}

function startCloudflareClient() {
  if (isClientRunning()) return;
  for (const exe of new Set(CLIENT_PATHS)) {
    if (!existsSync(exe)) continue;
    try {
      const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
      child.unref();
    } catch {}
    return;
  }
}

startCloudflareClient();

await import('./bootstrap.js');
