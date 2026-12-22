import content from "./prime.md?raw"
import strict from "./prime-strict.md?raw"

/**
 * The prompt Prime Code ships with: two built-in packs, the full sheet selected and applied by default
 * so a fresh install starts with it. The stable ids keep a selection across restarts; the text lives
 * in the markdown files so it can be edited as prose.
 */
export const DefaultProcessName = {
  id: "prime",
  name: "Prime",
  content,
}

/** The compact sheet: same register, a fraction of the length, for people who want fewer rules. */
export const StrictProcessName = {
  id: "prime-strict",
  name: "Prime Strict",
  content: strict,
}

export const BundledProcessNames = [DefaultProcessName, StrictProcessName]
