# Corsair.io

A multiplayer pirate sandbox for the browser. Sail a sloop, fight other players in broadside duels, haul cargo between islands, and crew up with friends.

> **Status:** planning. No code has been written yet. The design and roadmaps below are the starting point for Milestone 0.

## Concept

- **PvP-first.** Naval combat is the core. Trading, loot and upgrades exist to give players a reason to sail into dangerous waters.
- **Server-authoritative.** The Go server decides movement, hits, loot, trades and permissions. The client only sends requests and renders results.
- **Ships as shared spaces.** Larger ships have physical cannon stations. A Captain can delegate the helm to a Helmsman.
- **Simple 2D rules, 3D look.** Gameplay runs on a flat 2D simulation. Waves, pitch and roll are visual only.

## Planned stack

| Layer | Technology |
|---|---|
| Server | Go, WebSocket, fixed 20 Hz simulation, SQLite |
| Client | SvelteKit, TypeScript, Three.js |
| Protocol | Versioned binary protocol over WebSocket |
| Deployment | Docker |

Rust/WASM is deferred until profiling shows a need.

## Documentation

| Document | Purpose |
|---|---|
| [implementation_plan.md](implementation_plan.md) | Source of truth for game rules, architecture, protocol and milestones |
| [roadmap_server_v1.md](roadmap_server_v1.md) | Server work breakdown (Go) |
| [roadmap_client_v1.md](roadmap_client_v1.md) | Client work breakdown (SvelteKit, Three.js) |
| [docs/concept-art](docs/concept-art) | Ship concept art |

If these documents disagree, `implementation_plan.md` wins.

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

## Repository layout (planned)

```text
corsair-io/
├── docs/        # rules, protocol spec, fixtures, concept art
├── server/      # Go authoritative server
└── client/      # SvelteKit + Three.js client
```

## Development approach

- Test-driven: write the failing test first, then the code.
- Each milestone produces a runnable build and ends with a short two-player playtest.
- Commits follow conventional prefixes: `feat:`, `fix:`, `test:`, `refactor:`, `docs:`.

## Getting started

Setup, build and run instructions will be added in Milestone 0, once the server and client scaffolds exist.

