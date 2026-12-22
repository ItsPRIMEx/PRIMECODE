// How long a mounted session composer may wait to become primeable (draft loaded, no request dock or dialog)
// before it stops trying to take prime.
export const PRIME_HANDOFF_TIMEOUT_MS = 10_000

// Frames that found the composer gone or hidden after it looked ready, before the attempt gives up.
export const REAL_PRIME_RETRY_LIMIT = 3

export type PreparingPrime = "claiming" | "primeed" | "blurred"

// Prime for the routed session, across the pending session's composer and the session composer that replaces it.
// `target` is the routed session ID; the machine lives under one server, so the ID alone names the session.
// `attempt` advances on every phase change, so a late frame or timer from an earlier phase is ignored.
//
// - `idle`: nothing to do until a session composer mounts, which then takes prime (opening a session).
// - `preparing`: the pending session's composer is shown. `claiming` is its first prime frame in flight.
// - `handoff`: the pending composer unmounted while it held prime; the session composer takes prime and `cursor` when it mounts.
// - `declined`: the user had left the pending composer; the session composer that replaces it leaves prime alone.
// - `pending-real`: the session composer is mounted and waits until it can take prime.
// - `primeing-real`: its prime frame is in flight.
export type ComposerPrimeState =
  | { readonly status: "idle"; readonly target: string | undefined; readonly attempt: number }
  | { readonly status: "preparing"; readonly target: string; readonly attempt: number; readonly prime: PreparingPrime }
  | { readonly status: "handoff"; readonly target: string; readonly attempt: number; readonly cursor: number }
  | { readonly status: "declined"; readonly target: string; readonly attempt: number }
  | {
      readonly status: "pending-real"
      readonly target: string
      readonly attempt: number
      readonly cursor: number | undefined
      readonly retries: number
    }
  | {
      readonly status: "primeing-real"
      readonly target: string
      readonly attempt: number
      readonly cursor: number
      readonly retries: number
    }
  | { readonly status: "disposed" }

export type ComposerPrimeEvent =
  | { readonly type: "target.changed"; readonly target: string }
  | { readonly type: "preparing.mounted"; readonly target: string; readonly cursor: number }
  | { readonly type: "preparing.frame"; readonly attempt: number; readonly outcome: "primeed" | "blocked" }
  | { readonly type: "preparing.primeed"; readonly target: string }
  | { readonly type: "preparing.blurred"; readonly target: string }
  | { readonly type: "preparing.unmounted"; readonly target: string; readonly cursor: number }
  | { readonly type: "real.mounted"; readonly target: string }
  | { readonly type: "real.ready"; readonly target: string; readonly cursor: number }
  | { readonly type: "real.frame"; readonly attempt: number; readonly outcome: "primeed" | "claimed" | "blocked" }
  | { readonly type: "timeout"; readonly attempt: number }
  | { readonly type: "disposed" }

export type ComposerPrimeEffect =
  | { readonly type: "frame.preparing"; readonly target: string; readonly attempt: number; readonly cursor: number }
  | { readonly type: "frame.real"; readonly target: string; readonly attempt: number; readonly cursor: number }
  | { readonly type: "frame.cancel" }
  | { readonly type: "timer.start"; readonly attempt: number; readonly delayMs: number }
  | { readonly type: "timer.clear" }

export type ComposerPrimeTransition = {
  readonly state: ComposerPrimeState
  readonly effects: readonly ComposerPrimeEffect[]
}

type Active = Exclude<ComposerPrimeState, { readonly status: "disposed" }>

const NO_EFFECTS: readonly ComposerPrimeEffect[] = []

export function createComposerPrimeState(): ComposerPrimeState {
  return { status: "idle", target: undefined, attempt: 0 }
}

