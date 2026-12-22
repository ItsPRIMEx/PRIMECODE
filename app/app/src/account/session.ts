import { createStore, reconcile } from "solid-js/store"
import { pollDevice, startDevice, verifyToken, type DeviceStart } from "./api"
import { initial, transition, type AccountEvent, type AccountState } from "./machine"

const TOKEN_KEY = "primecode-account-token"
const VERIFY_EVERY_MS = 20 * 60 * 1000
const VERIFY_SOON_MS = 30 * 1000
const RETRY_MS = 15 * 1000
const RENEW_RECHECK_MS = 2 * 60 * 1000
const PRIME_FRESH_MS = 30 * 1000
const POLL_MIN_MS = 2_000
const POLL_MAX_MS = 10_000
const POLL_BACKOFF_MS = 6_000

/**
 * Owns everything the account machine cannot: storage, timers, aborts and the fetch calls. The
 * machine decides what each outcome means; this file only carries the outcome there and keeps the
 * stored token in step with the state.
 *
 * The check is scheduled off the service's own remaining time, so the window locks within half a
 * minute of the real expiry instead of at the next fixed tick, and a check that cannot reach the
 * service retries on its own rather than leaving the window spinning.
 */
export function createAccountSession() {
  const [store, setStore] = createStore<{ current: AccountState }>({ current: initial })
  const dispatch = (event: AccountEvent) => setStore("current", reconcile(transition(store.current, event)))

  let login: AbortController | undefined
  let verify: AbortController | undefined
  let tick: ReturnType<typeof setInterval> | undefined
  let next: ReturnType<typeof setTimeout> | undefined
  let lastCheck = 0

  const clearNext = () => {
    if (next) clearTimeout(next)
    next = undefined
  }

  const schedule = (delay: number) => {
    clearNext()
    next = setTimeout(() => void verifyNow(), Math.max(delay, 1_000))
  }

  const verifyNow = async () => {
    const token = readToken()
    if (!token) {
      clearNext()
      dispatch({ type: "token-absent" })
      return
    }

    verify?.abort()
    const controller = new AbortController()
    verify = controller
    lastCheck = Date.now()

    const outcome = await verifyToken(token, controller.signal)
    if (controller.signal.aborted) return
    if (outcome.kind === "blocked") removeToken()
    dispatch({ type: "verified", outcome, at: Date.now() })

    // A service answer is the truth; a silence is not, so a failed check asks again shortly.
    if (outcome.kind === "unreachable" || outcome.kind === "rate_limited") return schedule(RETRY_MS)
    // An expired screen still heals on its own when the account is renewed elsewhere.
    if (outcome.kind === "expired") return schedule(RENEW_RECHECK_MS)
    if (outcome.kind !== "valid") return clearNext()

    const left = outcome.user.remainingSeconds
    if (outcome.user.lifetime || left === null) return schedule(VERIFY_EVERY_MS)
    schedule(Math.min(Math.max((left - 30) * 1000, VERIFY_SOON_MS), VERIFY_EVERY_MS))
  }

  const signIn = async (open: (url: string) => void, entry: "login" | "portal" = "login") => {
    if (store.current.type === "starting" || store.current.type === "signing_in") return
    login?.abort()
    const controller = new AbortController()
    login = controller
    dispatch({ type: "sign-in" })

    const started = await startDevice(controller.signal)
    if (controller.signal.aborted) return
    if (!started.ok) {
      dispatch({ type: "device-failed", reason: "failed" })
      return
    }

    const device = started.device
    dispatch({ type: "device-started", device })
    open(entry === "portal" ? device.portalUrl : device.loginUrl)

    const deadline = Date.now() + Math.max(device.expiresIn, 60) * 1000
    let gap = clampGap(device.interval * 1000)

    while (!controller.signal.aborted && Date.now() < deadline) {
      const paused = await wait(gap, controller.signal)
      if (paused) return
      const outcome = await pollDevice(device.deviceCode, controller.signal)
      if (controller.signal.aborted) return

      if (outcome.kind === "rate_limited") {
        gap = POLL_BACKOFF_MS
        continue
      }
      if (outcome.kind === "unreachable") {
        gap = clampGap(gap * 2)
        continue
      }

      if (outcome.kind === "approved") writeToken(outcome.token)
      dispatch({ type: "polled", outcome, at: Date.now() })
      if (outcome.kind === "approved" || outcome.kind === "banned" || outcome.kind === "expired" || outcome.kind === "consumed") return
      gap = clampGap(device.interval * 1000)
    }

    if (controller.signal.aborted) return
    dispatch({ type: "device-failed", reason: "expired" })
  }

  const retry = () => {
    dispatch({ type: "retry" })
    void verifyNow()
  }

  const cancel = () => {
    login?.abort()
    login = undefined
    dispatch({ type: "retry" })
    void verifyNow()
  }

  const signOut = () => {
    login?.abort()
    login = undefined
    verify?.abort()
    clearNext()
    removeToken()
    dispatch({ type: "sign-out" })
  }

  // Coming back to a window that sat idle for a while is the moment an expiry is worth checking;
  // without this the old session keeps looking open until the next fixed tick.
  const onFocus = () => {
    if (!readToken()) return
    if (Date.now() - lastCheck < PRIME_FRESH_MS) return
    void verifyNow()
  }
  const onVisible = () => {
    if (document.visibilityState === "visible") onFocus()
  }

  const start = () => {
    const token = readToken()
    dispatch({ type: token ? "token-present" : "token-absent" })
    if (token) void verifyNow()
    tick = setInterval(() => void verifyNow(), VERIFY_EVERY_MS)

    if (typeof window !== "undefined") {
      window.addEventListener("focus", onFocus)
      document.addEventListener("visibilitychange", onVisible)
    }

    return () => {
      login?.abort()
      verify?.abort()
      clearNext()
      if (tick) clearInterval(tick)
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", onFocus)
        document.removeEventListener("visibilitychange", onVisible)
      }
    }
  }

  return {
    state: () => store.current,
    start,
    signIn,
    cancel,
    retry,
    signOut,
    device: (): DeviceStart | undefined => (store.current.type === "signing_in" ? store.current.device : undefined),
  }
}

export type AccountSession = ReturnType<typeof createAccountSession>

function clampGap(ms: number) {
  return Math.min(Math.max(ms, POLL_MIN_MS), POLL_MAX_MS)
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    if (signal.aborted) return resolve(true)
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener("abort", done)
      resolve(signal.aborted)
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener("abort", done, { once: true })
  })
}

/**
 * The stored token, for the places that need it outside the account machine — a hub submission
 * carries the signed-in identity, and the machine already owns writing and clearing it.
 */
export function storedToken() {
  return readToken() ?? undefined
}

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

function writeToken(token: string) {
  try {
    localStorage.setItem(TOKEN_KEY, token)
  } catch {
    // A token that cannot be stored still works for this run; the next start asks again.
  }
}

function removeToken() {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {}
}
