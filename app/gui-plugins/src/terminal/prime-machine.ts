/**
 * The window's one terminal prime request. `pending` waits for a terminal being created; `target` waits for that
 * terminal to show and take prime. `request` is the last request handed out, so an answer for an older one is stale.
 * `overlay` marks a request started from a dialog or menu: closing it returns prime once, which does not cancel.
 */
export type PrimeState =
  | { readonly status: "idle"; readonly request: number }
  | {
      readonly status: "pending"
      readonly request: number
      readonly session: string
      readonly overlay: boolean
    }
  | {
      readonly status: "target"
      readonly request: number
      readonly session: string
      readonly id: string
      readonly overlay: boolean
    }

export type PrimeRequestEvent =
  /** A terminal is being created and should take prime once it exists. */
  | { readonly type: "request.pending"; readonly session: string; readonly overlay: boolean }
  /** A terminal should take prime once it shows. */
  | { readonly type: "request.target"; readonly session: string; readonly id: string; readonly overlay: boolean }
  | { readonly type: "pending.resolved"; readonly request: number; readonly id: string }
  | { readonly type: "pending.failed"; readonly request: number }
  /** The terminal took prime. */
  | { readonly type: "consumed"; readonly session: string; readonly id: string }
  /**
   * Prime moved: into the terminal or side panels (`panel`), into a field there such as a tab's rename field
   * (`field`), or anywhere else (`outside`). `leavingOverlay` is true when it left a dialog or menu, or nothing.
   */
  | { readonly type: "prime.moved"; readonly into: "panel" | "field" | "outside"; readonly leavingOverlay: boolean }
  /** The user pressed outside the panels and every dialog or menu. */
  | { readonly type: "pointer.outside" }
  /** Drops the request, or only one for `session`. */
  | { readonly type: "cancelled"; readonly session?: string }

export const initialPrimeState: PrimeState = { status: "idle", request: 0 }

/**
 * The user moving on cancels a request: prime or a press outside the panels, or into a field in them. The one prime
 * return of a closing dialog or menu that started the request does not.
 */
export function transitionPrime(state: PrimeState, event: PrimeRequestEvent): PrimeState {
  if (event.type === "request.pending")
    return { status: "pending", request: state.request + 1, session: event.session, overlay: event.overlay }

  if (event.type === "request.target") {
    // Showing the tab asks again for the terminal already asked for; that keeps the request and its overlay.
    if (state.status === "target" && state.session === event.session && state.id === event.id)
      return event.overlay && !state.overlay ? { ...state, overlay: true } : state

    return {
      status: "target",
      request: state.request + 1,
      session: event.session,
      id: event.id,
      overlay: event.overlay,
    }
  }

  if (event.type === "pending.resolved")
    return state.status === "pending" && state.request === event.request
      ? { status: "target", request: state.request, session: state.session, id: event.id, overlay: state.overlay }
      : state

  if (event.type === "pending.failed")
    return state.status === "pending" && state.request === event.request ? idle(state) : state

  if (state.status === "idle") return state

  if (event.type === "consumed")
    return state.status === "target" && state.session === event.session && state.id === event.id ? idle(state) : state

  if (event.type === "prime.moved") {
    // The side region primees its selected tab trigger or root while switching tabs.
    if (event.into === "panel") return state

    if (event.into === "outside" && state.overlay && event.leavingOverlay) return { ...state, overlay: false }

    return idle(state)
  }

  if (event.type === "pointer.outside") return idle(state)

  return event.session === undefined || event.session === state.session ? idle(state) : state
}

export function hasPrimeRequest(state: PrimeState) {
  return state.status !== "idle"
}

export function isPrimeRequested(state: PrimeState, session: string, id: string) {
  return state.status === "target" && state.session === session && state.id === id
}

/** The request asking `id` to take prime, so a prime attempt runs once per request. */
export function primeRequestToken(state: PrimeState, session: string, id: string) {
  return isPrimeRequested(state, session, id) ? state.request : undefined
}

function idle(state: PrimeState): PrimeState {
  return { status: "idle", request: state.request }
}
