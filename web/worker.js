const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const BASELINE_DOWNLOADS = [
  { id: 'desktop', fileName: 'Prime-Code-Setup-2.2.31.exe', size: '270.3 MB', bytes: 283429133, version: '2.2.31', platform: 'Windows', label: 'Desktop', description: 'Desktop client', downloads: 0 },
];

// Server-booster early access. Members with BOOSTER_ROLE_ID get the new build
// right away; everyone else keeps getting the previous build until
// EARLY_ACCESS_START + EARLY_ACCESS_HOURS. Override with worker vars/secrets.
const BOOSTER_ROLE_ID = '1585580931400466432';
const AD_FREE_DISCORD_IDS = new Set(['1472983969887817993']);
const TIMED_AD_FREE_DISCORD_IDS = {
  '1092596830103162940': Date.parse('2027-03-31T16:32:33Z'),
};
const NO_ADS_UNTIL = Date.parse('2027-01-04T05:21:27Z');
const LATEST_VERSION = '2.2.31';
const PREVIOUS_VERSION = '2.2.30';
const PREVIOUS_DOWNLOAD = {
  fileName: 'Prime-Code-Setup-2.2.30.exe', size: '270.3 MB', bytes: 283428347,
  version: '2.2.30', platform: 'Windows', label: 'Desktop', description: 'Desktop client',
};
const EARLY_ACCESS_START = '2026-12-01T00:00:00Z';
const EARLY_ACCESS_HOURS = 0;

function earlyAccessWindow(env) {
  return { start: 0, until: 0, active: false };
}

function releaseDownloadUrl(version) {
  return `https://github.com/ItsPRIMEx/PRIMECODE/releases/download/v${version}/Prime-Code-Setup-${version}.exe`;
}

async function isServerBooster(request, env) {
  try {
    const cookies = parseCookies(request);
    const identity = cookies.pc_discord ? await readSessionCookieValue(env, cookies.pc_discord) : null;
    if (!identity?.discordId) return false;
    const res = await checkDiscordMember(env, identity.discordId);
    if (!res.ok) return false;
    return Array.isArray(res.member?.roles) && res.member.roles.includes(BOOSTER_ROLE_ID);
  } catch {
    return false;
  }
}

function earlyAccessInfo(early, booster) {
  return {
    active: early.active,
    until: new Date(early.until).toISOString(),
    boosterRoleId: BOOSTER_ROLE_ID,
    latestVersion: LATEST_VERSION,
    previousVersion: PREVIOUS_VERSION,
    availableVersion: early.active && !booster ? PREVIOUS_VERSION : LATEST_VERSION,
  };
}

const NO_STORE_PRIVATE = { 'Cache-Control': 'no-store, private', Vary: 'Cookie' };

function redirectNoStore(location) {
  return new Response(null, {
    status: 302,
    headers: { Location: location, ...NO_STORE_PRIVATE },
  });
}

const AUTH_LOG_CHANNEL_ID = '1583811956278693899';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function json(data, status = 200, extraHeaders = {}, allowCors = false) {
  const headers = {
    'Content-Type': 'application/json',
    ...SECURITY_HEADERS,
    ...(allowCors ? CORS : {}),
    ...extraHeaders,
  };
  return new Response(JSON.stringify(data), { status, headers });
}

const rateBuckets = new Map();
let guildCacheMemory = null;
let schemaReadyPromise = null;

async function ensureDbSchema(env) {
  if (!env?.PRIME_CODE_DB) return false;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await env.PRIME_CODE_DB.batch([
        env.PRIME_CODE_DB.prepare(
          'CREATE TABLE IF NOT EXISTS device_codes (code TEXT PRIMARY KEY, status TEXT NOT NULL, discord_id TEXT, username TEXT, token TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)'
        ),
        env.PRIME_CODE_DB.prepare('CREATE INDEX IF NOT EXISTS idx_device_codes_expires ON device_codes (expires_at)'),
        env.PRIME_CODE_DB.prepare(
          'CREATE TABLE IF NOT EXISTS kv_store (k TEXT PRIMARY KEY, v TEXT NOT NULL, expires_at INTEGER)'
        ),
        env.PRIME_CODE_DB.prepare(
          'CREATE TABLE IF NOT EXISTS download_counts (id TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0)'
        ),
      ]);
      return true;
    })().catch(err => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

async function checkRateLimit(_env, ip, bucket, limit, windowSec = 60) {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    if (rateBuckets.size > 2000) {
      for (const [k, v] of rateBuckets) {
        if (v.resetAt <= now) rateBuckets.delete(k);
      }
      if (rateBuckets.size > 2000) rateBuckets.clear();
    }
    rateBuckets.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return true;
  }
  if (existing.count >= limit) return false;
  existing.count += 1;
  return true;
}

