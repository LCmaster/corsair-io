# Corsair.io — Frontend Client Roadmap v1 (SvelteKit + TypeScript + Three.js)

**Source of truth for rules:** [implementation_plan.md](implementation_plan.md).
**Companion:** [roadmap_server_v1.md](roadmap_server_v1.md). Each milestone lists what it needs from the server.
**Method:** TDD for logic (codec, interpolation, prediction, stores, input mapping). Rendering is verified visually and with a few smoke tests; keep rules out of components.

Legend: `[ ]` todo, `[x]` done. Items marked **(gate)** must pass before the milestone closes.

---

## Structure

```text
client/src/
├── lib/
│   ├── network/   # codec.ts, socket.ts (state machine), api.ts (REST), snapshot buffer
│   ├── game/      # input mapping, prediction, interpolation, entity store (pure TS, no Three)
│   ├── three/     # SceneManager, Ocean, ShipView, IslandView, Projectiles, Rope, VFX
│   ├── audio/     # procedural SFX
│   └── stores/    # Svelte stores: connection, self, hud, crew, port, chat
└── routes/
    ├── +page.svelte          # game: canvas + HUD
    └── editor/+page.svelte   # session config editor (M0)
```

Rules:
- The client never decides outcomes (damage, loot, trades). It sends requests and renders server state.
- Visual waves, pitch and roll are **presentation only**. Wave height must never be sent to the server or influence aim and collisions.
- `lib/game` and `lib/network` have no dependency on Three.js or Svelte so they run under Vitest.
- Market prices are shown only while docked and cleared on leaving.
- Use Svelte 5 runes or stores consistently; pick one approach in M0 and document it.

---

## M0 — Foundation & Session Editor

**Outcome:** an app shell that builds and tests in CI, a protocol codec verified against server fixtures, and a working session config editor.

### C0.1 Tooling
- [x] Scaffold SvelteKit + TypeScript + Vite; adapter-static for embedding in the Go binary.
- [x] ESLint, Prettier, `svelte-check`, Vitest, Playwright (smoke) in CI.
- [x] Pin Node and package-manager versions; `.nvmrc`.
- [x] Dev proxy to the Go server (`/api`, `/ws`).
- [x] Decide state approach (runes vs stores) and error/toast conventions.

### C0.2 Codec (TDD)
- [x] Load the server's hex fixtures (`docs/fixtures/*.hex`) in Vitest; test encode and decode for each opcode, byte for byte.
- [x] Test: decoder rejects truncated data, bad opcodes, oversized strings without throwing uncaught errors (returns a typed error).
- [x] Little-endian `DataView` reader/writer helpers; no allocations in the hot decode path where practical.
- [x] Protocol version constant and handshake builder (`CmdAuth`).

### C0.3 Socket manager (TDD)
- [x] State machine: `idle → connecting → authenticating → connected → reconnecting → closed`.
- [x] Test: reconnect with backoff; auth failure stops retries; server close codes mapped to user messages.
- [x] Message dispatch to typed handlers; unknown messages logged, not fatal.
- [x] Connection status store and a small connection indicator component.

### C0.4 Session editor
- [x] Route `/editor`: load the current config (`GET /api/config/current`) or start from a template.
- [x] Forms: world size, islands (name, position, radius, dock radius), sandbars, commodities and per-island price matrix, bank cap, shipwreck interval.
- [x] 2D map preview (SVG or canvas): drag islands and sandbars, see dock radii and sandbars; click to select.
- [x] Live validation through `POST /api/config/validate`, errors shown inline and on the map (for example overlapping islands in red).
- [x] Show computed **floor price** per commodity from the validation response.
- [x] Import/export JSON file; copy-launch-command helper (`server -config session.json`).
- [x] Tests: form state ↔ JSON round trip; validation error mapping; undo/redo of map edits.

**Gate:** CI green; all server fixtures decode identically; editor exports a config that the server accepts and loads. (Verified & Complete, tagged `client-m0`)
**Contract for client:** protocol spec + hex fixtures, `/api/config/validate`, `/api/config/current`, guest-token endpoint, `/api/health`.

