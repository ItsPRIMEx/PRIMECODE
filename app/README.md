# Prime Code 2.2.25 - source archive

Reconstructed source for the Prime Code desktop client plus the packaging and
reset customizations used for the 2.2.25 release.

## Layout

- `app/`, `client/`, `gui-plugins/`, `patchmark/`, `plugin/`, `plugin-browser/`,
  `protocol/`, `schema/`, `session-ui/`, `src/`, `ui/`, `util/`
  TypeScript / TSX source recovered from the application's embedded source maps.
- `electron/`
  Main-process files taken from the packaged 2.2.21 app:
  - `bootstrap.js`, `cloudflare-client.js`, `primecode-rpc.js` - readable sources
  - `preload-index.cjs` - packaged preload script
  - `desktop-bundle.js` - compiled main bundle (2.2.24; auto-reset gate always on,
    reset PowerShell launched hidden)
  - `index.deobfuscated.js` - string-decoded reference for the older main entry
- `customizations/prime-reset-template.ps1`
  Native PowerShell usage-reset template embedded in the 2.2.21 main bundle.
- `packaging/package.json`
  electron-builder configuration reconstructed from the release build.
- `plugins/`
  Plugin resources shipped next to `app.asar`.
- `package.json`
  Runtime metadata from Prime Code 2.2.25.

## 2.2.25 changes

- Fixed the titlebar Freebuff button so it opens the provider sign-in dialog
  with Freebuff already selected instead of showing the generic provider picker.
- Bumped the app version to 2.2.25 (package metadata, renderer, About tab).

## 2.2.24 changes

- Fixed usage reset route rotation: WARP is forced into WireGuard proxy mode, the
  tunnel endpoint is reset, protocols cycle on failure, reset waits for Connected,
  and the registration is renewed when the exit IP does not change.
- Added a Freebuff sign-in button to the titlebar usage pill that opens the
  bundled Freebuff provider sign-in flow.
- Removed Antigravity fully: bundled plugin, provider settings, icons, app lists,
  and translations; plugin registration prunes old opencode-agy entries.
- Bumped the app version to 2.2.24 (package metadata, renderer, About tab).

## 2.2.23 changes

- Added a titlebar usage pill next to the Windows caption buttons showing
  today's token total, allowance left, reset progress, and an inline reset
  button that runs the usage reset.
- The reset PowerShell now starts hidden (direct `powershell.exe` spawn with
  `-WindowStyle Hidden`) instead of through `cmd.exe /c start`, so no console
  window appears while it works.
- Restored the staged-update NSIS include so updates unpack beside the
  installed app and swap in without the interactive installer flow.
- Bumped the app version to 2.2.23 (package metadata, renderer, About tab).

## 2.2.22 changes

- Refreshed `prime.md` and `prime-strict.md`, the bundled prompt packs.
- Bumped the prompt-pack seed so saved copies of the bundled packs refresh on
  startup while custom packs stay untouched.
- Bumped the app version to 2.2.22 (package metadata, renderer, About tab).

## 2.2.21 changes

- Native automatic usage reset is always enabled in the main bundle; the
  persisted `usageAutoReset` flag no longer disables the log watcher.
- Added the `/reset` composer slash command to run the reset bridge manually.
- Removed the manual reset corner pill, the composer quick-reset button, the
  auto-reset switches, and their settings rows. The stock UI is unchanged.
- Bumped the app version to 2.2.21 (package metadata, renderer, About tab).

## Build notes

- This is a reconstructed archive, not a turnkey checkout. Monorepo manifests
  (`tsconfig.json`, workspace package.json files, bundler configs) were not in
  the source maps and are not included.
- The compiled `electron/desktop-bundle.js` is the 2.2.21 main bundle.
- `packaging/README.md` describes the electron-builder setup used for the
  release.
