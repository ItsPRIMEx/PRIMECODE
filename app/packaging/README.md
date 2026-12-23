# Packaging

`package.json` here is the electron-builder configuration used to produce
`Prime-Code-Setup-2.2.24.exe`.

Build stage layout:

- `out/` - packaged main and renderer files
- `node_modules/` - runtime dependencies (including the unpacked
  `@lydell/node-pty-win32-x64` module)
- `resources/` - in-asar resources (`icons/`, `linux/`, `windows/`,
  `ai.primecode.desktop.metainfo.xml`)
- `resources/windows/installer.nsh` - custom NSIS include (staged updates,
  per-channel install directory, process checks)
- `extra/` - `opencode-cli.exe` and `opencode-cli.version` copied to
  `resources/` by `extraResources`
- `plugins/` - copied to `resources/plugins`
- `build/icon.ico` - application icon

The merged `package.json` at the stage root combines runtime metadata
(`license`, `homepage`, `author`, `desktopName`) with the `build` block from
this directory. Built with electron-builder 26.18.0 and Electron 44.9.1:

```
npx electron-builder@26.18.0 --win nsis --x64 --publish never
```

`nsis.include` points at `resources/windows/installer.nsh`. Without that
include the installer drops the `--stage` handler and the updater falls back
to the interactive installer flow.

Staged installs also rely on the `customInstallStagedApp` hook in
app-builder-lib's `templates/nsis/include/installer.nsh`: the template calls
the macro before `extractEmbeddedAppPackage` and skips extraction when it
reports `$R0 == "installed"`. Apply that template hook to the app-builder-lib
copy used for the build (26.18.0); the custom include defines the macro.
