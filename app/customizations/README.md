# Reset customization

`prime-reset-template.ps1` is the exact PowerShell template embedded in the
2.2.20 main bundle.

Behavior in 2.2.20:
- Rotates the WARP/proxy route while Prime Code stays open (no close/relaunch).
- Writes a status file consumed by the Electron main process.
- Verifies free usage with the bundled `opencode-cli`.
- Falls back to public proxy lists only after repeated WARP failures.
- Requires each proxy to tunnel both `opencode.ai:443` and
  `getprimecode.pages.dev:443`, retries SSL/tunnel failures, and tries up to
  20 proxies.
