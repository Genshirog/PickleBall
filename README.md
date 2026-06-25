# 🥒 The Pickle Podium v2

Multi-court live pickleball scoring system for Raspberry Pi.  
One server handles up to 4 courts. Referee phones + scoreboard TVs connect via browser.

---

## Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2a. Development (two terminals, hot reload)
```bash
# Terminal 1 — Hono API server on :9000
npm run dev:server

# Terminal 2 — Vite client on :5173 (proxies /api and /ws to :9000)
npm run dev:client
```
Open `http://localhost:5173` in your browser.

### 2b. Production (Pi deployment)
```bash
# Build client into dist/client, compile server into dist/server
npm run build

# Run the single server — serves client + API on :9000
npm start
```

---

## Device Setup

### Referee tablet
```
http://<pi-ip>:9000/?role=referee&court=1
```
- Install as PWA: iOS Safari → Share → "Add to Home Screen"
- Android Chrome → ⋮ → "Install app"

### Scoreboard TV / monitor
```
http://<pi-ip>:9000/?role=scoreboard&court=1
```
Change `court=1` to `court=2`, `court=3`, or `court=4` for other courts.

---

## URL Routing

| URL | Behaviour |
|-----|-----------|
| `/` | Court select screen (pick 1–4, then role) |
| `/?role=referee&court=N` | Go straight to referee for court N |
| `/?role=scoreboard&court=N` | Go straight to scoreboard for court N |

---

## Architecture

```
pickle-podium/
├── server/
│   ├── domain/
│   │   ├── Match.ts          ← pure pickleball game logic
│   │   └── Court.ts          ← owns one Match at a time
│   ├── infra/
│   │   ├── db.ts             ← SQLite (matches + events tables)
│   │   ├── StateStore.ts     ← holds 4 Court instances in memory
│   │   └── WebSocketHub.ts   ← WS rooms keyed by courtId
│   ├── api/
│   │   ├── routes/
│   │   │   ├── courts.ts     ← GET /api/courts, POST /api/courts/:id/match
│   │   │   ├── scoring.ts    ← POST /api/courts/:id/point, /undo
│   │   │   └── ws.ts         ← WebSocket upgrade handler
│   │   └── index.ts          ← Hono app assembly + static file serving
│   └── main.ts               ← boot, network logging
├── client/
│   ├── src/
│   │   ├── stores/
│   │   │   └── courtStore.ts ← WS connection + REST actions
│   │   ├── views/
│   │   │   ├── Referee.ts    ← referee DOM renderer
│   │   │   ├── Scoreboard.ts ← scoreboard DOM renderer
│   │   │   └── CourtSelect.ts← landing screen
│   │   └── main.ts           ← URL routing, view switching
│   ├── public/
│   │   ├── sw.js             ← service worker (offline cache)
│   │   └── manifest.webmanifest
│   ├── index.html
│   └── vite.config.ts
├── shared/
│   └── types.ts              ← MatchSnapshot, WsMessage, CourtEvent
└── package.json
```

## REST API

| Method | Path | Body | Description |
|--------|------|------|-------------|
| GET | `/api/courts` | — | Snapshot of all 4 courts |
| GET | `/api/courts/:id` | — | Snapshot of one court |
| POST | `/api/courts/:id/match` | `MatchConfig` | Start a new match |
| POST | `/api/courts/:id/point` | `{ rallyWinner: 0\|1 }` | Award a point |
| POST | `/api/courts/:id/undo` | — | Undo last action |
| GET | `/api/health` | — | Health check |
| WS | `/ws?court=N` | — | Live state stream |

## Scoring Rules (pickleball sideout)

- Only the serving team scores.
- Games to 11, win by 2. Configurable.
- Doubles: server #1 → server #2 → side out.
- Match point highlight at `pointsToWin - 2`.
- First serve exception: game starts at `0–0–2`.
