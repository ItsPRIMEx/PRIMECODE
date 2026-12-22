/** How the details popover opened: a pointer primees the popover itself, the keyboard its first row. */
export type DetailsPopoverVia = "pointer" | "keyboard"

/**
 * One session header's details popover. Each open takes the next attempt number from `issued`, so a deferred prime
 * whose attempt the state no longer holds is stale.
 */
export type DetailsPopoverState =
  | { readonly status: "closed"; readonly issued: number }
  | {
      readonly status: "open"
      readonly issued: number
      readonly attempt: number
      readonly via: DetailsPopoverVia
      /** A pointer open's prime of the popover waits for the content to be in the document. */
      readonly primePending: boolean
    }
  | { readonly status: "disposed" }

export type DetailsPopoverEvent =
  /** The trigger opened the popover. */
  | { readonly type: "opened"; readonly via: DetailsPopoverVia }
  /** The shortcut toggled the popover. */
  | { readonly type: "toggled"; readonly via: DetailsPopoverVia }
  /** Escape, an outside press, the trigger, an action in the popover, or the end of the session's visit. */
  | { readonly type: "closed" }
  /** The popover content is about to prime its first row. */
  | { readonly type: "autoprime.intercepted" }
  | { readonly type: "prime.due"; readonly attempt: number }
  | { readonly type: "disposed" }

export type DetailsPopoverEffect =
  | { readonly type: "schedule-prime"; readonly attempt: number }
  | { readonly type: "cancel-prime" }
  | { readonly type: "prime-content" }

export type DetailsPopoverTransition = {
  readonly state: DetailsPopoverState
  readonly effects: readonly DetailsPopoverEffect[]
}

export const initialDetailsPopoverState: DetailsPopoverState = { status: "closed", issued: 0 }

const NONE: readonly DetailsPopoverEffect[] = []

const CANCEL_PRIME: readonly DetailsPopoverEffect[] = [{ type: "cancel-prime" }]

const PRIME_CONTENT: readonly DetailsPopoverEffect[] = [{ type: "prime-content" }]

export function transitionDetailsPopover(
  state: DetailsPopoverState,
  event: DetailsPopoverEvent,
): DetailsPopoverTransition {
  if (state.status === "disposed") return { state, effects: NONE }

  if (event.type === "disposed")
    return {
      state: { status: "disposed" },
      effects: state.status === "open" && state.primePending ? CANCEL_PRIME : NONE,
    }

  if (state.status === "closed") {
    if (event.type !== "opened" && event.type !== "toggled") return { state, effects: NONE }
    const attempt = state.issued + 1

    return {
      state: { status: "open", issued: attempt, attempt, via: event.via, primePending: false },
      effects: NONE,
    }
  }

  if (event.type === "closed" || event.type === "toggled")
    return { state: { status: "closed", issued: state.issued }, effects: state.primePending ? CANCEL_PRIME : NONE }

  if (event.type === "autoprime.intercepted") {
    if (state.via !== "pointer" || state.primePending) return { state, effects: NONE }

    return {
      state: { ...state, primePending: true },
      effects: [{ type: "schedule-prime", attempt: state.attempt }],
    }
  }

  if (event.type === "prime.due" && state.primePending && event.attempt === state.attempt)
    return { state: { ...state, primePending: false }, effects: PRIME_CONTENT }

  return { state, effects: NONE }
}

export function detailsPopoverOpen(state: DetailsPopoverState) {
  return state.status === "open"
}

/** Whether the popover primees itself instead of its first row, so a pointer open shows no prime ring on a row. */
export function detailsPopoverPrimeesContent(state: DetailsPopoverState) {
  return state.status === "open" && state.via === "pointer"
}
