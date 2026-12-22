// The only place this app talks to the account service. Every call is bounded, every failure is a value.

const API_BASE = "https://getprimecode.pages.dev"
const TIMEOUT_MS = 8_000

export interface AccountUser {
  discordId: string
  username: string
  globalName?: string
  avatarUrl?: string
  status: string
  valid: boolean
  lifetime: boolean
  banned: boolean
  expiresAt: string | null
  remainingSeconds: number | null
  provider?: string
  uses?: number
  token?: string
}

export interface DeviceStart {
  deviceCode: string
  loginUrl: string
  portalUrl: string
  expiresIn: number
  interval: number
}

export type VerifyOutcome =
  | { kind: "valid"; user: AccountUser }
  | { kind: "expired"; user?: AccountUser; error?: string }
  | { kind: "blocked"; reason: "banned" | "revoked" | "not_found"; error?: string }
  | { kind: "rate_limited" }
  | { kind: "unreachable" }

export type PollOutcome =
  | { kind: "pending" | "checkpoint"; username?: string; portalUrl?: string; message?: string }
  | { kind: "approved"; token: string; user: AccountUser }
  | { kind: "expired" | "consumed" }
  | { kind: "banned"; error?: string }
  | { kind: "rate_limited" }
  | { kind: "unreachable" }

type Raw = Record<string, unknown>

export async function startDevice(
  signal?: AbortSignal,
): Promise<{ ok: true; device: DeviceStart } | { ok: false; status: number }> {
  const result = await request("/api/auth/device/start", { method: "POST", body: "{}" }, signal)
  const data = result.data as Raw | undefined
  if (!result.ok || typeof data?.deviceCode !== "string") return { ok: false, status: result.status }
  return {
    ok: true,
    device: {
      deviceCode: data.deviceCode,
      loginUrl: text(data.loginUrl),
      portalUrl: text(data.portalUrl),
      expiresIn: number(data.expiresIn, 600),
      interval: number(data.interval, 2),
    },
  }
}

export async function pollDevice(code: string, signal?: AbortSignal): Promise<PollOutcome> {
  const result = await request(`/api/auth/device/poll?code=${encodeURIComponent(code)}`, { method: "GET" }, signal)
  if (result.status === 429) return { kind: "rate_limited" }
  const data = result.data as Raw | undefined
  if (result.network || !data) return { kind: "unreachable" }

  const status = typeof data.status === "string" ? data.status : ""
  if (result.status === 200 && status === "approved" && typeof data.token === "string") {
    return { kind: "approved", token: data.token, user: readUser(data.user as Raw, data.token) }
  }
  if (result.status === 200 && (status === "pending" || status === "needs_checkpoint")) {
    return {
      kind: status === "pending" ? "pending" : "checkpoint",
      username: typeof data.username === "string" ? data.username : undefined,
      portalUrl: typeof data.portalUrl === "string" ? data.portalUrl : undefined,
      message: typeof data.message === "string" ? data.message : undefined,
    }
  }
  if (result.status === 403 && status === "banned") return { kind: "banned", error: text(data.error) || undefined }
  if (result.status === 410) return { kind: status === "consumed" ? "consumed" : "expired" }
  return { kind: "unreachable" }
}

export async function verifyToken(token: string, signal?: AbortSignal): Promise<VerifyOutcome> {
  const result = await request("/api/auth/verify", { method: "POST", body: JSON.stringify({ token }) }, signal)
  const data = result.data as Raw | undefined
  if (result.status === 429) return { kind: "rate_limited" }
  if (result.network || !data) return { kind: "unreachable" }

  const status = typeof data.status === "string" ? data.status : ""
  const error = text(data.error) || undefined

  // Access is valid only on this exact pair; a 200 that says anything else is not access.
  if (result.status === 200 && data.valid === true && status === "active") {
    return { kind: "valid", user: readUser(data, token) }
  }
  if (status === "expired") return { kind: "expired", user: readUser(data, token), error }
  if (status === "banned" || status === "revoked" || status === "not_found") {
    return { kind: "blocked", reason: status, error }
  }
  if (result.status === 401 || result.status === 403) return { kind: "expired", user: readUser(data, token), error }
  if (result.status === 404) return { kind: "blocked", reason: "not_found", error }
  // The service answered about this token and said it is not valid; that is an expiry, not an outage.
  if (result.status === 200 && data.valid === false) return { kind: "expired", user: readUser(data, token), error }
  return { kind: "unreachable" }
}

async function request(path: string, init: RequestInit, signal?: AbortSignal) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const cancel = () => controller.abort()
  signal?.addEventListener("abort", cancel, { once: true })
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
      signal: controller.signal,
      credentials: "omit",
      cache: "no-store",
    })
    const body = await response.text()
    return { ok: response.ok, status: response.status, data: parse(body), network: false }
  } catch {
    return { ok: false, status: 0, data: undefined, network: true }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", cancel)
  }
}

function parse(body: string): Raw | undefined {
  if (!body) return undefined
  try {
    const value = JSON.parse(body)
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Raw
    return undefined
  } catch {
    return undefined
  }
}

function readUser(data: Raw | undefined, token: string): AccountUser {
  const source = data ?? {}
  return {
    discordId: text(source.discordId),
    username: text(source.username),
    globalName: text(source.globalName) || undefined,
    avatarUrl: text(source.avatarUrl) || undefined,
    status: text(source.status) || "active",
    valid: source.valid === true,
    lifetime: source.lifetime === true,
    banned: source.banned === true,
    expiresAt: typeof source.expiresAt === "string" ? source.expiresAt : null,
    remainingSeconds: typeof source.remainingSeconds === "number" ? source.remainingSeconds : null,
    provider: text(source.provider) || text(source.lastProvider) || undefined,
    uses: typeof source.uses === "number" ? source.uses : undefined,
    token,
  }
}

function text(value: unknown) {
  return typeof value === "string" ? value : ""
}

function number(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback
}
