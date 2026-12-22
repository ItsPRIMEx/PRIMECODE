// OpenCode integration sign-in for Freebuff.
//
// Runs the official `freebuff login` CLI so each user approves their own
// Freebuff account in the browser. The CLI owns the flow and writes the
// credential into its own store; this module only relays the login URL and
// reports the signed-in account email as connection metadata.

import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { configDir, credentialsPath } from "./freebuff"

const LOGIN_TIMEOUT_MS = 9 * 60_000
const URL_TIMEOUT_MS = 45_000
const OUTPUT_CAP = 64_000
const ERROR_TAIL = 600
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g
const URL_RE = /https?:\/\/[^\s"'<>]+/
const INSTALL_URL = "https://freebuff.com"

export interface OAuthCredential {
  type: "oauth"
  methodID: string
  refresh: string
  access: string
  expires: number
  metadata: { email: string }
}

export interface FreebuffLoginAuthorization {
  mode: "auto"
  url: string
  instructions: string
  callback: Promise<OAuthCredential>
}

function cleanOutput(raw: string): string {
  return raw.replace(ANSI, "").replace(/\r/g, "")
}

function extractUrl(text: string): string | null {
  const match = cleanOutput(text).match(URL_RE)
  if (!match) return null
  return match[0].replace(/[)\].,;'"]+$/, "")
}

function executable(name: string): string | null {
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean)
  const exts = process.platform === "win32"
    ? (process.env.PATHEXT || ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
    : [""]
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, name.endsWith(ext.toLowerCase()) ? name : `${name}${ext.toLowerCase()}`)
      try {
        if (fs.statSync(candidate).isFile()) return candidate
      } catch {
        // keep scanning
      }
    }
  }
  return null
}

function resolveCli(): { command: string; shell: boolean } {
  const configured = process.env.FREEBUFF_CLI
  if (configured) {
    const expanded = configured.replace(/^~(?=$|[\\/])/, os.homedir())
    const command = fs.existsSync(expanded) ? expanded : executable(expanded) || path.resolve(expanded)
    return { command, shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(command) }
  }
  const dir = configDir()
  const native = process.platform === "win32" ? path.join(dir, "freebuff.exe") : path.join(dir, "freebuff")
  if (fs.existsSync(native)) return { command: native, shell: false }
  const found = executable("freebuff")
  if (found) return { command: found, shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(found) }
  return { command: process.platform === "win32" ? "freebuff.exe" : "freebuff", shell: false }
}

function accountEmail(): string {
  try {
    const parsed = JSON.parse(fs.readFileSync(credentialsPath(), "utf8")) as { default?: Record<string, unknown> } | null
    const raw = parsed?.default
    if (!raw) return ""
    return typeof raw.email === "string" ? raw.email : ""
  } catch {
    return ""
  }
}

function killTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.killed) return
  try {
    child.kill()
  } catch {
    // already gone
  }
}

// A rejected authorize() becomes an opaque HTTP 500 on the integration connect
// route. Report launch failures through the attempt callback instead so the
// dialog can show the message and keep the server response well-formed.
function failedAuthorization(message: string): FreebuffLoginAuthorization {
  const callback = Promise.reject(new Error(message))
  callback.catch(() => {})
  return {
    mode: "auto",
    url: INSTALL_URL,
    instructions: message,
    callback,
  }
}

async function startFreebuffLogin(): Promise<FreebuffLoginAuthorization> {
  const cli = resolveCli()
  const child = spawn(cli.command, ["login"], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    shell: cli.shell,
  })

  let output = ""
  let url: string | null = null
  let settled = false

  let resolveUrl!: (value: string) => void
  let rejectUrl!: (error: Error) => void
  const urlReady = new Promise<string>((resolve, reject) => {
    resolveUrl = resolve
    rejectUrl = reject
  })

  let resolveCredential!: (value: OAuthCredential) => void
  let rejectCredential!: (error: Error) => void
  const callback = new Promise<OAuthCredential>((resolve, reject) => {
    resolveCredential = resolve
    rejectCredential = reject
  })
  // The caller may reject authorize before consuming callback; keep the
  // rejection observed without changing what awaiters of callback receive.
  callback.catch(() => {})

  const fail = (error: Error) => {
    if (settled) return
    settled = true
    clearTimeout(urlTimer)
    clearTimeout(loginTimer)
    killTree(child)
    rejectUrl(error)
    rejectCredential(error)
  }

  const finish = (code: number | null) => {
    if (settled) return
    settled = true
    clearTimeout(urlTimer)
    clearTimeout(loginTimer)
    if (code !== 0) {
      rejectUrl(new Error(`Freebuff login exited with code ${code}`))
      rejectCredential(new Error(`Freebuff login failed (exit ${code}): ${cleanOutput(output).trim().slice(-ERROR_TAIL)}`))
      return
    }
    if (!url) rejectUrl(new Error("Freebuff login finished without printing a login URL"))
    resolveCredential({
      type: "oauth",
      methodID: "freebuff-login",
      refresh: "cli-managed",
      access: "cli-managed",
      expires: 0,
      metadata: { email: accountEmail() },
    })
  }

  const onData = (chunk: Buffer | string) => {
    if (output.length < OUTPUT_CAP) output += chunk.toString()
    if (url) return
    const found = extractUrl(output)
    if (!found) return
    url = found
    if (!settled) resolveUrl(found)
  }
  child.stdout?.on("data", onData)
  child.stderr?.on("data", onData)
  child.once("error", (error) =>
    fail(
      new Error(
        `Could not start Freebuff login: ${error.message}. Install the Freebuff CLI or set FREEBUFF_CLI to its executable.`,
      ),
    ),
  )
  child.once("close", (code) => finish(code))

  const urlTimer = setTimeout(() => {
    if (!url) fail(new Error("Timed out waiting for Freebuff to print a login URL"))
  }, URL_TIMEOUT_MS)
  const loginTimer = setTimeout(() => {
    fail(new Error("Freebuff login timed out"))
  }, LOGIN_TIMEOUT_MS)

  try {
    const printedUrl = await urlReady
    return {
      mode: "auto",
      url: printedUrl,
      instructions: "Open the URL in your browser and sign in to your Freebuff account. This dialog finishes automatically once login completes.",
      callback,
    }
  } catch (error) {
    fail(error instanceof Error ? error : new Error(String(error)))
    throw error
  }
}

export async function authorizeFreebuffLogin(): Promise<FreebuffLoginAuthorization> {
  try {
    return await startFreebuffLogin()
  } catch (error) {
    return failedAuthorization(error instanceof Error ? error.message : String(error))
  }
}