---

## M1 — Sailing, Cannon & Hook

**Outcome:** two browsers see each other sailing, shooting and hooking.

### C1.1 Game state (TDD, pure TS)
- [x] Entity store keyed by server entity ID (ships, projectiles, crates); add/update/remove from snapshots.
- [x] Snapshot ring buffer with server-tick timestamps; clock offset estimation.
- [x] Interpolation: render remote entities ~100 ms in the past; test with jittery and out-of-order snapshots, packet loss, and sudden teleports (snap if gap is large).
- [x] Heading interpolation across the ±π wrap (test).
- [x] Event queue for `cannonFire`, `hookLatch`, `crateCollected` consumed by VFX.

### C1.2 Input
- [x] Input mapper: W/S stepped sail notches (Furled [0], Slow [1], Cruising [2], Battle [3], Fast [4], Full [5]; no reverse), A/D arcade snap rudder, `1/2`/`Q` tool switch, click/space fire, `R` repair, `F` dock (docking UI in M3).
- [x] Sample input at a fixed rate; sequence numbers; send only on change plus periodic keepalive.
- [x] Test: key combos, focus loss clears inputs, pointer lock handling.
- [x] Mouse orbit and zoom independent from game input.
- [x] Aim computation: camera ray → water-plane point → `aimYaw` and `aimPitchDist` (clamped to range). Test with fixed camera fixtures.

### C1.3 Prediction (only if needed)
- [x] Start without prediction; measure input-to-screen latency on LAN and with simulated 100 ms RTT.
- [x] If sailing feels sluggish: predict the local ship with the same kinematics constants as the server, reconcile on `ackInputSeq`, smooth corrections (test reconciliation with injected drift).
- [x] Decision recorded in `docs/` with measurements.

### C1.4 Three.js scene
- [x] `SceneManager`: renderer, resize, render loop decoupled from network ticks, quality settings.
- [x] Ocean: tropical depth shader blending crystal turquoise shallows with animated caustics into deep azure, shoreline surf foam, and horizon fog.
- [x] Sloop mesh (procedural low-poly), dynamic curving wake ribbon mesh, sails; ships sample the *visual* wave function at their 2D position for bob, pitch and roll.
- [x] Dynamic 3D hull heeling (outward roll on turns based on speed and rudder) and acceleration squat pitch.
- [x] Island, sandbar visuals (tropical mounds, palm trees, docking radius ring, shoal reefs).
- [x] Dual camera mode (`C` key toggle between immersive Chase View and high Tactical Aerial View) with smooth orbit and zoom.
- [x] Object pooling for projectiles and VFX.

### C1.5 Weapons presentation
- [x] Broadside cone overlay (±50°) on the manned side, red/green validity; bow/stern blind spots visible.
- [x] Water-surface landing reticle dynamically color-coded by broadside sector validity (cyan / red).
- [x] Cannon muzzle flash and smoke, projectile mesh, splash on landing.
- [x] Hook mode: range ring, aim line, reticle; rope renderer for the reel (0.5 s), crate attached and removed on `crateCollected`.
- [x] Reload and hook cooldown indicators.

### C1.6 HUD
- [x] Speed, heading, throttle, rudder; reload bar; hook cooldown; tool indicator.
- [x] Overhead 3D ship billboards (Captain Name, level badge, dynamic health integrity bar).
- [x] Minimap: north-up local radar (self, in-range ships/crates, islands, sandbars, border) plus `M` full-world chart (see docs/minimap_plan.md); connection and ping display.
- [x] Controls hint overlay for the first session.

### C1.7 Tests
- [x] Vitest: interpolation, input mapping, aim math, snapshot application.
- [x] Playwright smoke: page loads, connects to a test server, shows a ship.
- [x] Two-browser manual playtest checklist in `docs/playtest.md`.