function parseCookies(req) {
  const header = req.headers.get('cookie') || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

function randomHex(bytesLen) {
  const arr = new Uint8Array(bytesLen);
  crypto.getRandomValues(arr);
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

function bytesToHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function b64urlEncode(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  const bin = atob(b64 + pad);
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

async function getAuthKey(env, purpose) {
  const secret = env.SESSION_SECRET || env.DISCORD_CLIENT_SECRET || env.TURNSTILE_SECRET_KEY || env.CLEARANCE_SECRET;
  if (!secret) return null;
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`${purpose}:${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signValue(env, purpose, value) {
  const key = await getAuthKey(env, purpose);
  if (!key) return null;
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(sig));
}

async function verifyValue(env, purpose, value, sigHex) {
  if (!/^[0-9a-f]{64}$/i.test(sigHex || '')) return false;
  const key = await getAuthKey(env, purpose);
  if (!key) return false;
  const sig = new Uint8Array(32);
  for (let i = 0; i < 32; i++) sig[i] = parseInt(sigHex.slice(i * 2, i * 2 + 2), 16);
  return crypto.subtle.verify('HMAC', key, sig, new TextEncoder().encode(value));
}

async function createSessionCookieValue(env, identity) {
  const payload = b64urlEncode(new TextEncoder().encode(JSON.stringify(identity)));
  const sig = await signValue(env, 'session', payload);
  if (!sig) return null;
  return `${payload}.${sig}`;
}

async function readSessionCookieValue(env, raw) {
  if (!raw || typeof raw !== 'string') return null;
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!(await verifyValue(env, 'session', payload, sig))) return null;
  try {
    const identity = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
    if (!identity || !/^\d{15,22}$/.test(String(identity.discordId || ''))) return null;
    return identity;
  } catch {
    return null;
  }
}

async function issueAccessToken(env, discordId, ttlMs = 3650 * 24 * 60 * 60 * 1000) {
  const exp = Date.now() + ttlMs;
  const payload = `${discordId}.${exp}`;
  const sig = await signValue(env, 'access', payload);
  if (!sig) return null;
  return `discord:${payload}.${sig}`;
}

const AD_PASS_TTL_MS = 26 * 60 * 60 * 1000;
const GATEWAY_MIN_WAIT_MS = 8000;

async function createShrinkMeLink(env, destinationUrl) {
  const apiToken = env.SHRINKME_API_TOKEN;
  if (!apiToken) return { ok: false, error: 'shrinkme_not_configured' };
  const apiUrl = `https://shrinkme.io/api?api=${encodeURIComponent(apiToken)}&url=${encodeURIComponent(destinationUrl)}`;
  try {
    const res = await fetch(apiUrl, { headers: { Accept: 'application/json' } });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.status !== 'success' || !data.shortenedUrl) {
      return { ok: false, error: 'shrinkme_failed', detail: data?.message || `HTTP ${res.status}` };
    }
    return { ok: true, url: data.shortenedUrl };
  } catch (err) {
    return { ok: false, error: 'shrinkme_unreachable', detail: err?.message || 'network_error' };
  }
}

async function verifyAccessToken(env, raw) {
  if (!raw || !raw.startsWith('discord:')) return null;
  const parts = raw.slice('discord:'.length).split('.');
  if (parts.length !== 3) return null;
  const [discordId, expStr, sig] = parts;
  if (!/^\d{15,22}$/.test(discordId)) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return null;
  if (!(await verifyValue(env, 'access', `${discordId}.${expStr}`, sig))) return null;
  return { discordId, expiresAt: exp };
}

async function getClearanceKey(env) {
  const secret = env.CLEARANCE_SECRET || env.TURNSTILE_SECRET_KEY || env.DISCORD_CLIENT_SECRET || env.SESSION_SECRET;
  if (!secret) return null;
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function ipTag(ip) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(ip || '')));
  return Array.from(new Uint8Array(buf).slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
}

async function signClearance(env, ip, ttlSec = 3600) {
  const exp = Date.now() + ttlSec * 1000;
  const tag = await ipTag(ip);
  const payload = `${exp}.${tag}`;
  const key = await getClearanceKey(env);
  if (!key) return null;
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const sigHex = Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, '0')).join('');
  return `${payload}.${sigHex}`;
}

async function verifyClearance(env, token, ip) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, tag, sigHex] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;
  if (tag !== (await ipTag(ip))) return false;
  if (!/^[0-9a-f]{64}$/i.test(sigHex)) return false;
  const sigBytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) sigBytes[i] = parseInt(sigHex.slice(i * 2, i * 2 + 2), 16);
  const key = await getClearanceKey(env);
  if (!key) return false;
  return crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(`${expStr}.${tag}`));
}

