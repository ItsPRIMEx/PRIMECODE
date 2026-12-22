# ZenithCode — educational demo

A fictional product site: **ZenithCode**, a terminal-first AI coding agent gated by
36-hour access keys (`ZC-XXXX-XXXX-XXXX-XXXX`) minted through a sponsored
checkpoint. Independent build with original copy, branding and identity —
created as a learning project to study how timed-license key systems,
single-use checkpoint tokens and device (HWID) locking work end to end.

## Pages

| Route         | What it demonstrates                                       |
| ------------- | ---------------------------------------------------------- |
| `/`           | Landing: hero, download cards, features, 3-step flow, live status |
| `/key`        | Access Portal: Discord sign-in → checkpoint → key + countdown |
| `/verify`     | Key check + first-check HWID binding                        |
| `/buy`        | Store tiers that skip the checkpoint                        |
| `/jailbreaks` | "Unlocks Hub" describing the unlocked builds                |
| `/terms`      | Terms of service for the demo                               |

## Backend (fully simulated, node:sqlite)

- `POST /api/auth/discord` — simulated OAuth identity
- `POST /api/session/start` — one-time HttpOnly `zc_state` token
- `POST /api/checkpoint/workink` / `lootlabs` — consume token (409 on replay), mint key
- `POST /api/key/verify` — status + HWID first-check binding
- `POST /api/key/purchase` — instant keys (1 or 7)
- `GET /api/stats`, `GET /api/downloads/[build]`, `GET /api/health`

Data lives in `.data/zenith.db` (WAL). Keys auto-expire via a lazy sweep.

## Run

```bash
npm install
npm run dev      # http://localhost:3000
```

Splash screen plays once per browser session (skipped for reduced-motion users).

Educational demo — not a real product, not affiliated with any existing service.
