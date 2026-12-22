// OpenCode V2 plugin: starts a loopback Freebuff bridge and registers its
// models as a normal OpenAI-compatible provider.

import crypto from "node:crypto"
import { createBridge } from "../../../src/bridge"
import { authorizeFreebuffLogin } from "../../../src/login"
import { FALLBACK_MODELS } from "../../../src/models"
import { contentToText } from "../../../src/util"
import type { BridgeHandle, ChatMessage, FreebuffModel } from "../../../src/types"

interface ProviderEditor {
  get: (id: string) => unknown
  add: (value: unknown) => void
}

interface TitleEvent {
  model?: { providerID?: string }
  messages?: ChatMessage[]
  result?: string
}

interface HttpRequestEvent {
  sessionID?: string
  kind?: string
  request: { headers: { set: (name: string, value: string) => void } }
}

interface IntegrationEditor {
  update: (id: string, editor: (integration: { name: string }) => void) => void
  method: {
    update: (input: {
      integrationID: string
      method: { id: string; type: "oauth"; label: string }
      authorize: () => Promise<unknown>
      label?: (value: { metadata?: Record<string, unknown> } | undefined) => string | undefined
    }) => void
  }
}

interface PluginContext {
  provider: {
    transform: (editor: (editor: ProviderEditor) => void | Promise<void>) => Promise<unknown>
    reload: () => Promise<unknown>
  }
  integration?: {
    transform: (editor: (editor: IntegrationEditor) => void | Promise<void>) => Promise<unknown>
  }
  session: {
    hook: <T>(
      name: string,
      handler: (event: T) => void,
      options?: { providerID?: string },
    ) => Promise<unknown>
  }
}

interface PluginState {
  generation: string
  users: number
  ready: Promise<BridgeHandle> | null
}

// The plugin can be loaded globally and, inside this repo, locally too. Share
// one bridge across all instances in the same OpenCode server process. The
// generation makes a hot-reloaded module ignore state left by the old module.
const STATE = Symbol.for("freebuff.opencode.state")
const GENERATION = crypto.randomBytes(8).toString("hex")
const globalState = globalThis as unknown as Record<symbol, PluginState | undefined>

function toModel(model: FreebuffModel, fallback: Partial<FreebuffModel> = {}): Record<string, unknown> {
  return {
    id: model.id,
    modelID: model.id,
    providerID: "freebuff",
    name: model.name || fallback.name || model.id,
    // Chat stays text in / text out because the official CLI owns its tool
    // runtime. Reasoning and tool activity still stream through
    // `reasoning_content` deltas.
    capabilities: {
      tools: false,
      input: ["text"],
      output: ["text"],
    },
    compatibility: { reasoningField: "reasoning_content" },
    variants: [],
    time: { released: 0 },
    cost: [],
    status: "active",
    enabled: true,
    limit: {
      context: fallback.contextWindow || 200_000,
      output: 32_000,
    },
  }
}

// Title generation would otherwise launch a whole Freebuff CLI session just to
// name a chat. Derive it locally from the first user message instead.
function localTitle(messages: unknown): string {
  const user = [...(Array.isArray(messages) ? messages as ChatMessage[] : [])]
    .reverse()
    .find((message) => message?.role === "user")
  const raw = contentToText(user?.content)
  const wrapped = raw.match(/<message>([\s\S]*?)<\/message>/)
  const text = (wrapped ? wrapped[1] : raw).replace(/\s+/g, " ").trim()
  return text.slice(0, 60) || "New session"
}

