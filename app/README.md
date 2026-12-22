# Prime Code 2.2.20 - source archive

Reconstructed source for the Prime Code desktop client plus the packaging and
reset customizations used for the 2.2.20 release.

## Layout

- `app/`, `client/`, `gui-plugins/`, `patchmark/`, `plugin/`, `plugin-browser/`,
  `protocol/`, `schema/`, `session-ui/`, `src/`, `ui/`, `util/`
  TypeScript / TSX source recovered from the application's embedded source maps.
- `electron/`
  Main-process files taken from the packaged 2.2.20 app:
  - `bootstrap.js`, `cloudflare-client.js`, `primecode-rpc.js` - readable sources
  - `preload-index.cjs` - packaged preload script
  - `desktop-bundle.js` - compiled main bundle (reference only; identifiers obfuscated)
  - `index.deobfuscated.js` - string-decoded reference for the older main entry
- `customizations/prime-reset-template.ps1`
  Native PowerShell usage-reset template embedded in the 2.2.20 main bundle.
- `packaging/package.json`
  electron-builder configuration reconstructed from the release build.
- `plugins/`
  Plugin resources shipped next to `app.asar`.
- `package.json`
  Runtime metadata from Prime Code 2.2.20.

## Build notes

- This is a reconstructed archive, not a turnkey checkout. Monorepo manifests
  (`tsconfig.json`, workspace package.json files, bundler configs) were not in
  the source maps and are not included.
- The compiled `electron/desktop-bundle.js` is the exact 2.2.20 release bundle;
  use it as reference when rebuilding the custom reset flow.
- `packaging/README.md` describes the electron-builder setup and the missing
  custom NSIS include.
