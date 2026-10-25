# PRIMECODE

PRIMECODE is a rebranded fork of [ZCode](https://github.com/zai-org/ZCode) v3.16.2,
Z.AI's open source AI coding workbench (desktop, web and terminal agent).

## What this fork changes

- Product name rebranded ZCode -> PRIMECODE across user-visible strings
  (i18n en-US/zh-CN locales, web index.html title, share landing page)
- Root package renamed to primecode; version kept at 3.16.2
- docs/PRIMECODE-PROVIDERS.md added: OpenCode-style provider quick start
  (token + base URL only, everything else pre-configured)
- No functional changes. All core agent, server, desktop, CLI and RPC code is unmodified upstream source.

## Provenance and license

- Upstream: https://github.com/zai-org/ZCode (Apache-2.0)
- Upstream copyright and the original LICENSE are preserved unchanged.
- This fork adds no additional restrictions. See LICENSE and NOTICE.md.

## Build (web client)

```bash
corepack enable
pnpm install
pnpm dev:web
# production web build:
pnpm --filter @zcode/web build
```

Requires 8 GB+ RAM for the production build. Desktop (Electron) packaging: see docs/.