async function kvGet(env, key) {
  if (env?.PRIME_CODE_DB) {
    try {
      await ensureDbSchema(env);
      const row = await env.PRIME_CODE_DB.prepare('SELECT v, expires_at FROM kv_store WHERE k = ?').bind(key).first();
      if (row) {
        if (row.expires_at != null && row.expires_at <= Date.now()) {
          return null;
        }
        return JSON.parse(row.v);
      }
    } catch {}
  }
  if (!env?.PRIME_CODE_KV) return null;
  const raw = await env.PRIME_CODE_KV.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function kvPut(env, key, value, ttlSeconds = null) {
  const expiresAt = ttlSeconds ? Date.now() + Math.max(1, Math.floor(ttlSeconds)) * 1000 : null;
  if (env?.PRIME_CODE_DB) {
    try {
      await ensureDbSchema(env);
      await env.PRIME_CODE_DB.prepare(
        'INSERT OR REPLACE INTO kv_store (k, v, expires_at) VALUES (?, ?, ?)'
      ).bind(key, JSON.stringify(value), expiresAt).run();
      return true;
    } catch {}
  }
  if (!env?.PRIME_CODE_KV) return false;
  try {
    const opts = ttlSeconds ? { expirationTtl: Math.max(60, Math.floor(ttlSeconds)) } : undefined;
    await env.PRIME_CODE_KV.put(key, JSON.stringify(value), opts);
    return true;
  } catch {
    return false;
  }
}

async function kvDelete(env, key) {
  if (env?.PRIME_CODE_DB) {
    try {
      await ensureDbSchema(env);
      await env.PRIME_CODE_DB.prepare('DELETE FROM kv_store WHERE k = ?').bind(key).run();
    } catch {}
  }
  if (env?.PRIME_CODE_KV) {
    try { await env.PRIME_CODE_KV.delete(key); } catch {}
  }
}

async function getDownloadCounts(env) {
  if (env?.PRIME_CODE_DB) {
    try {
      await ensureDbSchema(env);
      const { results } = await env.PRIME_CODE_DB.prepare('SELECT id, count FROM download_counts').all();
      if (Array.isArray(results) && results.length > 0) {
        const counts = {};
        for (const row of results) {
          if (row?.id) counts[row.id] = Number(row.count) || 0;
        }
        return counts;
      }
      const legacy = await env.PRIME_CODE_DB.prepare(
        "SELECT v FROM kv_store WHERE k = 'downloads:counts'"
      ).bind().first();
      if (legacy?.v) {
        const parsed = JSON.parse(legacy.v);
        if (parsed && typeof parsed === 'object') {
          const entries = Object.entries(parsed).filter(([, v]) => Number.isFinite(v));
          if (entries.length) {
            await env.PRIME_CODE_DB.batch(entries.map(([id, count]) =>
              env.PRIME_CODE_DB.prepare(
                'INSERT OR IGNORE INTO download_counts (id, count) VALUES (?, ?)'
              ).bind(id, Math.max(0, Math.floor(count)))
            ));
            const counts = {};
            for (const [id, count] of entries) counts[id] = Math.max(0, Math.floor(count));
            return counts;
          }
        }
      }
      return {};
    } catch {}
  }
  return (await kvGet(env, 'downloads:counts')) || {};
}

async function incrementDownloadCount(env, build) {
  if (env?.PRIME_CODE_DB) {
    try {
      await getDownloadCounts(env);
      await env.PRIME_CODE_DB.prepare(
        'INSERT INTO download_counts (id, count) VALUES (?, 1) ON CONFLICT(id) DO UPDATE SET count = count + 1'
      ).bind(build).run();
      const row = await env.PRIME_CODE_DB.prepare(
        'SELECT count FROM download_counts WHERE id = ?'
      ).bind(build).first();
      return Number(row?.count) || 0;
    } catch {}
  }
  const counts = (await kvGet(env, 'downloads:counts')) || {};
  const next = (counts[build] ?? 0) + 1;
  counts[build] = next;
  await kvPut(env, 'downloads:counts', counts);
  return next;
}

async function deviceCreate(env, code, createdAt, expiresAt) {
  if (env?.PRIME_CODE_DB) {
    try {
      await ensureDbSchema(env);
      await env.PRIME_CODE_DB.prepare('DELETE FROM device_codes WHERE expires_at <= ?').bind(createdAt).run().catch(() => {});
      await env.PRIME_CODE_DB.prepare(
        "INSERT OR REPLACE INTO device_codes (code, status, discord_id, username, token, created_at, expires_at) VALUES (?, 'pending', NULL, NULL, NULL, ?, ?)"
      ).bind(code, createdAt, expiresAt).run();
      return true;
    } catch {
      return false;
    }
  }
  return kvPut(env, `device:${code}`, { code, status: 'pending', createdAt, expiresAt }, Math.ceil((expiresAt - createdAt) / 1000));
}

async function deviceGet(env, code) {
  if (env?.PRIME_CODE_DB) {
    try {
      await ensureDbSchema(env);
      const row = await env.PRIME_CODE_DB.prepare(
        'SELECT code, status, discord_id, username, token, created_at, expires_at FROM device_codes WHERE code = ?'
      ).bind(code).first();
      if (row) {
        return {
          code: row.code,
          status: row.status,
          discordId: row.discord_id,
          username: row.username,
          token: row.token,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
        };
      }
    } catch {}
  }
  return kvGet(env, `device:${code}`);
}

async function deviceApprove(env, code, discordId, username, token) {
  const now = Date.now();
  if (env?.PRIME_CODE_DB) {
    try {
      await ensureDbSchema(env);
      const res = await env.PRIME_CODE_DB.prepare(
        "UPDATE device_codes SET status = 'approved', discord_id = ?, username = ?, token = ? WHERE code = ? AND status = 'pending' AND expires_at > ?"
      ).bind(discordId, username, token, code, now).run();
      return Boolean(res?.meta?.changes && res.meta.changes > 0);
    } catch {
      return false;
    }
  }
  const row = await kvGet(env, `device:${code}`);
  if (row && row.status === 'pending' && row.expiresAt > now) {
    return kvPut(env, `device:${code}`, { ...row, status: 'approved', discordId, username, token }, 600);
  }
  return false;
}

async function checkDiscordMember(env, discordId) {
  const guildId = env.DISCORD_GUILD_ID || '1581554869016207542';
  const botToken = env.DISCORD_BOT_TOKEN;
  if (!botToken) return { ok: false, status: 500, error: 'bot_token_missing' };

  const res = await fetch(
    `https://discord.com/api/v10/guilds/${guildId}/members/${encodeURIComponent(discordId)}`,
    { headers: { Authorization: `Bot ${botToken}` } }
  );
  if (res.status === 404) return { ok: false, status: 403, error: 'not_in_server' };
  if (!res.ok) return { ok: false, status: res.status, error: 'discord_api_error' };
  const data = await res.json().catch(() => ({}));
  return { ok: true, status: 200, member: data };
}

function discordAvatarUrl(user) {
  if (!user?.id) return null;
  if (user.avatar) {
    const ext = String(user.avatar).startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=256`;
  }
  let index = 0;
  try { index = Number((BigInt(user.id) >> 22n) % 6n); } catch {}
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

function discordBannerUrl(user) {
  if (!user?.id || !user.banner) return null;
  const ext = String(user.banner).startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/banners/${user.id}/${user.banner}.${ext}?size=1024`;
}

function codeSpan(value) {
  return '`' + String(value).replace(/`/g, "'") + '`';
}

async function notifyAuthorization(env, discordId) {
  const botToken = env.DISCORD_BOT_TOKEN;
  if (!botToken || !discordId) return false;
  const channelId = env.AUTH_LOG_CHANNEL_ID || AUTH_LOG_CHANNEL_ID;

  const userRes = await fetch(
    `https://discord.com/api/v10/users/${encodeURIComponent(discordId)}`,
    { headers: { Authorization: `Bot ${botToken}` } }
  );
  if (!userRes.ok) return false;
  const user = await userRes.json().catch(() => null);
  if (!user?.id) return false;

  const avatar = discordAvatarUrl(user);
  const banner = discordBannerUrl(user);

  const lines = [
    '## New Website Authorization',
    `<@${user.id}> just authorized **Prime Code** on getprimecode.pages.dev`,
    '',
    `**Username:** ${codeSpan(`@${user.username || 'unknown'}`)}`,
  ];
  if (user.global_name) lines.push(`**Display Name:** ${codeSpan(user.global_name)}`);
  lines.push('**Access:** Verified member Â· Lifetime');

  const section = {
    type: 9,
    components: [{ type: 10, content: lines.join('\n') }],
  };
  if (avatar) section.accessory = { type: 11, media: { url: avatar } };

  const components = [section];
  if (banner) {
    components.push(
      { type: 14 },
      { type: 12, items: [{ media: { url: banner } }] },
    );
  }
  components.push({ type: 10, content: `-# <t:${Math.floor(Date.now() / 1000)}:F>` });

  const container = {
    type: 17,
    components,
  };

  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bot ${botToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      flags: 1 << 15,
      allowed_mentions: { parse: [] },
      components: [container],
    }),
  });
  if (!res.ok) {
    console.warn(`[authorize] Discord panel failed: HTTP ${res.status}`);
    return false;
  }
  return true;
}