**Gate:** two people sail, fire and hook for 10 minutes; remote ships look smooth at 60 fps on a mid-range laptop; no console errors.
**Needs from server:** `MsgWelcome`, `MsgWorldSnapshot`, combat events, crate spawn endpoint for testing.

---

## M2 — PvP Combat & Respawn

### C2.1 Combat feedback
- [ ] Hit impact effects (sparks, splinters), damage flash on the hit hull, camera shake scaled by damage.
- [ ] Sinking animation (tilt, sink, bubbles) triggered by `sunk`; wreck crate appears when the server sends it.
- [ ] Health bar over ships and in the HUD; low-health warning.
- [ ] Spawn-protection visual (shimmer, timer) and protected-state indicator for others' ships.
- [ ] Death screen with killer name, brief summary, respawn countdown, respawn button.
- [ ] Kill/death feed (top-right) from combat events.

### C2.2 Game flow
- [ ] Main menu: name entry, play as guest.
- [ ] Respawn handling: camera transitions, input unlocked at the right time, no stale state from the previous ship.
- [ ] Reconnect UX: "reconnecting…" overlay while the hulk window is open; restore on success; clear message when it failed.

### C2.3 Audio (basic)
- [ ] Web Audio procedural SFX: cannon, hit, splash, sinking, hook, UI. Master volume and mute persisted in localStorage.

### C2.4 Tests
- [ ] Vitest: event → VFX trigger mapping; death/respawn state store transitions; reconnect state machine integration.
- [ ] Playwright with the server AI enabled: a simulated fight produces a death screen.

**Gate:** two humans complete several fights; feedback is understandable ("did you know why you died?").
**Needs from server:** `hit`/`sunk` events, health and protection state, respawn timing.

---

## M3 — Trading & Cargo

### C3.1 Docking UX
- [ ] `F` prompt when inside a dock perimeter; show why docking is blocked (hostile shot within 10 s, cooldown, outside perimeter).
- [ ] Countdown ring for docking and undocking; cancel hint.
- [ ] Ghost-hull rendering for docked ships (translucent, no nameplate) and identity reveal on undocking.
- [ ] Camera and HUD changes when docked.

### C3.2 Port UI (Svelte modals)
- [ ] Tabs: Market, Shipyard (upgrade track), Bank (disabled for guests until M4), Jettison list.
- [ ] Market: commodity rows with price, owned count, `+1/+10/+50/MAX/ALL`, hold usage bar showing **all occupants' goods** versus capacity.
- [ ] "Not traded here" section with jettison.
- [ ] Optimistic UI is not used for money: show pending state and wait for the server snapshot.
- [ ] Prices cleared on leaving port; no price cache anywhere.
- [ ] Error toasts mapped from server rejection codes (capacity, funds, off-catalog).

### C3.3 Economy HUD
- [ ] Carried gold, hold used/max, Wood count.
- [ ] Crate loot popups with the 75/25 split text.
- [ ] Sinking summary showing converted amounts.
- [ ] Optional hint of floor price (decision pending in the plan, §11).

### C3.4 Tests
- [ ] Vitest: port store, quantity helpers (clamping, MAX calculation), error mapping, price clearing.
- [ ] Playwright: dock, buy, undock, sell at the second island on a seeded config.

**Gate:** a first-time player completes a profitable trade without help; no UI action can display a balance the server hasn't confirmed.
**Needs from server:** `MsgPortMarket`, action rejection codes, inventory and hold fields.

---

## M4 — Accounts & Bank

### C4.1 Auth UI
- [ ] Register/login/logout forms with validation and error states; password never logged.
- [ ] Guest → registered upgrade flow in place from the Bank tab; keep the session alive.
- [ ] Token handling: short-lived token kept in memory; refresh strategy; never in URLs.

### C4.2 Bank & cosmetics
- [ ] Bank tab: balance, cap, deposit (fee preview 10%), withdraw; pending and failure states.
- [ ] Cosmetics: hull tint, sail color, emblem pickers; locked items shown with unlock info; preview on a ship model.
- [ ] Persist display preferences (audio, graphics) locally.

