/**
 * Cloudflare KV + local in-memory fallback store for Prime Code.
 * Avoids node:sqlite so the app runs natively on Cloudflare Workers.
 */
import { getCloudflareContext } from '@opennextjs/cloudflare';

const localMemory = globalThis.__pcLocalKv || new Map();
globalThis.__pcLocalKv = localMemory;

async function getKv() {
  try {
    const ctx = await getCloudflareContext({ async: true });
    if (ctx?.env?.PRIME_CODE_KV) return ctx.env.PRIME_CODE_KV;
  } catch {}
  return null;
}

export async function kvGet(key) {
  const kv = await getKv();
  if (kv) {
    const raw = await kv.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const entry = localMemory.get(key);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    localMemory.delete(key);
    return null;
  }
  return entry.value;
}

export async function kvPut(key, value, ttlSeconds = null) {
  const kv = await getKv();
  if (kv) {
    const opts = ttlSeconds ? { expirationTtl: Math.max(60, Math.floor(ttlSeconds)) } : undefined;
    await kv.put(key, JSON.stringify(value), opts);
    return;
  }
  localMemory.set(key, {
    value,
    expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
  });
}

export function log(event, detail = null) {
  console.log(`[prime-code] ${event}`, detail ? JSON.stringify(detail) : '');
}