function challengeHtml(host, rayId) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Just a moment...</title>
  <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #0f0f10;
      color: #e4e4e7;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 0 24px;
    }
    .wrap {
      max-width: 720px;
      width: 100%;
      margin: 14vh auto 0;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 32px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: #ffffff;
    }
    h2 {
      margin: 0 0 18px;
      font-size: 20px;
      font-weight: 500;
      color: #e4e4e7;
    }
    p {
      margin: 0 0 26px;
      font-size: 14px;
      line-height: 1.5;
      color: #b4b4bc;
    }
    .status {
      margin-top: 12px;
      font-size: 13px;
      color: #9ca3af;
    }
    footer {
      max-width: 720px;
      width: 100%;
      margin: 48px auto 28px;
      padding-top: 18px;
      border-top: 1px solid #27272a;
      text-align: center;
      font-size: 12px;
      color: #9ca3af;
    }
    footer a { color: #d4d4d8; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>${escapeHtml(host)}</h1>
    <h2>Performing security verification</h2>
    <p>This website uses a security service to protect against malicious bots. This page is displayed while the website verifies you are not a bot.</p>
    <div class="cf-turnstile" data-sitekey="0x4AAAAAAG0IrOscUWFIRA_h" data-theme="dark" data-appearance="always" data-callback="onVerified"></div>
    <div id="status" class="status"></div>
  </div>
  <footer>
    <div>Ray ID: <code>${escapeHtml(rayId)}</code></div>
    <div style="margin-top: 6px;">Performance and Security by <a href="https://www.cloudflare.com" target="_blank" rel="noopener">Cloudflare</a></div>
  </footer>
  <script>
    async function onVerified(token) {
      var st = document.getElementById('status');
      st.textContent = 'Verified. Redirecting...';
      try {
        var r = await fetch('/api/turnstile/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: token })
        });
        var d = await r.json();
        if (d.ok) {
          setTimeout(function () { window.location.reload(); }, 900);
        } else {
          st.textContent = 'Verification failed. Please refresh and try again.';
        }
      } catch (e) {
        st.textContent = 'Network error. Please refresh and try again.';
      }
    }
  </script>
