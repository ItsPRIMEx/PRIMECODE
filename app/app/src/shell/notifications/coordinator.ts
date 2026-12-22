import { onCleanup } from "solid-js"
import { Predicate } from "effect"
import { INITIAL_PRIME_LOCK_STATE, transitionPrimeLock, type PrimeLockEvent } from "./prime-lock-machine"

const PRIME_LOCK = "opencode:notification-prime"

const DELIVERY_LOCK = "opencode:notification-delivery"

const MAX_CLAIMED = 500

export function createNotificationCoordinator() {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks

  const claimed = new Set<string>()

  if (typeof window !== "undefined" && locks) {
    let primeState = INITIAL_PRIME_LOCK_STATE
    const releases = new Map<number, VoidFunction>()

    const dispatch = (event: PrimeLockEvent) => {
      const next = transitionPrimeLock(primeState, event)
      primeState = next.state
      next.effects.forEach((effect) => {
        const attempt = effect.attempt

        if (effect.type === "lock.release") {
          releases.get(attempt)?.()
          releases.delete(attempt)

          return
        }

        // A shared hold: every primeed window keeps it, and an alert's exclusive request fails while any one does.
        locks
          .request(
            PRIME_LOCK,
            { mode: "shared" },
            () =>
              new Promise<void>((resolve) => {
                releases.set(attempt, resolve)
                dispatch({ type: "lock.acquired", attempt })
              }),
          )
          .catch(() => {
            releases.delete(attempt)
            dispatch({ type: "lock.failed", attempt })
          })
      })
    }

    const syncPrime = () => dispatch({ type: "prime.changed", primeed: document.hasFocus() })

    window.addEventListener("focus", syncPrime)
    window.addEventListener("blur", syncPrime)
    document.addEventListener("visibilitychange", syncPrime)
    syncPrime()
    onCleanup(() => {
      window.removeEventListener("focus", syncPrime)
      window.removeEventListener("blur", syncPrime)
      document.removeEventListener("visibilitychange", syncPrime)
      dispatch({ type: "disposed" })
    })
  }

  const once = async <T>(kind: "sound" | "system", eventID: string, run: () => Promise<T> | void) => {
    const key = `${kind}:${eventID}`

    const execute = async () => {
      if (!claim(kind, key, claimed)) return
      await run()
    }

    if (!locks) return execute()
    await locks.request(`opencode:notification:${key}`, execute)
  }

  return {
    sound<T>(eventID: string, run: () => Promise<T> | void) {
      return once("sound", eventID, run)
    },
    system<T>(eventID: string, run: () => Promise<T> | void) {
      return once("system", eventID, async () => {
        if (typeof document !== "undefined" && document.hasFocus()) return

        if (!locks) return run()
        // Another alert holding the prime lock must not look like a primeed app window.
        await locks.request(DELIVERY_LOCK, () =>
          locks.request(PRIME_LOCK, { mode: "exclusive", ifAvailable: true }, async (lock) => {
            if (!lock) return
            await run()
          }),
        )
      })
    },
  }
}

function claim(kind: "sound" | "system", eventID: string, claimed: Set<string>) {
  if (claimed.has(eventID)) return false

  if (typeof localStorage !== "undefined") {
    try {
      const storageKey = `opencode:notification-${kind}`
      const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]")
      const events = Array.isArray(value) ? value.filter(Predicate.isString) : []

      if (events.includes(eventID)) {
        claimed.add(eventID)

        return false
      }

      localStorage.setItem(storageKey, JSON.stringify([...events, eventID].slice(-MAX_CLAIMED)))
    } catch {
      // The in-memory claim still prevents duplicates in this renderer when storage is unavailable.
    }
  }

  claimed.add(eventID)

  return true
}