async function register(ctx: PluginContext): Promise<BridgeHandle> {
  const apiKey = crypto.randomBytes(24).toString("hex")
  const bridge = await createBridge({
    port: 0,
    host: "127.0.0.1",
    apiKey,
    log: (kind, message) => console.error(`[freebuff:${kind}] ${message}`),
  })
  const address = bridge.address()
  const port = typeof address === "object" && address ? address.port : 0

  const info = {
    id: "freebuff",
    name: "Freebuff",
    integrationID: "freebuff",
    activation: "enabled",
    package: "@opencode/ai/providers/openai-compatible",
    settings: {
      baseURL: `http://127.0.0.1:${port}/v1`,
      apiKey,
      headerTimeout: 600_000,
      chunkTimeout: false,
    },
  }

  const fallbackByKey = new Map(FALLBACK_MODELS.map((model) => [model.key, model]))
  // The bridge only lists models this signed-in Freebuff account can actually
  // start; a locked/premium row never appears for a free account, and a
  // signed-out account sees no Freebuff models.
  const source = { models: [] as Array<Record<string, unknown>> }

  const fetchModels = async (timeoutMs: number): Promise<Array<Record<string, unknown>> | null> => {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/v1/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!response.ok) return null
      const listed = await response.json() as { data?: Array<{ id?: unknown; name?: unknown; key?: unknown }> }
      const rows = Array.isArray(listed.data) ? listed.data : []
      return rows.flatMap((row) => {
        if (typeof row?.id !== "string" || !row.id) return []
        const key = typeof row.key === "string" ? row.key : ""
        const name = typeof row.name === "string" && row.name ? row.name : row.id
        return [toModel({ id: row.id, key, name } as FreebuffModel, fallbackByKey.get(key) || {})]
      })
    } catch {
      return null
    }
  }

  // Resolve the account's catalog once before registering the provider so the
  // first model query (CLI `models`, app boot) already sees the right list.
  const initial = await fetchModels(10_000)
  if (initial) source.models = initial

  await ctx.provider.transform((editor) => {
    if (!editor.get("freebuff")) editor.add({ info, models: source.models })
  })

  const signature = (models: Array<Record<string, unknown>>) =>
    models.map((model) => `${String(model.id)}|${String(model.name)}`).join("\n")

  let closed = false
  const refresh = async () => {
    if (closed) return
    const next = await fetchModels(15_000)
    if (!next || closed) return
    if (signature(next) === signature(source.models)) return
    source.models = next
    await ctx.provider.reload()
  }

  // Poll the local bridge so a fresh `freebuff login`, logout, or plan change
  // updates the provider without restarting Prime Code. The bridge caches the
  // upstream catalog itself, so normal polls stay local and cheap.
  void refresh()
  const timer = setInterval(() => { void refresh() }, 5_000)
  ;(timer as { unref?: () => void }).unref?.()

  const originalClose = bridge.close.bind(bridge)
  return {
    ...bridge,
    async close() {
      closed = true
      clearInterval(timer)
      await originalClose()
    },
  }
}

export default {
  id: "freebuff",
  async setup(ctx: PluginContext): Promise<() => Promise<void> | void> {
    // Expose a provider sign-in method that drives `freebuff login`, so each
    // user approves their own account from the Providers settings.
    try {
      if (ctx.integration) {
        await ctx.integration.transform((editor) => {
          editor.update("freebuff", (integration) => {
            integration.name = "Freebuff"
          })
          editor.method.update({
            integrationID: "freebuff",
            method: { id: "freebuff-login", type: "oauth", label: "Sign in with Freebuff" },
            authorize: authorizeFreebuffLogin,
            label: (value) => {
              const email = typeof value?.metadata?.email === "string" ? value.metadata.email : ""
              return email ? `Freebuff: ${email}` : "Freebuff"
            },
          })
        })
      }
    } catch {
      // Older plugin contexts may not expose integrations; CLI sign-in still works.
    }

    // This hook is per plugin instance/location, so register it every time.
    // It avoids a slow official-CLI round trip just to name a session.
    try {
      await ctx.session.hook("title", (event: TitleEvent) => {
        if (event.model?.providerID !== "freebuff") return
        event.result = localTitle(event.messages)
      })
    } catch {
      // Older plugin contexts may not expose session hooks; chat still works.
    }

    // Tag each real turn with its OpenCode session so the bridge can resume the
    // matching Freebuff chat on the next message. Auxiliary kinds are marked so
    // the bridge can reject them without spending a metered CLI session.
    try {
      await ctx.session.hook("http.request", (event: HttpRequestEvent) => {
        const kind = event.kind || "unknown"
        event.request.headers.set("x-freebuff-kind", kind)
        if (kind === "primary" && event.sessionID) {
          event.request.headers.set("x-freebuff-session", event.sessionID)
        }
      }, { providerID: "freebuff" })
    } catch {
      // Session continuity is best effort; untagged requests still work.
    }

    let state = globalState[STATE]
    if (!state || state.generation !== GENERATION) {
      state = { generation: GENERATION, users: 0, ready: null }
      globalState[STATE] = state
    }
    state.users += 1

    if (!state.ready) state.ready = register(ctx)

    let bridge: BridgeHandle
    try {
      bridge = await state.ready
    } catch (error) {
      state.users -= 1
      if (globalState[STATE] === state && state.users === 0) delete globalState[STATE]
      throw error
    }

    return () => {
      state.users -= 1
      if (globalState[STATE] === state && state.users === 0) {
        delete globalState[STATE]
        return bridge.close()
      }
    }
  },
}