</body>
</html>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    const ua = request.headers.get('user-agent') || '';

    const isStaticAsset =
      pathname.startsWith('/_next/') ||
      pathname.startsWith('/fonts/') ||
      pathname === '/logo.png' ||
      pathname === '/robots.txt' ||
      /\.(png|ico|svg|css|js|woff2)$/i.test(pathname);

    // Block path traversal, null bytes, dotfiles (/.env, /.git, etc.), and legacy/scanner extensions (.php, .sql, .bak, etc.)
    if (
      /(\.\.|%2e%2e|%00)/i.test(pathname) ||
      /\/\./.test(pathname) ||
      /\.(php|phtml|asp|aspx|jsp|cgi|pl|py|rb|sh|sql|bak|old|swp|ini|log|yml|yaml|toml|xml)$/i.test(pathname) ||
      /^\/(wp-|wordpress|phpmyadmin|pma|adminer|cgi-bin|server-status|actuator|swagger|api-docs|xmlrpc)/i.test(pathname)
    ) {
      return new Response('Forbidden', { status: 403, headers: SECURITY_HEADERS });
    }

    // Anti-bot & anti-AI-scraper shield on HTML pages only (never block CSS/JS/fonts/images)
    if (!pathname.startsWith('/api/') && !isStaticAsset) {
      if (
        !ua ||
        /(GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|anthropic-ai|CCBot|Google-Extended|Bytespider|PerplexityBot|Amazonbot|Scrapy|python-requests|Go-http-client|HeadlessChrome|PhantomJS)/i.test(ua)
      ) {
        return new Response('Forbidden', { status: 403, headers: SECURITY_HEADERS });
      }
      if (!(await checkRateLimit(env, ip, 'page_ddos', 60, 60))) {
        return new Response('Too Many Requests', {
          status: 429,
          headers: { ...SECURITY_HEADERS, 'Retry-After': '60' },
        });
      }
    }

    // Block high Cloudflare threat scores or automated bot scores
    if (typeof request.cf?.threatScore === 'number' && request.cf.threatScore > 20) {
      return new Response('Blocked by Cloudflare protection', { status: 403, headers: SECURITY_HEADERS });
    }
    if (request.cf?.botManagement?.score && request.cf.botManagement.score < 30 && !pathname.startsWith('/api/auth/device/')) {
      return new Response('Human verification required', { status: 403, headers: SECURITY_HEADERS });
    }

    if (request.method === 'OPTIONS' && pathname.startsWith('/api/')) {
      return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...CORS } });
    }

    if (pathname === '/api/turnstile/verify' && request.method === 'POST') {
      if (!env.TURNSTILE_SECRET_KEY) {
        return json({ ok: false, error: 'verification_unavailable' }, 503, { 'Cache-Control': 'no-store' });
      }
      if (!(await checkRateLimit(env, ip, 'turnstile_verify', 20, 60))) {
        return json({ ok: false, error: 'rate_limited' }, 429, { 'Retry-After': '60', 'Cache-Control': 'no-store' });
      }
      const body = await request.json().catch(() => ({}));
      const tsToken = String(body.token || '').trim();
      if (!tsToken) return json({ ok: false, error: 'missing_token' }, 400, { 'Cache-Control': 'no-store' });

      const tsRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          secret: env.TURNSTILE_SECRET_KEY,
          response: tsToken,
          remoteip: ip,
        }),
      }).catch(() => null);
      const tsData = tsRes ? await tsRes.json().catch(() => ({})) : {};
      if (!tsData.success) {
        return json({ ok: false, error: 'verification_failed' }, 403, { 'Cache-Control': 'no-store' });
      }

      const clearance = await signClearance(env, ip, 3600);
      if (!clearance) {
        return json({ ok: false, error: 'verification_unavailable' }, 503, { 'Cache-Control': 'no-store' });
      }
      return json(
        { ok: true },
        200,
        {
          'Cache-Control': 'no-store',
          'Set-Cookie': `pc_cf_clearance=${clearance}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600`,
        }
      );
    }

    if (pathname === '/api/health') {
      return json({ ok: true, service: 'prime-code', timestamp: Date.now() });
    }

    if (pathname === '/api/stats') {
      const counts = await getDownloadCounts(env);
      const early = earlyAccessWindow(env);
      const booster = early.active ? await isServerBooster(request, env) : false;
      const gated = early.active && !booster;
      const downloads = BASELINE_DOWNLOADS.map(b => ({
        ...b,
        ...(gated && b.id === 'desktop' ? PREVIOUS_DOWNLOAD : {}),
        downloads: counts[b.id] ?? b.downloads,
      }));
      const appUsers = (await kvGet(env, 'stats:users')) || [];

      const now = Date.now();
      let guildCache = guildCacheMemory && guildCacheMemory.expiresAt > now ? guildCacheMemory.data : null;
      if (!guildCache && env.DISCORD_BOT_TOKEN) {
        const guildId = env.DISCORD_GUILD_ID || '1581554869016207542';
        const gRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}?with_counts=true`, {
          headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
        }).catch(() => null);
        if (gRes && gRes.ok) {
          const gData = await gRes.json().catch(() => ({}));
          guildCache = {
            serverMembers: gData.approximate_member_count ?? null,
            onlineMembers: gData.approximate_presence_count ?? null,
          };
          guildCacheMemory = { data: guildCache, expiresAt: now + 60_000 };
        }
      }

      return json({
        status: {
          online: true,
          discord: 'Operational',
          desktopSync: 'Operational',
          totalAppUsers: Array.isArray(appUsers) ? appUsers.length : 0,
          serverMembers: guildCache?.serverMembers ?? null,
          onlineMembers: guildCache?.onlineMembers ?? null,
        },
        downloads,
        earlyAccess: earlyAccessInfo(early, booster),
      }, 200, NO_STORE_PRIVATE);
    }

    if (pathname === '/api/users' && request.method === 'GET') {
      // Bot-only endpoint: authorized account IDs come from the same list that powers totalAppUsers
      const auth = request.headers.get('authorization') || '';
      if (!env.DISCORD_BOT_TOKEN || auth !== `Bot ${env.DISCORD_BOT_TOKEN}`) {
        return json({ ok: false, error: 'unauthorized' }, 401);
      }
      const appUsers = (await kvGet(env, 'stats:users')) || [];
      const ids = (Array.isArray(appUsers) ? appUsers : []).map(String).filter(Boolean);
      return json({ count: ids.length, users: ids });
    }

    if (pathname === '/api/downloads') {
      const counts = await getDownloadCounts(env);
      const early = earlyAccessWindow(env);
      const booster = early.active ? await isServerBooster(request, env) : false;
      return json({
        downloads: BASELINE_DOWNLOADS.map(b => ({ ...b, downloads: counts[b.id] ?? b.downloads })),
        earlyAccess: earlyAccessInfo(early, booster),
      }, 200, NO_STORE_PRIVATE);
    }

const OLD_DESKTOP_VERSIONS = new Set(['2.2.30', '2.2.29', '2.2.28', '2.2.27', '2.2.26', '2.2.25', '2.2.24', '2.2.22', '2.2.21', '2.2.20']);

    if (pathname.startsWith('/api/downloads/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return json({ ok: false, error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD' });
      }
      const build = pathname.slice('/api/downloads/'.length);
      const meta = BASELINE_DOWNLOADS.find(b => b.id === build);
      if (!meta) return json({ ok: false, error: 'unknown_build' }, 404);
      const requestedVersion = url.searchParams.get('version');
      if (requestedVersion && !OLD_DESKTOP_VERSIONS.has(requestedVersion)) {
        return json({ ok: false, error: 'unknown_version' }, 404);
      }
      if (request.method === 'GET') {
        await incrementDownloadCount(env, build);
      }
      if (requestedVersion) {
        return redirectNoStore(releaseDownloadUrl(requestedVersion));
      }
      // Booster early access: latest build only for boosters during the window.
      const early = earlyAccessWindow(env);
      let version = LATEST_VERSION;
      if (early.active && !(await isServerBooster(request, env))) version = PREVIOUS_VERSION;
      return redirectNoStore(releaseDownloadUrl(version));
    }

    if (pathname === '/api/auth/discord' && request.method === 'GET') {
      const cookies = parseCookies(request);
      const oauthConfigured = Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);
      if (!cookies.pc_discord) return json({ ok: false, oauthConfigured }, 200, { 'Cache-Control': 'no-store' });
      const identity = await readSessionCookieValue(env, cookies.pc_discord);
      if (!identity) {
        return json(
          { ok: false, oauthConfigured },
          200,
          {
            'Cache-Control': 'no-store',
            'Set-Cookie': 'pc_discord=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
          }
        );
      }
      return json({ ok: true, ...identity, oauthConfigured }, 200, { 'Cache-Control': 'no-store' });
    }

    if (pathname === '/api/auth/discord' && request.method === 'POST') {
      if (!env.TURNSTILE_SECRET_KEY) {
        return json({ ok: false, error: 'verification_unavailable' }, 503, { 'Cache-Control': 'no-store' });
      }
      const body = await request.json().catch(() => ({}));
      const tsToken = String(body.turnstileToken || '').trim();
      if (!tsToken) {
        return json({ ok: false, error: 'Human verification required.' }, 403);
      }
      const tsRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          secret: env.TURNSTILE_SECRET_KEY,
          response: tsToken,
          remoteip: ip,
        }),
      }).catch(() => null);
      const tsData = tsRes ? await tsRes.json().catch(() => ({})) : {};
      if (!tsData.success) {
        return json({ ok: false, error: 'Human verification failed. Please retry.' }, 403);
      }
      if (env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET) {
        const state = randomHex(16);
        const redirectUri = `${url.origin}/api/auth/discord/callback`;
        const params = new URLSearchParams({
          client_id: env.DISCORD_CLIENT_ID,
          redirect_uri: redirectUri,
          response_type: 'code',
          scope: 'identify guilds.join',
          state,
        });
        return json(
          { ok: true, mode: 'oauth', authUrl: `https://discord.com/oauth2/authorize?${params.toString()}` },
          200,
          { 'Set-Cookie': `pc_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600` }
        );
      }
      return json({ ok: false, error: 'oauth_not_configured' }, 500);
    }

    if (pathname === '/api/auth/discord/callback' && request.method === 'GET') {
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const oauthError = url.searchParams.get('error');
      const cookies = parseCookies(request);
      const clearState = 'pc_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';
      const redirect = target => {
        const headers = new Headers({ Location: target });
        headers.append('Set-Cookie', clearState);
        return new Response(null, { status: 302, headers });
      };
      if (oauthError) {
        return redirect(`${url.origin}/login?auth_error=${encodeURIComponent(oauthError)}`);
      }
      if (!code || !state || !cookies.pc_oauth_state || state !== cookies.pc_oauth_state) {
        return redirect(`${url.origin}/login?auth_error=invalid_state`);
      }
      const redirectUri = `${url.origin}/api/auth/discord/callback`;
      let tokenData;
      let user;
      try {
        const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: env.DISCORD_CLIENT_ID || '',
            client_secret: env.DISCORD_CLIENT_SECRET || '',
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri,
          }),
        });
        if (!tokenRes.ok) return redirect(`${url.origin}/login?auth_error=token_exchange_failed`);
        tokenData = await tokenRes.json();
        const userRes = await fetch('https://discord.com/api/users/@me', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        if (!userRes.ok) return redirect(`${url.origin}/login?auth_error=user_fetch_failed`);
        user = await userRes.json();
      } catch {
        return redirect(`${url.origin}/login?auth_error=oauth_unavailable`);
      }
      if (!user?.id) return redirect(`${url.origin}/login?auth_error=user_fetch_failed`);

      // Auto-join the user to the Discord server using guilds.join + Bot token
      const guildId = env.DISCORD_GUILD_ID || '1581554869016207542';
      if (env.DISCORD_BOT_TOKEN && tokenData.access_token) {
        await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${encodeURIComponent(user.id)}`, {
          method: 'PUT',
          headers: {
            Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ access_token: tokenData.access_token }),
        }).catch(() => {});
      }

      const identity = { discordId: user.id, username: user.username, avatar: user.avatar || null };
      const session = await createSessionCookieValue(env, identity);
      if (!session) return redirect(`${url.origin}/login?auth_error=session_unavailable`);
      const headers = new Headers({ Location: `${url.origin}/login` });
      headers.append('Set-Cookie', clearState);
      headers.append(
        'Set-Cookie',
        `pc_discord=${session}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=86400`
      );
      return new Response(null, { status: 302, headers });
    }

    if (pathname === '/api/auth/discord/verify-member' && request.method === 'POST') {
      if (!(await checkRateLimit(env, ip, 'verify_member', 20, 60))) {
        return json({ ok: false, error: 'rate_limited', message: 'Too many requests. Try again in a minute.' }, 429, { 'Retry-After': '60' });
      }
      const body = await request.json().catch(() => ({}));
      const cookies = parseCookies(request);
      const sessionUser = cookies.pc_discord
        ? await readSessionCookieValue(env, cookies.pc_discord)
        : null;
      const deviceCode = body.deviceCode ? String(body.deviceCode).trim() : null;
      if (!sessionUser?.discordId) return json({ ok: false, error: 'not_signed_in' }, 401);
      const discordId = sessionUser.discordId;
      const username = sessionUser.username || 'prime_user';

      let check;
      try {
        check = await checkDiscordMember(env, discordId);
      } catch {
        return json({ ok: false, error: 'discord_unavailable' }, 502);
      }
      if (!check.ok) {
        const msg =
          check.error === 'not_in_server'
            ? 'You are not a member of the required Discord server. Please join the server and try again.'
            : `Discord check failed (HTTP ${check.status}).`;
        return json({ ok: false, member: false, error: check.error, message: msg }, check.status === 403 ? 403 : 502);
      }

      const now = Date.now();
      const timedAdFreeUntil = TIMED_AD_FREE_DISCORD_IDS[discordId] || 0;
      const hasTimedAdFree = timedAdFreeUntil > now;
      const weekendNoAds = now < NO_ADS_UNTIL;
      const permanentBooster = AD_FREE_DISCORD_IDS.has(discordId) || hasTimedAdFree || (Array.isArray(check.member?.roles) && check.member.roles.includes(BOOSTER_ROLE_ID));
      const isBooster = permanentBooster || weekendNoAds;
      const adPass = isBooster ? null : await kvGet(env, `adpass:${discordId}`);
      const hasValidAdPass = Boolean(adPass && Number(adPass.expiresAt) > now);

      if (!isBooster && !hasValidAdPass) {
        const nonce = randomHex(16);
        const callbackUrl = `${url.origin}/api/auth/gateway/callback?nonce=${nonce}`;
        const shortRes = await createShrinkMeLink(env, callbackUrl);
        if (!shortRes.ok) {
          return json(
            {
              ok: false,
              error: shortRes.error,
              message: 'Verification gateway is temporarily unavailable. Please try again in a moment.',
            },
            503
          );
        }
        await kvPut(
          env,
          `gw:${nonce}`,
          {
            discordId,
            username,
            deviceCode: deviceCode || null,
            createdAt: now,
            minWaitAt: now + GATEWAY_MIN_WAIT_MS,
          },
          900
        );
        return json({
          ok: true,
          member: true,
          booster: false,
          requiresGateway: true,
          gatewayUrl: shortRes.url,
          discordId,
          username,
          expiresInHours: 26,
        });
      }

      const tokenTtl = hasTimedAdFree
        ? Math.max(60000, timedAdFreeUntil - now)
        : permanentBooster
          ? 3650 * 24 * 60 * 60 * 1000
          : weekendNoAds
            ? Math.max(60000, NO_ADS_UNTIL - now)
            : Math.max(60000, Number(adPass.expiresAt) - now);
      const tokenExpiresAt = hasTimedAdFree
        ? timedAdFreeUntil
        : permanentBooster
          ? null
          : weekendNoAds
            ? NO_ADS_UNTIL
            : Number(adPass.expiresAt);
      const token = await issueAccessToken(env, discordId, tokenTtl);
      if (!token) return json({ ok: false, error: 'session_unavailable' }, 503);
      const wasMember = Boolean(await kvGet(env, `member:${discordId}`));
      const appUsers = (await kvGet(env, 'stats:users')) || [];
      if (Array.isArray(appUsers) && !appUsers.includes(discordId)) {
        appUsers.push(discordId);
        await kvPut(env, 'stats:users', appUsers);
      }
      let deviceLinked = false;
      if (deviceCode) {
        deviceLinked = await deviceApprove(env, deviceCode, discordId, username, token);
      }
      let announced = wasMember;
      if (!wasMember) {
        try {
          announced = await notifyAuthorization(env, discordId);
        } catch (err) {
          console.warn('[authorize] notify failed:', err?.message || err);
        }
      }
      if (announced) {
        await kvPut(env, `member:${discordId}`, { discordId, username, verifiedAt: now });
      }
      return json({
        ok: true,
        member: true,
        booster: isBooster,
        weekendNoAds: weekendNoAds && !permanentBooster,
        requiresGateway: false,
        lifetime: permanentBooster,
        discordId,
        username,
        expiresAt: tokenExpiresAt,
        provider: 'discord',
        deviceLinked,
      });
    }

    if (pathname === '/api/auth/gateway/callback' && request.method === 'GET') {
      const nonce = (url.searchParams.get('nonce') || '').trim();
      if (!/^[a-f0-9]{16,64}$/i.test(nonce)) {
        return redirectNoStore(`${url.origin}/login?auth_error=invalid_gateway_token`);
      }
      const gw = await kvGet(env, `gw:${nonce}`);
      if (!gw || !gw.discordId) {
        return redirectNoStore(`${url.origin}/login?auth_error=gateway_expired`);
      }
      const now = Date.now();
      if (now < Number(gw.minWaitAt || 0)) {
        return redirectNoStore(`${url.origin}/login?auth_error=gateway_too_fast`);
      }
      await kvDelete(env, `gw:${nonce}`);

      const expiresAt = now + AD_PASS_TTL_MS;
      await kvPut(
        env,
        `adpass:${gw.discordId}`,
        { discordId: gw.discordId, username: gw.username || 'prime_user', grantedAt: now, expiresAt },
        Math.ceil(AD_PASS_TTL_MS / 1000) + 60
      );

      const token = await issueAccessToken(env, gw.discordId, AD_PASS_TTL_MS);
      if (token && gw.deviceCode) {
        await deviceApprove(env, gw.deviceCode, gw.discordId, gw.username || 'prime_user', token);
      }
      const wasMember = Boolean(await kvGet(env, `member:${gw.discordId}`));
      if (!wasMember) {
        try {
          const announced = await notifyAuthorization(env, gw.discordId);
          if (announced) {
            await kvPut(env, `member:${gw.discordId}`, { discordId: gw.discordId, username: gw.username || 'prime_user', verifiedAt: now });
          }
        } catch {}
      }
      const dcParam = gw.deviceCode ? `&deviceCode=${encodeURIComponent(gw.deviceCode)}` : '';
      return redirectNoStore(`${url.origin}/login?gateway=ok${dcParam}`);
    }

    if (pathname === '/api/auth/device/start' && request.method === 'POST') {
      if (!(await checkRateLimit(env, ip, 'device_start', 15, 60))) {
        return json({ ok: false, error: 'rate_limited' }, 429, { 'Retry-After': '60', 'Cache-Control': 'no-store' }, true);
      }
      const now = Date.now();
      const expiresIn = 600;
      const deviceCode = randomHex(12);
      const saved = await deviceCreate(env, deviceCode, now, now + expiresIn * 1000);
      if (!saved) {
        return json({ ok: false, error: 'storage_unavailable' }, 503, { 'Cache-Control': 'no-store' }, true);
      }
      const portalUrl = `${url.origin}/login?deviceCode=${deviceCode}`;
      return json({ deviceCode, loginUrl: portalUrl, portalUrl, expiresIn, interval: 2 }, 200, { 'Cache-Control': 'no-store' }, true);
    }

    if (pathname === '/api/auth/device/poll' && request.method === 'GET') {
      const code = (url.searchParams.get('code') || url.searchParams.get('deviceCode') || '').trim();
      if (!code) return json({ status: 'expired' }, 410, { 'Cache-Control': 'no-store' }, true);
      const row = await deviceGet(env, code);
      if (!row || row.expiresAt <= Date.now()) return json({ status: 'expired' }, 410, { 'Cache-Control': 'no-store' }, true);
      const portalUrl = `${url.origin}/login?deviceCode=${code}`;
      if (row.status === 'pending') return json({ status: 'pending', portalUrl }, 200, { 'Cache-Control': 'no-store' }, true);
      if (row.status === 'needs_checkpoint') return json({ status: 'needs_checkpoint', username: row.username, portalUrl }, 200, { 'Cache-Control': 'no-store' }, true);
      if (row.status === 'approved' && row.token) {
        return json({
          status: 'approved',
          token: row.token,
          user: {
            discordId: row.discordId || 'local',
            username: row.username || 'prime_user',
            status: 'active',
            valid: true,
            lifetime: true,
            banned: false,
            expiresAt: null,
            remainingSeconds: null,
            provider: 'discord',
            uses: 0,
          },
        }, 200, { 'Cache-Control': 'no-store' }, true);
      }
      return json({ status: 'expired' }, 410, { 'Cache-Control': 'no-store' }, true);
    }

    if (pathname === '/api/auth/verify' && request.method === 'POST') {
      if (!(await checkRateLimit(env, ip, 'auth_verify', 60, 60))) {
        return json({ valid: false, status: 'rate_limited', error: 'Rate limit exceeded' }, 429, { 'Retry-After': '60' }, true);
      }
      const body = await request.json().catch(() => ({}));
      const rawToken = String(body.token || '').trim();
      const access = await verifyAccessToken(env, rawToken);
      if (!access) {
        return json({ valid: false, status: 'not_found', error: 'Invalid session token' }, 404, {}, true);
      }
      const discordId = access.discordId;
      let check;
      try {
        check = await checkDiscordMember(env, discordId);
      } catch {
        return json({ valid: false, status: 'expired', error: 'Discord unavailable' }, 502, {}, true);
      }
      if (!check.ok) {
        return json(
          { valid: false, status: check.error === 'not_in_server' ? 'revoked' : 'expired', error: 'Not in Discord server' },
          check.error === 'not_in_server' ? 403 : 502,
          {},
          true
        );
      }
      const saved = await kvGet(env, `member:${discordId}`);
      const username = check.member?.user?.username || saved?.username || 'prime_user';
      const now = Date.now();
      const timedAdFreeUntil = TIMED_AD_FREE_DISCORD_IDS[discordId] || 0;
      const hasTimedAdFree = timedAdFreeUntil > now;
      const weekendNoAds = now < NO_ADS_UNTIL;
      const permanentBooster = AD_FREE_DISCORD_IDS.has(discordId) || hasTimedAdFree || (Array.isArray(check.member?.roles) && check.member.roles.includes(BOOSTER_ROLE_ID));
      const isBooster = permanentBooster || weekendNoAds;
      if (!isBooster) {
        const adPass = await kvGet(env, `adpass:${discordId}`);
        if (!adPass || Number(adPass.expiresAt) <= now) {
          return json(
            {
              valid: false,
              status: 'expired',
              error: '26-hour ad verification expired. Please re-verify.',
            },
            403,
            { 'Cache-Control': 'no-store' },
            true
          );
        }
        const remainingSeconds = Math.max(0, Math.floor((Number(adPass.expiresAt) - now) / 1000));
        return json({
          valid: true,
          status: 'active',
          discordId,
          username,
          booster: false,
          lifetime: false,
          banned: false,
          expiresAt: Number(adPass.expiresAt),
          remainingSeconds,
          provider: 'discord',
        }, 200, { 'Cache-Control': 'no-store' }, true);
      }
      return json({
        valid: true,
        status: 'active',
        discordId,
        username,
        booster: true,
        lifetime: true,
        banned: false,
        expiresAt: null,
        remainingSeconds: null,
        provider: 'discord',
      }, 200, { 'Cache-Control': 'no-store' }, true);
    }

    // Full-page Cloudflare Turnstile gate for HTML page visits without clearance cookie
    if (!pathname.startsWith('/api/') && !isStaticAsset) {
      const cookies = parseCookies(request);
      const clearance = cookies.pc_cf_clearance;
      const cleared = clearance ? await verifyClearance(env, clearance, ip) : false;
      if (!cleared) {
        const rayId = request.headers.get('cf-ray') || randomHex(8);
        return new Response(challengeHtml(url.host, rayId), {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            'X-Robots-Tag': 'noindex, nofollow',
            ...SECURITY_HEADERS,
          },
        });
      }
    }

    return env.ASSETS.fetch(request);
  },
};