export function transitionComposerPrime(state: ComposerPrimeState, event: ComposerPrimeEvent): ComposerPrimeTransition {
  if (state.status === "disposed") return unchanged(state)

  if (event.type === "disposed") return { state: { status: "disposed" }, effects: cleanup(state) }

  if (event.type === "target.changed") {
    if (event.target === state.target) return unchanged(state)

    return { state: { status: "idle", target: event.target, attempt: state.attempt + 1 }, effects: cleanup(state) }
  }

  if (event.type === "preparing.frame") return preparingFrame(state, event)

  if (event.type === "real.frame") return realFrame(state, event)

  if (event.type === "timeout") {
    if (state.status !== "pending-real" || state.attempt !== event.attempt) return unchanged(state)

    return changed({ status: "idle", target: state.target, attempt: state.attempt })
  }

  if (event.target !== state.target) return unchanged(state)
  const target = event.target
  const attempt = state.attempt + 1

  if (event.type === "preparing.mounted") {
    return changed({ status: "preparing", target, attempt, prime: "claiming" }, [
      ...cleanup(state),
      { type: "frame.preparing", target, attempt, cursor: event.cursor },
    ])
  }

  if (event.type === "real.mounted") return realMounted(state, target)

  if (event.type === "real.ready") {
    if (state.status !== "pending-real") return unchanged(state)
    const cursor = state.cursor ?? event.cursor

    return changed({ status: "primeing-real", target, attempt, cursor, retries: state.retries }, [
      { type: "timer.clear" },
      { type: "frame.real", target, attempt, cursor },
    ])
  }

  if (state.status !== "preparing") return unchanged(state)

  if (event.type === "preparing.unmounted") {
    // A user who left the composer while the session was created keeps prime where they put it.
    if (state.prime === "blurred") return changed({ status: "declined", target, attempt }, cleanup(state))

    // Claiming counts as primeed: a session created before the first frame still hands prime over.
    return changed({ status: "handoff", target, attempt, cursor: event.cursor }, cleanup(state))
  }

  const prime = event.type === "preparing.primeed" ? "primeed" : "blurred"

  if (state.prime === prime) return unchanged(state)

  return changed({ ...state, prime }, cleanup(state))
}

/** Whether the session composer for `target` is waiting to take prime. */
export function needsRealComposerPrime(state: ComposerPrimeState, target: string) {
  return state.status === "pending-real" && state.target === target
}

function preparingFrame(
  state: Active,
  event: Extract<ComposerPrimeEvent, { readonly type: "preparing.frame" }>,
): ComposerPrimeTransition {
  if (state.status !== "preparing" || state.prime !== "claiming" || state.attempt !== event.attempt) {
    return unchanged(state)
  }

  // Another control or a dialog held prime, so the user is elsewhere.
  return changed({ ...state, prime: event.outcome === "primeed" ? "primeed" : "blurred" })
}

function realFrame(
  state: Active,
  event: Extract<ComposerPrimeEvent, { readonly type: "real.frame" }>,
): ComposerPrimeTransition {
  if (state.status !== "primeing-real" || state.attempt !== event.attempt) return unchanged(state)

  // The composer became ready, then disappeared or a dialog opened before the frame: wait for it again.
  if (event.outcome === "blocked" && state.retries < REAL_PRIME_RETRY_LIMIT) {
    const attempt = state.attempt + 1

    return changed(
      {
        status: "pending-real",
        target: state.target,
        attempt,
        cursor: state.cursor,
        retries: state.retries + 1,
      },
      [{ type: "timer.start", attempt, delayMs: PRIME_HANDOFF_TIMEOUT_MS }],
    )
  }

  return changed({ status: "idle", target: state.target, attempt: state.attempt })
}

function realMounted(state: Active, target: string): ComposerPrimeTransition {
  const attempt = state.attempt + 1

  if (state.status === "declined") return changed({ status: "idle", target, attempt })

  if (state.status !== "idle" && state.status !== "handoff") return unchanged(state)

  return changed(
    {
      status: "pending-real",
      target,
      attempt,
      cursor: state.status === "handoff" ? state.cursor : undefined,
      retries: 0,
    },
    [{ type: "timer.start", attempt, delayMs: PRIME_HANDOFF_TIMEOUT_MS }],
  )
}

function cleanup(state: Active): readonly ComposerPrimeEffect[] {
  if ((state.status === "preparing" && state.prime === "claiming") || state.status === "primeing-real") {
    return [{ type: "frame.cancel" }]
  }

  if (state.status === "pending-real") return [{ type: "timer.clear" }]

  return NO_EFFECTS
}

function changed(state: ComposerPrimeState, effects = NO_EFFECTS): ComposerPrimeTransition {
  return { state, effects }
}

function unchanged(state: ComposerPrimeState): ComposerPrimeTransition {
  return { state, effects: NO_EFFECTS }
}
