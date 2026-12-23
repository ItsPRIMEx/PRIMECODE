# Reset customization

`prime-reset-template.ps1` is the PowerShell template embedded in the 2.2.21 main bundle.

Behavior in 2.2.21:
- Rotates the WARP/proxy route while Prime Code stays open (no close/relaunch).
- Writes a status file consumed by the Electron main process.
- Verifies free usage with the bundled `opencode-cli`.
- Falls back to public proxy lists only after repeated WARP failures.
- Requires each proxy to tunnel both `opencode.ai:443` and
  `getprimecode.pages.dev:443`, retries SSL/tunnel failures, and tries up to
  20 proxies.

Automatic reset in 2.2.21:
- The native log watcher gate (`Iv()`) always returns true, so automatic reset
  no longer depends on the persisted `usageAutoReset` setting.
- Limits are detected from appended log lines matching the free/go usage limit
  patterns, then the reset bridge starts automatically.
- Manual resets run from the `/reset` composer slash command or the reset
  button inside the titlebar usage pill. The main process writes the reset
  template to a temp `.ps1` and starts `powershell.exe` hidden.
- The corner pill, composer quick-reset button, auto-reset switches, and their
  settings rows remain removed; the titlebar pill is status-only.
