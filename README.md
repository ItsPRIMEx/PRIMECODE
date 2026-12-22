# Prime Code

Source folders for the Prime Code desktop app, website, and Discord bot.

## Folders

| Folder | Contents |
| --- | --- |
| `app/` | Prime Code desktop client source: recovered TypeScript/TSX sources, Electron main/preload files, reset customization, reconstructed electron-builder config, and packaging notes. |
| `web/` | Prime Code website source (`getprimecode.pages.dev`): Next.js frontend and Cloudflare Worker API. |
| `bot/` | `primecode-bot` Discord bot source: slash commands, live stats presence loop, and verification link. |

## Quick start

### App

See [`app/README.md`](app/README.md) and [`app/customizations/README.md`](app/customizations/README.md).

- `app/package.json` is the runtime package metadata.
- `app/packaging/package.json` is the reconstructed electron-builder configuration.
- The original custom NSIS include (`build/installer.nsh`) was not present in the installed package and is not included.

### Website

```bash
cd web
npm install
npm run dev
```

Deploy with Wrangler (see `web/wrangler.jsonc` and `web/README.md`). Copy `web/.env.example` to `.env.local` and fill in your own values.

### Bot

```bash
cd bot
npm install
npm start
```

Copy `bot/.env.example` to `.env` and fill in your own Discord credentials.

## Credentials

This repository does not contain live `.env` files, tokens, or other credentials. Only `.env.example` templates are included.
