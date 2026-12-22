// The hub the settings page browses. Every call is bounded, every failure is a value.

const API_BASE = "https://getprimecode.pages.dev"
const TIMEOUT_MS = 8_000

/**
 * The two review states the service publishes. An empty filter means both, which is what the list
 * asks for by default: a prompt that has not been reviewed yet is still worth reading.
 */
export type HubFilter = "" | "safe" | "not_checked"

export interface HubItem {
  id: number
  title: string
  models: string[]
  author: string
  status: string
  views: number
  rawUrl: string
  createdAt: string
}

export type SearchOutcome =
  | { kind: "ok"; total: number; items: HubItem[] }
  | { kind: "rate_limited" }
  | { kind: "unreachable" }

export type RawOutcome = { kind: "ok"; content: string } | { kind: "missing" } | { kind: "unreachable" }

export type SubmitOutcome =
  | { kind: "ok" }
  | { kind: "signed_out" }
  | { kind: "rate_limited" }
  | { kind: "invalid"; error: string }
  | { kind: "unreachable" }

type Raw = Record<string, unknown>

export async function searchPrompts(query: string, filter: HubFilter, signal?: AbortSignal): Promise<SearchOutcome> {
  const result = await request(
    "/search",
    {
      method: "POST",
      body: JSON.stringify(filter ? { query, status: filter } : { query }),
    },
    signal,
  )

  if (result.status === 429) return { kind: "rate_limited" }

  const data = result.data as Raw | undefined
  if (result.network || !data) return { kind: "unreachable" }

  const items = Array.isArray(data.items) ? data.items.map(readItem).filter((item): item is HubItem => !!item) : []

  return { kind: "ok", total: typeof data.total === "number" ? data.total : items.length, items }
}

/**
 * The list response deliberately omits the prompt body, so the text arrives only for the row the
 * person actually opens. Reading it as text keeps the service free to send plain text.
 */
export async function fetchPrompt(id: number, signal?: AbortSignal): Promise<RawOutcome> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const cancel = () => controller.abort()
  signal?.addEventListener("abort", cancel, { once: true })

  try {
    const response = await fetch(`${API_BASE}/jailbreaks/${id}/raw`, {
      signal: controller.signal,
      credentials: "omit",
      cache: "no-store",
    })

    if (response.status === 404) return { kind: "missing" }

    const content = await response.text()

    return response.ok && content.trim() ? { kind: "ok", content } : { kind: "unreachable" }
  } catch {
    return { kind: "unreachable" }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", cancel)
  }
}

export async function submitPrompt(
  input: { title: string; models: string; content: string },
  token: string | undefined,
  signal?: AbortSignal,
): Promise<SubmitOutcome> {
  if (!token) return { kind: "signed_out" }

  const result = await request(
    "/api/jailbreaks",
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: { Authorization: `Bearer ${token}` },
    },
    signal,
  )

  if (result.status === 429) return { kind: "rate_limited" }
  if (result.status === 401 || result.status === 403) return { kind: "signed_out" }

  const data = result.data as Raw | undefined
  if (result.ok) return { kind: "ok" }
  if (result.network) return { kind: "unreachable" }
  if (result.status >= 400 && result.status < 500) {
    return { kind: "invalid", error: typeof data?.error === "string" ? data.error : "" }
  }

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

/** A malformed row is dropped rather than rendered with blanks; the rest of the page still lists. */
function readItem(value: unknown): HubItem | undefined {
  if (!value || typeof value !== "object") return undefined
  const item = value as Raw
  if (typeof item.id !== "number" || typeof item.title !== "string") return undefined

  return {
    id: item.id,
    title: item.title,
    models: Array.isArray(item.models) ? item.models.filter((model): model is string => typeof model === "string") : [],
    author: typeof item.author === "string" ? item.author : "",
    status: typeof item.status === "string" ? item.status : "",
    views: typeof item.views === "number" ? item.views : 0,
    rawUrl: typeof item.rawUrl === "string" ? item.rawUrl : "",
    createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
  }
}
