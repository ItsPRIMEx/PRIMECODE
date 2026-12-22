# Prime Code 2.2.22 - source archive

Reconstructed source for the Prime Code desktop client plus the packaging and
reset customizations used for the 2.2.22 release.

## Layout

- `app/`, `client/`, `gui-plugins/`, `patchmark/`, `plugin/`, `plugin-browser/`,
  `protocol/`, `schema/`, `session-ui/`, `src/`, `ui/`, `util/`
  TypeScript / TSX source recovered from the application's embedded source maps.
- `electron/`
  Main-process files taken from the packaged 2.2.21 app:
  - `bootstrap.js`, `cloudflare-client.js`, `primecode-rpc.js` - readable sources
  - `preload-index.cjs` - packaged preload script
  - `desktop-bundle.js` - compiled main bundle (2.2.21; auto-reset gate always on)
  - `index.deobfuscated.js` - string-decoded reference for the older main entry
- `customizations/prime-reset-template.ps1`
  Native PowerShell usage-reset template embedded in the 2.2.21 main bundle.
- `packaging/package.json`
  electron-builder configuration reconstructed from the release build.
- `plugins/`
  Plugin resources shipped next to `app.asar`.
- `package.json`
  Runtime metadata from Prime Code 2.2.22.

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
