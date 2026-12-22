/** The most sessions whose filter the window remembers; the least recently changed go first. */
export const PICKER_MAX_SESSIONS = 40

/** How long an "Open file" prime request waits for its filter input to mount. */
export const PICKER_PRIME_TIMEOUT_MS = 2_000

/** A session's file browser filter. `browsing` keeps the narrow-screen view on all files instead of a file tab. */
export type PickerFilter = { readonly text: string; readonly browsing: boolean }

/** The filter input a prime request is for. */
export type PickerPrimeTarget =
  /** The side region's "Open file" launcher tab with this id. */
  | { readonly kind: "launcher"; readonly tabId: string }
  /** The narrow-screen file view while it browses all files. */
  | { readonly kind: "mobile" }

/** Moving keyboard prime to a filter input once it shows. */
export type PickerPrime =
  | { readonly status: "none" }
  | {
      readonly status: "requested"
      readonly request: number
      readonly sessionKey: string
      readonly target: PickerPrimeTarget
    }

/** The window's file browser filters and its one pending prime request. `issued` is the last request id handed out. */
export type PickerState =
  | {
      readonly status: "active"
      readonly issued: number
      readonly filters: Readonly<Record<string, PickerFilter>>
      readonly prime: PickerPrime
    }
  | { readonly status: "disposed" }

export type PickerEvent =
  /** "Open file" ran. A background open leaves keyboard prime where it is. */
  | {
      readonly type: "picker.opened"
      readonly sessionKey: string
      readonly query: string
      readonly target: PickerPrimeTarget
      readonly background: boolean
    }
  | { readonly type: "filter.changed"; readonly sessionKey: string; readonly text: string }
  | { readonly type: "browsing.set"; readonly sessionKey: string; readonly browsing: boolean }
  /** A file tab opened, or the user selected one on a wide screen: the narrow-screen view shows it, not the browser. */
  | { readonly type: "file.opened"; readonly sessionKey: string }
  | { readonly type: "launcher.closed"; readonly sessionKey: string; readonly tabId: string }
  /** The filter input took the prime, or the request timed out. */
  | { readonly type: "prime.ended"; readonly request: number }
  | { readonly type: "disposed" }

export type PickerEffect =
  | { readonly type: "start-prime-timer"; readonly request: number; readonly timeoutMs: number }
  | { readonly type: "cancel-prime-timer" }

export type PickerTransition = { readonly state: PickerState; readonly effects: readonly PickerEffect[] }

/** Where a filter input shows. */
export type PickerView =
  | { readonly placement: "side"; readonly sessionKey: string; readonly tabId: string; readonly visible: boolean }
  | { readonly placement: "mobile"; readonly sessionKey: string; readonly browsing: boolean; readonly visible: boolean }

type Active = Extract<PickerState, { status: "active" }>

const NONE: readonly PickerEffect[] = []

const CANCEL: readonly PickerEffect[] = [{ type: "cancel-prime-timer" }]

// Fresh objects, never shared constants: the renderer keeps this state in a Solid store, which writes into the
// objects it holds.
export function createPickerState(): PickerState {
  return { status: "active", issued: 0, filters: {}, prime: noPrime() }
}

function noPrime(): PickerPrime {
  return { status: "none" }
}

export function transitionPicker(state: PickerState, event: PickerEvent): PickerTransition {
  if (state.status === "disposed") return { state, effects: NONE }

  if (event.type === "disposed")
    return { state: { status: "disposed" }, effects: state.prime.status === "requested" ? CANCEL : NONE }

  if (event.type === "picker.opened") {
    const filters = patch(state.filters, event.sessionKey, { text: event.query, browsing: true })

    if (event.background)
      return update(state, filters, ownedBy(state.prime, event.sessionKey) ? noPrime() : state.prime)

    const request = state.issued + 1

    return {
      state: {
        status: "active",
        issued: request,
        filters,
        prime: { status: "requested", request, sessionKey: event.sessionKey, target: event.target },
      },
      effects: [{ type: "start-prime-timer", request, timeoutMs: PICKER_PRIME_TIMEOUT_MS }],
    }
  }

  if (event.type === "filter.changed")
    return update(state, patch(state.filters, event.sessionKey, { text: event.text }), state.prime)

  if (event.type === "browsing.set") {
    const cancel = !event.browsing && ownedBy(state.prime, event.sessionKey) && state.prime.target.kind === "mobile"

    return update(
      state,
      patch(state.filters, event.sessionKey, { browsing: event.browsing }),
      cancel ? noPrime() : state.prime,
    )
  }

  if (event.type === "file.opened")
    return update(
      state,
      patch(state.filters, event.sessionKey, { browsing: false }),
      ownedBy(state.prime, event.sessionKey) ? noPrime() : state.prime,
    )

  if (event.type === "launcher.closed") {
    const cancel =
      ownedBy(state.prime, event.sessionKey) &&
      state.prime.target.kind === "launcher" &&
      state.prime.target.tabId === event.tabId

    return update(state, state.filters, cancel ? noPrime() : state.prime)
  }

  const ended = state.prime.status === "requested" && state.prime.request === event.request

  return update(state, state.filters, ended ? noPrime() : state.prime)
}

export function pickerFilterText(state: PickerState, sessionKey: string) {
  return state.status === "active" ? (state.filters[sessionKey]?.text ?? "") : ""
}

export function pickerBrowsing(state: PickerState, sessionKey: string) {
  return state.status === "active" ? (state.filters[sessionKey]?.browsing ?? false) : false
}

/** The prime request a filter input in this view should take, if any. */
export function pickerPrimeRequest(state: PickerState, view: PickerView) {
  if (state.status !== "active" || state.prime.status !== "requested") return

  const prime = state.prime

  if (!view.visible || prime.sessionKey !== view.sessionKey) return

  if (prime.target.kind === "launcher")
    return view.placement === "side" && view.tabId === prime.target.tabId ? prime.request : undefined

  return view.placement === "mobile" && view.browsing ? prime.request : undefined
}

function ownedBy(prime: PickerPrime, sessionKey: string): prime is Extract<PickerPrime, { status: "requested" }> {
  return prime.status === "requested" && prime.sessionKey === sessionKey
}

function update(state: Active, filters: Active["filters"], prime: PickerPrime): PickerTransition {
  if (filters === state.filters && prime === state.prime) return { state, effects: NONE }

  return {
    state: { status: "active", issued: state.issued, filters, prime },
    effects: prime === state.prime ? NONE : CANCEL,
  }
}

/** Updates a session's filter as the newest entry, drops one with nothing to remember, and keeps the newest sessions. */
function patch(filters: Active["filters"], sessionKey: string, change: Partial<PickerFilter>) {
  const current = filters[sessionKey]
  const text = change.text ?? current?.text ?? ""
  const browsing = change.browsing ?? current?.browsing ?? false

  if (current?.text === text && current.browsing === browsing) return filters

  if (!current && !text && !browsing) return filters

  const rest = Object.entries(filters).filter(([key]) => key !== sessionKey)
  const kept = text || browsing ? [...rest, [sessionKey, { text, browsing }] as const] : rest

  return Object.fromEntries(kept.slice(Math.max(0, kept.length - PICKER_MAX_SESSIONS)))
}
