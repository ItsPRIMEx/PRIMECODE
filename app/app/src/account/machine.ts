import type { AccountUser, DeviceStart, PollOutcome, VerifyOutcome } from "./api"

/**
 * Every phase the person at the window can actually see. Nothing carries an "in flight" flag beside
 * the phase: `starting` is the request before a device code exists, `signing_in` is the wait after.
 */
export type AccountState =
  | { type: "checking" }
  | { type: "signed_out" }
  | { type: "starting" }
  | {
      type: "signing_in"
      device: DeviceStart
      phase: "pending" | "checkpoint"
      username?: string
      portalUrl?: string
      message?: string
    }
  | { type: "sign_in_failed"; reason: "expired" | "consumed" | "failed"; message?: string }
  | { type: "active"; user: AccountUser; checkedAt: number }
  | { type: "expired"; user?: AccountUser; error?: string }
  | { type: "blocked"; reason: "banned" | "revoked" | "not_found"; error?: string }
  | { type: "unreachable" }

export type AccountEvent =
  | { type: "token-present" }
  | { type: "token-absent" }
  | { type: "verified"; outcome: VerifyOutcome; at: number }
  | { type: "sign-in" }
  | { type: "device-started"; device: DeviceStart }
  | { type: "device-failed"; reason: "expired" | "consumed" | "failed"; message?: string }
  | { type: "polled"; outcome: PollOutcome; at: number }
  | { type: "retry" }
  | { type: "sign-out" }

export const initial: AccountState = { type: "checking" }

/** Pure: same events, same states. No clock, no network, no store writes. */
export function transition(state: AccountState, event: AccountEvent): AccountState {
  switch (event.type) {
    case "token-present":
      if (state.type !== "checking") return state
      return { type: "checking" }
    case "token-absent":
      if (state.type !== "checking" && state.type !== "active") return state
      return { type: "signed_out" }
    case "verified":
      return verified(state, event.outcome, event.at)
    case "sign-in":
      if (state.type === "checking" || state.type === "starting" || state.type === "signing_in") return state
      return { type: "starting" }
    case "device-started":
      if (state.type !== "starting") return state
      return { type: "signing_in", device: event.device, phase: "pending" }
    case "device-failed":
      if (state.type !== "starting" && state.type !== "signing_in") return state
      return { type: "sign_in_failed", reason: event.reason, message: event.message }
    case "polled":
      return polled(state, event.outcome, event.at)
    case "retry":
      if (
        state.type !== "unreachable" &&
        state.type !== "sign_in_failed" &&
        state.type !== "starting" &&
        state.type !== "signing_in"
      )
        return state
      return { type: "checking" }
    case "sign-out":
      return { type: "signed_out" }
  }
}

function verified(state: AccountState, outcome: VerifyOutcome, at: number): AccountState {
  switch (outcome.kind) {
    case "valid":
      return { type: "active", user: outcome.user, checkedAt: at }
    case "expired":
      return { type: "expired", user: outcome.user, error: outcome.error }
    case "blocked":
      return { type: "blocked", reason: outcome.reason, error: outcome.error }
    case "rate_limited":
      // A throttled check says nothing about the access itself, so a running session keeps running.
      return state.type === "active" ? state : { type: "unreachable" }
    case "unreachable":
      return { type: "unreachable" }
  }
}

function polled(state: AccountState, outcome: PollOutcome, at: number): AccountState {
  if (state.type !== "signing_in") return state
  switch (outcome.kind) {
    case "approved":
      return { type: "active", user: outcome.user, checkedAt: at }
    case "pending":
      if (state.phase === "pending" && !state.username) return state
      return { type: "signing_in", device: state.device, phase: "pending" }
    case "checkpoint":
      return {
        type: "signing_in",
        device: state.device,
        phase: "checkpoint",
        username: outcome.username,
        portalUrl: outcome.portalUrl ?? state.device.portalUrl,
        message: outcome.message,
      }
    case "banned":
      return { type: "blocked", reason: "banned", error: outcome.error }
    case "expired":
    case "consumed":
      return { type: "sign_in_failed", reason: outcome.kind }
    case "rate_limited":
    case "unreachable":
      return state
  }
}