### C4.3 Tests
- [ ] Vitest: fee preview math, cap clamping, upgrade flow state.
- [ ] Playwright: register, deposit, restart server, login, balance remains.

**Gate:** banking is understandable and failures never leave the UI showing wrong balances.

---

## M5 — Crew

### C5.1 Crew UI
- [ ] Roster panel: names, roles (Captain, First Mate, Helmsman, crew), station assignments, ping.
- [ ] Ship diagram HUD: stations (Port/Starboard), occupied/open, click to man (with 1.0 s transition indicator), helm seat.
- [ ] Join requests: from spawn menu and from the dock list of open ships; accept/decline prompts.
- [ ] Captain controls: promote First Mate, pass ownership, discharge, appoint Helmsman, reclaim helm.
- [ ] Helmsman appointment prompt: accept/decline with timeout display; indicator of who holds the helm.
- [ ] Role-aware controls: disable helm input unless this player holds the helm; disable port actions the player lacks; show clear tooltips why.

### C5.2 Station gameplay
- [ ] Per-station camera and aim cone anchored to the player's station; switch tool states persist.
- [ ] Captain-only-fires-open-station UI hint and automatic loss notification when crew takes it.
- [ ] Repair radial (`R`): 1.5 s progress ring, Wood counter, disabled states.

### C5.3 Social presentation
- [ ] Crew chat channel and events log ("X is now Helmsman", "Captain disconnected, Y is Captain").
- [ ] Nameplates showing role icons.

### C5.4 Tests
- [ ] Vitest: crew store reducers for all `MsgSocialEvent` types, helm-holder derivation, input gating by role.
- [ ] Playwright with 3 browser contexts: join, appoint Helmsman, reclaim, Captain disconnect.

**Gate:** crews of 3–4 can coordinate without explanations from developers.

---

## M6 — Expansion & Alpha Readiness

- [ ] Meshes for the remaining classes; per-class camera distance and scale; distinct silhouettes.
- [ ] Shipyard UI: class comparison table, trade-in preview, stat allocation sliders with budgets.
- [ ] Full 10-commodity market UI with sorting and filters.
- [ ] Shipwreck beacon on the minimap, bounty board, wanted badges, leaderboard panel.
- [ ] Chat UI (Local, Crew, Global), mute/report flow, moderator and admin popovers and dashboard.
- [ ] Onboarding tutorial: sailing practice → cannon on a crate → hook → first trade.
- [ ] Graphics quality presets, FPS target (60 on mid-range), adaptive effects; WebGL fallback messaging.
- [ ] Error boundaries and offline/maintenance screens; consistent toasts.
- [ ] Accessibility: remappable keys, colour-blind friendly cone colours, reduced-motion option.
- [ ] Client telemetry (frame time, reconnects, errors) with consent.
- [ ] Production build embedded in the Go binary; bundle size budget; cache headers.

**Gate:** a new tester can join, learn the controls, fight, trade and crew up without help.

---

## Cross-Cutting Client Checklist (every milestone)
- [ ] Logic in `lib/game` or `lib/network`, covered by Vitest.
- [ ] Server remains authoritative; no client-side gameplay decisions.
- [ ] Every new server message has a codec test against the shared fixtures.
- [ ] Error and loading states designed, not just the happy path.
- [ ] 60 fps check on a mid-range device; no per-frame allocations in hot paths.
- [ ] Manual playtest note added to `docs/playtest.md`.
- [ ] CI green (lint, `svelte-check`, tests, build).

---

## Server ↔ Client Dependency Summary

| Milestone | Client is blocked until the server provides |
|---|---|
| M0 | Hex fixtures, config validate/current endpoints, guest token |
| M1 | Welcome and snapshot messages, combat events, test crate spawn |
| M2 | Hit/sunk events, health and protection state |
| M3 | Port market message, action rejection codes, inventory and hold fields |
| M4 | Auth/bank endpoints, balances in snapshot |
| M5 | Social messages, roster, helm and station state |
| M6 | Class catalog, bounty/event messages, chat and moderation messages |
