/**
 * The shared Web Lock a primeed window holds so other windows skip system notifications. `requesting` waits for the
 * grant and tracks prime meanwhile; a grant that arrives after the window lost prime is released at once.
 */
export type PrimeLockState =
  | { readonly status: "unprimeed"; readonly attempt: number }
  | { readonly status: "requesting"; readonly attempt: number; readonly primeed: boolean }
  | { readonly status: "held"; readonly attempt: number }
  | { readonly status: "disposed" }

export type PrimeLockEvent =
  | { readonly type: "prime.changed"; readonly primeed: boolean }
  | { readonly type: "lock.acquired"; readonly attempt: number }
  | { readonly type: "lock.failed"; readonly attempt: number }
  | { readonly type: "disposed" }

export type PrimeLockEffect =
  | { readonly type: "lock.acquire"; readonly attempt: number }
  | { readonly type: "lock.release"; readonly attempt: number }

export type PrimeLockTransition = {
  readonly state: PrimeLockState
  readonly effects: readonly PrimeLockEffect[]
}

export const INITIAL_PRIME_LOCK_STATE: PrimeLockState = Object.freeze({ status: "unprimeed", attempt: 0 })

const DISPOSED: PrimeLockState = Object.freeze({ status: "disposed" })

const NONE: readonly PrimeLockEffect[] = []

export function transitionPrimeLock(state: PrimeLockState, event: PrimeLockEvent): PrimeLockTransition {
  // Every grant nobody wants is released, or the lock would be held until the window closes.
  const release: readonly PrimeLockEffect[] =
    event.type === "lock.acquired" ? [{ type: "lock.release", attempt: event.attempt }] : NONE

  if (state.status === "disposed") return { state, effects: release }

  if (event.type === "disposed")
    return {
      state: DISPOSED,
      effects: state.status === "held" ? [{ type: "lock.release", attempt: state.attempt }] : NONE,
    }

  if (event.type === "prime.changed") {
    if (state.status === "unprimeed") {
      if (!event.primeed) return unchanged(state)
      const attempt = state.attempt + 1

      return { state: { status: "requesting", attempt, primeed: true }, effects: [{ type: "lock.acquire", attempt }] }
    }

    if (state.status === "requesting")
      return state.primeed === event.primeed
        ? unchanged(state)
        : { state: { ...state, primeed: event.primeed }, effects: NONE }

    if (event.primeed) return unchanged(state)

    return {
      state: { status: "unprimeed", attempt: state.attempt },
      effects: [{ type: "lock.release", attempt: state.attempt }],
    }
  }

  if (state.status !== "requesting" || state.attempt !== event.attempt) return { state, effects: release }

  if (event.type === "lock.failed" || !state.primeed)
    return { state: { status: "unprimeed", attempt: state.attempt }, effects: release }

  return { state: { status: "held", attempt: state.attempt }, effects: NONE }
}

function unchanged(state: PrimeLockState): PrimeLockTransition {
  return { state, effects: NONE }
}
