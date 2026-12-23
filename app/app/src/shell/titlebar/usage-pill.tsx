import { createEffect, createMemo, createSignal, Show, onCleanup } from "solid-js"
import { usePlatform } from "@/runtime/platform/platform"
import { ServerConnection } from "@/runtime/server/registry"
import { useGlobal } from "@/runtime/server/runtime"
import { useWorkspaceLocation } from "@/workspaces/location"
import { useDialog } from "@opencode/ui/context/dialog"

type TodayTokens = {
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
}

type LeftInfo = {
  value: number
  reached: boolean
  leftAmt?: number
  resetsAt?: number
  detail: string
}

function formatTokens(value: number) {
  const n = Number(value) || 0
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B"
  if (n >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M"
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K"
  return String(Math.round(n))
}

/** Titlebar status pill: today's tokens, remaining allowance, and reset progress. */
export function TitlebarUsagePill() {
  const platform = usePlatform()
  const global = useGlobal()
  const dialog = useDialog()

  let workspaceLocation: ReturnType<typeof useWorkspaceLocation> | undefined
  try {
    workspaceLocation = useWorkspaceLocation()
  } catch {}
  const loc = () => {
    try {
      return workspaceLocation?.().ref
    } catch {
      return undefined
    }
  }

  const ctx = createMemo(() => {
    for (const conn of global.servers.list()) {
      const server = global.serverCtx(ServerConnection.key(conn))
      if (server) return server
    }
    return undefined
  })

  const [resetting, setResetting] = createSignal(false)
  const [today, setToday] = createSignal<TodayTokens | null>(null)
  const [left, setLeft] = createSignal<LeftInfo | null>(null)
  const [note, setNote] = createSignal("")
  const [fbBusy, setFbBusy] = createSignal(false)
  let refresh = () => {}
  let resetTimer: ReturnType<typeof setTimeout> | undefined
  const clearResetTimer = () => {
    if (resetTimer) {
      clearTimeout(resetTimer)
      resetTimer = undefined
    }
  }
  const armResetTimer = () => {
    clearResetTimer()
    resetTimer = setTimeout(() => {
      resetTimer = undefined
      setResetting(false)
      flash("Reset timed out")
    }, 360_000)
  }

  let flashTimer: ReturnType<typeof setTimeout> | undefined
  const flash = (message: string) => {
    setNote(message)
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = setTimeout(() => {
      flashTimer = undefined
      setNote("")
    }, 3500)
  }
  onCleanup(() => {
    if (flashTimer) clearTimeout(flashTimer)
    clearResetTimer()
  })

  const doReset = () => {
    if (resetting()) return
    const reset = platform.resetUsage
    if (!reset) {
      flash("Reset unavailable")
      return
    }
    clearResetTimer()
    setNote("")
    setResetting(true)
    void Promise.resolve()
      .then(() => reset())
      .then((result) => {
        if (!result) {
          clearResetTimer()
          setResetting(false)
          flash("Reset failed")
          return
        }
        if (result.status === "started") {
          armResetTimer()
          return
        }
        clearResetTimer()
        setResetting(false)
        if (result.status === "done") {
          refresh()
          return
        }
        flash(result.status === "missing" ? "Reset unavailable" : "Reset failed")
      }, () => {
        clearResetTimer()
        setResetting(false)
        flash("Reset failed")
      })
  }

  const openFreebuff = () => {
    if (fbBusy() || resetting()) return
    setFbBusy(true)
    void import("@/providers/connect/dialog")
      .then(({ DialogConnectProvider, useProviderConnectController }) => {
        const controller = useProviderConnectController()
        controller.select("freebuff")
        let directory: string | undefined
        try {
          directory = workspaceLocation?.()?.ref?.directory
        } catch {}
        void dialog.show(() => <DialogConnectProvider controller={controller as never} directory={directory} />)
      })
      .catch(() => flash("Freebuff sign-in unavailable"))
      .finally(() => setFbBusy(false))
  }

  createEffect(() => {
    const server = ctx()
    if (!server) return
    let alive = true

    const load = () => {
      const ref = loc()
      if (!ref) return
      void server.data.location.usage.sync(ref).catch(() => undefined)
      const from = new Date()
      from.setHours(0, 0, 0, 0)
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      void server.sdk.api.experimental.session
        .stats({ from: from.getTime(), to: Date.now(), timezone })
        .then((stats) => {
          if (!alive || !stats?.tokens) return
          const tokens = stats.tokens
          setToday({
            input: tokens.input || 0,
            output: tokens.output || 0,
            reasoning: tokens.reasoning || 0,
            cacheRead: tokens.cache?.read || 0,
            cacheWrite: tokens.cache?.write || 0,
          })
        }, () => undefined)
    }

    refresh = load
    load()
    const timer = setInterval(() => {
      if (!document.hidden) load()
    }, 30_000)
    onCleanup(() => {
      alive = false
      clearInterval(timer)
      if (refresh === load) refresh = () => {}
    })
  })

  createEffect(() => {
    const server = ctx()
    const ref = loc()
    let info: ReturnType<typeof server.data.location.usage.limits> | null | undefined
    try {
      info = server && ref ? server.data.location.usage.limits(ref) : undefined
    } catch {
      info = undefined
    }
    if (!info) {
      setLeft(null)
      return
    }
    if (info.go?.rolling) {
      const meter = info.go.rolling
      const percent = Math.max(0, Math.min(100, Number(meter.percent) || 0))
      const value = Math.max(0, Math.round(100 - percent))
      setLeft({
        value,
        reached: meter.limited || value <= 0,
        resetsAt: meter.resetsAt,
        detail: "OpenCode Go rolling allowance",
      })
      return
    }
    let best: (LeftInfo & { frac: number }) | undefined
    for (const budget of info.budgets) {
      const limit = Number(budget.limit) || 0
      if (limit <= 0) continue
      const leftAmt = Math.max(0, limit - (Number(budget.spent) || 0))
      const frac = leftAmt / limit
      if (!best || frac < best.frac) {
        best = {
          frac,
          value: Math.max(0, Math.min(100, Math.round(frac * 100))),
          reached: leftAmt <= 0,
          leftAmt,
          resetsAt: budget.resetsAt,
          detail: "Model budget",
        }
      }
    }
    setLeft(best ? { value: best.value, reached: best.reached, leftAmt: best.leftAmt, resetsAt: best.resetsAt, detail: best.detail } : null)
  })

  createEffect(() => {
    const onStarted = platform.onUsageResetStarted?.(() => {
      setResetting(true)
      armResetTimer()
    })
    const finished = (platform as { onUsageResetFinished?: (listener: (event: { success: boolean }) => void) => () => void })
      .onUsageResetFinished
    const onFinished = finished?.((event) => {
      clearResetTimer()
      setResetting(false)
      if (event.success !== false) refresh()
    })
    onCleanup(() => {
      clearResetTimer()
      onStarted?.()
      onFinished?.()
    })
  })

  const total = createMemo(() => {
    const t = today()
    return t ? t.input + t.output + t.reasoning + t.cacheRead + t.cacheWrite : null
  })

  const label = createMemo(() => {
    if (resetting()) return "Resetting…"
    const value = total()
    return value == null ? "Today --" : `Today ${formatTokens(value)}`
  })

  const detail = createMemo(() => {
    if (resetting()) return "Usage reset in progress"
    const t = today()
    const l = left()
    const value = total()
    if (value == null && !l) return "Usage data loading…"
    const parts: string[] = []
    if (t && value != null) {
      parts.push(
        `Tokens today: ${value.toLocaleString("en-US")} (in ${t.input.toLocaleString("en-US")} · out ${t.output.toLocaleString(
          "en-US",
        )} · reasoning ${t.reasoning.toLocaleString("en-US")} · cache ${(t.cacheRead + t.cacheWrite).toLocaleString("en-US")})`,
      )
    } else {
      parts.push("Tokens today: unavailable")
    }
    if (l) {
      let line = `${l.detail} left: ${l.value}%${l.leftAmt != null ? ` ($${l.leftAmt.toFixed(2)})` : ""}`
      if (l.resetsAt) {
        try {
          line += ` · resets ${new Date(l.resetsAt).toLocaleString()}`
        } catch {}
      }
      parts.push(line)
    }
    return parts.join("\n")
  })

  return (
    <div
      data-slot="prime-usage-pill"
      data-state={resetting() ? "resetting" : "idle"}
      class="flex h-7 shrink-0 select-none items-center gap-1.5 rounded-full border border-v2-border-border-base bg-v2-background-bg-base px-2.5 text-[11px] leading-none text-v2-text-text-muted tabular-nums"
      classList={{
        "animate-pulse": resetting(),
        "text-v2-text-text-accent": resetting(),
        "text-v2-state-fg-danger": !resetting() && !!left()?.reached,
      }}
      style="margin-inline-start:6px;margin-inline-end:6px;-webkit-app-region:no-drag;app-region:no-drag"
      title={detail()}
      aria-label={resetting() ? "Resetting usage" : left() ? "Usage today" : "Usage"}
    >
      <span>{label()}</span>
      <Show when={!resetting() && total() != null && left()}>
        <span style="opacity:.4">·</span>
      </Show>
      <Show when={!resetting() && left()}>
        {(info) => <span>{info().reached ? "Left 0%" : `Left ${info().value}%`}</span>}
      </Show>
      <button
        type="button"
        title={fbBusy() ? "Opening Freebuff sign-in…" : resetting() ? "Sign in to Freebuff after reset finishes" : "Sign in to Freebuff"}
        aria-label={fbBusy() ? "Opening Freebuff sign-in…" : "Sign in to Freebuff"}
        disabled={fbBusy() || resetting()}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          openFreebuff()
        }}
        style={{
          display: "inline-flex",
          "align-items": "center",
          height: "18px",
          margin: "0",
          padding: "0 6px",
          border: "0",
          "border-radius": "9999px",
          background: "transparent",
          color: "inherit",
          font: "inherit",
          "font-size": "10px",
          "line-height": "18px",
          cursor: fbBusy() || resetting() ? "default" : "pointer",
          opacity: fbBusy() || resetting() ? 0.55 : 1,
          "-webkit-app-region": "no-drag",
          "app-region": "no-drag",
        }}
      >
        Freebuff
      </button>
      <button
        type="button"
        title={resetting() ? "Resetting…" : note() || "Reset usage"}
        aria-label={resetting() ? "Resetting usage" : note() || "Reset usage"}
        disabled={resetting()}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          doReset()
        }}
        style={{
          display: "inline-flex",
          "align-items": "center",
          "justify-content": "center",
          width: "18px",
          height: "18px",
          margin: "0 -3px 0 0",
          padding: "0",
          border: "0",
          "border-radius": "9999px",
          background: "transparent",
          color: "inherit",
          font: "inherit",
          "font-size": "13px",
          "line-height": "1",
          cursor: resetting() ? "default" : "pointer",
          opacity: resetting() ? 0.45 : 1,
          "-webkit-app-region": "no-drag",
          "app-region": "no-drag",
        }}
      >
        {resetting() ? "…" : note() ? "!" : "↻"}
      </button>
    </div>
  )
}
