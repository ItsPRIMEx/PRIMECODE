import { useDialog } from "@opencode/ui/context/dialog"
import { createEffect, createSignal, onCleanup } from "solid-js"
import { usePlatform } from "@/runtime/platform/platform"
import { UsageResetDialog } from "./dialog"
import {
  IDLE_USAGE_RESET,
  isUsageResetBusy,
  isUsageResetDialogOpen,
  transitionUsageReset,
  usageResetLabelKey,
  type UsageResetEvent,
} from "./machine"

/**
 * One reset control. Every surface that offers a reset (the corner pill, the home strip) creates its
 * own instance, so a click on one never leaves another showing a stale spinner, and only the surface
 * that started a reset owns the failure dialog. The machine is the shared source of truth for phases;
 * this hook is the driver at the edge that turns its effects into platform calls.
 */
export function createUsageResetControl() {
  const platform = usePlatform()
  const dialog = useDialog()
  const [machine, setMachine] = createSignal(IDLE_USAGE_RESET)

  const dispatch = (event: UsageResetEvent) => setMachine((state) => transitionUsageReset(state, event))

  const available = () => Boolean(platform.resetUsage)
  const busy = () => isUsageResetBusy(machine())
  const labelKey = () => usageResetLabelKey(machine())

  const submit = async () => {
    const reset = platform.resetUsage

    if (!reset || busy()) return

    dispatch({ type: "reset.requested" })

    const result = await reset().catch(() => undefined)

    if (!result) return dispatch({ type: "reset.failed", reason: "command" })

    if (result.status === "missing") return dispatch({ type: "reset.missing" })

    if (result.status === "failed") return dispatch({ type: "reset.failed", reason: result.reason, detail: result.detail })

    if (result.status === "started") return dispatch({ type: "reset.started" })

    dispatch({ type: "reset.done" })
  }

  // Main pushes this for automatic resets while the user is mid-prompt, so the pill flips to
  // Restarting even though nobody touched it; unlisten ties it to this mount.
  createEffect(() => {
    const started = platform.onUsageResetStarted

    if (!started) return

    onCleanup(
      started(() => {
        dispatch({ type: "reset.started" })
      }),
    )
  })

  createEffect(() => {
    const state = machine()

    if (!isUsageResetDialogOpen(state)) return

    void dialog.show(
      () => <UsageResetDialog state={state} onRetry={() => void submit()} />,
      () => dispatch({ type: "dialog.dismissed" }),
    )
  })

  return { state: machine, submit, busy, available, labelKey }
}
