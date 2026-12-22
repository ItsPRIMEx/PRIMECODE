# Packaging

`package.json` here is the electron-builder configuration used to produce
`Prime-Code-Setup-2.2.21.exe`.

Build stage layout:

- `out/` - packaged main and renderer files
- `node_modules/` - runtime dependencies (including the unpacked
  `@lydell/node-pty-win32-x64` module)
- `resources/` - in-asar resources (`icons/`, `linux/`, `windows/`,
  `ai.primecode.desktop.metainfo.xml`)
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

No custom NSIS include is attached to this configuration.
