# Corsair.io

A multiplayer pirate sandbox for the browser. Sail a sloop, fight other players in broadside duels, haul cargo between islands, and crew up with friends.

> **Status:** planning and foundational development (Milestone 0).

## Concept

- **PvP-first.** Naval combat is the core. Trading, loot and upgrades exist to give players a reason to sail into dangerous waters.
- **Server-authoritative.** The Go server decides movement, hits, loot, trades and permissions. The client only sends requests and renders results.
- **Ships as shared spaces.** Larger ships have physical cannon stations. A Captain can delegate the helm to a Helmsman.
- **Simple 2D rules, 3D look.** Gameplay runs on a flat 2D simulation. Waves, pitch and roll are visual only.

## Planned stack

| Layer | Technology |
|---|---|
| Server | Go, WebSocket, fixed 20 Hz simulation, SQLite, Air (live reload) |
| Client | SvelteKit, TypeScript, Three.js |
| Protocol | Versioned binary protocol over WebSocket |
| Deployment | Docker |

Rust/WASM is deferred until profiling shows a need.

## Documentation

| Document | Purpose |
|---|---|
| [docs/game_design_document.md](docs/game_design_document.md) | Vision, target audience, core loop, art direction & UI/UX philosophy |
| [docs/game_mechanics.md](docs/game_mechanics.md) | Source of truth for simulation, physics, combat, network protocol & gameplay formulas |
| [docs/roadmap_client.md](docs/roadmap_client.md) | Comprehensive client roadmap, technical specifications & visual overhaul phases |
| [docs/roadmap_server.md](docs/roadmap_server.md) | Comprehensive server roadmap, authoritative architecture & backend milestones |
| [docs/concept-art](docs/concept-art) | Ship concept art & visual style references |

If documents conflict on game simulation rules, `docs/game_mechanics.md` is the authoritative source of truth.

## Milestones

| Milestone | Goal |
|---|---|
| M0 | Foundation, CI, protocol skeleton, session config editor |
| M1 | Sailing, cannon and hook |
| M2 | PvP combat, sinking and respawn |
| M3 | Docking, trading and cargo |
| M4 | Accounts, bank and persistence |
| M5 | Crew, stations and helm delegation |
| M6 | More ships, events and public alpha readiness |

## Repository layout

```text
corsair-io/
├── docs/        # rules, protocol spec, fixtures, concept art
├── server/      # Go authoritative server
└── client/      # SvelteKit + Three.js client
```

## Getting started (Server)

Prerequisites: Go 1.26+ and (optionally) [Air](https://github.com/air-verse/air) for live reload.

```bash
# Run server test suite
make test

# Run format and vet checks
make lint

# Build binary to server/bin/corsair-server
make build

# Run the compiled binary
make run

# Start server with Air live-reload
make dev
```

## Getting started (Client)

Prerequisites: Node.js 20+ and npm.

```bash
# Install client dependencies
make install         # or: cd client && npm install

# Run client unit test suite (Vitest)
make client-test

# Run TypeScript checks and linting (svelte-check, prettier, eslint)
make client-lint

# Build static bundle to client/build
make client-build

# Start Vite client development server (proxies /api and /ws to :8080)
make client-dev
```

## Running Full Dev Stack & Test Suite

```bash
# Start both Go server (Air) and Vite client dev server together
make dev-all

# Run both server (Go) and client (Vitest) test suites
make test-all
```

## Docker Deployment

```powershell
# Build and run server via docker compose
docker compose up -d --build

# Verify health
curl http://localhost:8080/api/health
```
