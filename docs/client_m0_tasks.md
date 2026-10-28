# Client M0 — Step-by-Step Task List

Fine-grained breakdown of **Client Milestone 0** from [roadmap_client_v1.md](../roadmap_client_v1.md). Rules and specifications come from [implementation_plan.md](../implementation_plan.md).

**How to use:** work top to bottom. Each step is small enough for an atomic git commit. TDD steps are written as **Red** (failing test), **Green** (minimum implementation), **Refactor**. Every item is marked `[x]` upon completion and committed immediately.

**Environment detected:** Node 22.20.0, npm 10.8.0, Git 2.46.2.

---

## Phase A — Client Scaffolding & Tooling

### A1. SvelteKit Project Setup
- [x] A1.1 Initialize SvelteKit project in `client/` using Vite + TypeScript + Svelte 5.
- [x] A1.2 Configure `svelte.config.js` and `vite.config.ts`.
- [x] A1.3 Add `@sveltejs/adapter-static` for building static assets.
- [x] A1.4 Verify `.gitignore` ignores `client/node_modules/`, `client/.svelte-kit/`, and `client/build/`.
- [x] A1.5 Run initial `npm install` and verify `npm run build` succeeds.
- [x] A1.6 Commit: `chore(client): initialize SvelteKit project and static adapter`.

### A2. Test Runner & Quality Tools (Vitest)
- [x] A2.1 Install Vitest, `@testing-library/svelte`, and `jsdom`.
- [x] A2.2 Configure `vitest.config.ts` for unit testing pure TypeScript logic without browser overhead.
- [x] A2.3 Write a smoke test in `client/src/lib/smoke.test.ts` asserting test environment sanity.
- [x] A2.4 Add `npm test` script and verify `npm test` runs and passes.
- [x] A2.5 Add `npm run check` (`svelte-check`) and linting scripts to `package.json`.
- [x] A2.6 Commit: `chore(client): configure Vitest and quality scripts`.

### A3. Vite Dev Proxy to Go Server
- [x] A3.1 Configure Vite proxy in `vite.config.ts` forwarding `/api` and `/ws` to `http://localhost:8080`.
- [x] A3.2 Ensure WebSocket upgrade (`ws: true`) is enabled on the proxy for `/ws`.
- [x] A3.3 Test API proxying against the running Go `/api/health` endpoint.
- [x] A3.4 Commit: `chore(client): configure dev proxy for API and WebSocket`.

### A4. Dev Script Integration (`dev.ps1`)
- [x] A4.1 Add `client:test`, `client:lint`, `client:build`, and `client:dev` commands to `dev.ps1`.
- [x] A4.2 Verify `powershell -File .\dev.ps1 client:test` runs Vitest.
- [x] A4.3 Commit: `chore: integrate client scripts into dev.ps1`.

### A5. CI Workflow for Client
- [ ] A5.1 Create `.github/workflows/client.yml` triggered on paths `client/**` and `.github/workflows/client.yml`.
- [ ] A5.2 Configure jobs: Node setup, dependency install with `npm ci`, linting, `svelte-check`, and `npm test`.
- [ ] A5.3 Commit: `ci(client): add GitHub Actions workflow`.

---

## Phase B — Protocol Codec & Binary Wire Format (TDD)

### B1. Binary Reader & Writer Helpers (DataView)
- [ ] B1.1 **Red:** Unit tests in `client/src/lib/network/binary.test.ts` for little-endian reading/writing of `u8`, `u16`, `u32`, `i8`, `f32`.
- [ ] B1.2 **Red:** Test string readers with length prefix and bounds checking (`ErrTruncated`, `ErrOversize`).
- [ ] B1.3 **Green:** Implement `client/src/lib/network/reader.ts` and `writer.ts` using `DataView` and `ArrayBuffer`.
- [ ] B1.4 **Red/Green:** Test non-finite float rejection (`NaN`, `±Infinity` in `f32`).
- [ ] B1.5 Commit: `feat(client): little-endian binary reader and writer helpers`.

### B2. Client Message Encoders (Client → Server)
- [ ] B2.1 **Red:** Test `CmdAuth` (0x00) encoding (`protocolVersion: u16`, `token: string`).
- [ ] B2.2 **Green:** Implement `encodeCmdAuth`.
- [ ] B2.3 **Red:** Test `CmdInput` (0x01) encoding (exact 15 bytes: `seq: u32`, `throttle: i8`, `rudder: i8`, `aimYaw: f32`, `aimPitchDist: f32`, `flags: u8`).
- [ ] B2.4 **Green:** Implement `encodeCmdInput`.
- [ ] B2.5 **Red:** Test `CmdPortAction` (0x02) encoding (exact 9 bytes: `actionType: u8`, `itemIdOrTargetId: u32`, `quantityOrAmount: u32`).
- [ ] B2.6 **Green:** Implement `encodeCmdPortAction`.
- [ ] B2.7 **Red:** Test `CmdChat` (0x03) and `CmdSocial` (0x04, 14 bytes) encoding.
- [ ] B2.8 **Green:** Implement `encodeCmdChat` and `encodeCmdSocial`.
- [ ] B2.9 Commit: `feat(client): client-to-server binary message encoders`.

### B3. Server Message Decoders (Server → Client)
- [ ] B3.1 **Red:** Test `MsgWelcome` (0x10) decoder with islands, sandbars, and commodity names.
- [ ] B3.2 **Green:** Implement `decodeMsgWelcome`.
- [ ] B3.3 **Red:** Test `MsgWorldSnapshot` (0x11) decoder (self state, ships, projectiles, crates).
- [ ] B3.4 **Green:** Implement `decodeMsgWorldSnapshot`.
- [ ] B3.5 **Red:** Test `MsgCombatEvent` (0x12, 24 bytes) decoder.
- [ ] B3.6 **Green:** Implement `decodeMsgCombatEvent`.
- [ ] B3.7 **Red:** Test truncated packet safety (decoder returns typed error, never throws uncaught exceptions).
- [ ] B3.8 Commit: `feat(client): server-to-client binary message decoders`.

### B4. Cross-Language Protocol Fixtures
- [ ] B4.1 Write Vitest test loading hex fixtures from `docs/fixtures/` and asserting byte-exact compatibility with Go server.
- [ ] B4.2 Commit: `test(client): cross-language protocol compatibility tests`.

---

## Phase C — Socket Manager & Handshake State Machine (TDD)

### C1. Connection State Machine
- [ ] C1.1 **Red:** Test state transitions: `idle -> connecting -> authenticating -> connected -> reconnecting -> closed`.
- [ ] C1.2 **Green:** Implement `client/src/lib/network/socket.ts` managing WebSocket lifecycle and event dispatching.
- [ ] C1.3 **Red:** Test reconnection backoff with jitter and max attempt limits.
- [ ] C1.4 **Green:** Implement exponential backoff in `socket.ts`.
- [ ] C1.5 Commit: `feat(client): WebSocket connection state machine and backoff`.

### C2. Handshake & Auth Protocol
- [ ] C2.1 **Red:** Test sending `CmdAuth` immediately upon WebSocket open.
- [ ] C2.2 **Red:** Test handling server auth rejection / close codes.
- [ ] C2.3 **Green:** Implement handshake protocol in `socket.ts`.
- [ ] C2.4 **Red/Green:** Reactive Svelte store `connectionStatus` exposing status, ping, and last error.
- [ ] C2.5 Commit: `feat(client): auth handshake and connection status store`.

---

## Phase D — Session Config Editor (Route `/editor`)

### D1. Route & Navigation Shell
- [ ] D1.1 Create route `client/src/routes/editor/+page.svelte`.
- [ ] D1.2 Add clean navigation header between `/` (Game) and `/editor` (Session Editor).
- [ ] D1.3 Add template config loader initializing default 2-island 3-commodity session.
- [ ] D1.4 Commit: `feat(client): session editor route and template loader`.

### D2. 2D Interactive Map Canvas
- [ ] D2.1 Implement `client/src/lib/components/editor/MapCanvas.svelte` (SVG or 2D Canvas).
- [ ] D2.2 Render world boundary (`8000 x 8000`), islands with radii and docking rings, and sandbars.
- [ ] D2.3 Add pan and zoom controls to the map view.
- [ ] D2.4 Add click-to-select and drag-to-reposition for islands and sandbars with coordinate snapping.
- [ ] D2.5 Highlight overlapping islands or out-of-bounds entities in warning red.
- [ ] D2.6 Commit: `feat(client): 2D interactive session map canvas`.

### D3. Configuration Form Controls
- [ ] D3.1 World & Server settings form: world size, bank cap, shipwreck intervals.
- [ ] D3.2 Island manager list: add, rename, adjust radius and dock radius, delete island.
- [ ] D3.3 Commodity & Price matrix table: manage catalog prices per island.
- [ ] D3.4 Sandbar placement controls: add, reposition, resize shallow water hazards.
- [ ] D3.5 Commit: `feat(client): session editor form controls`.

### D4. Live Server Validation & Floor Price Preview
- [ ] D4.1 Connect editor to `POST /api/config/validate` with debounced input.
- [ ] D4.2 Display inline validation error badges matching error paths (e.g. `/islands/0/radius`).
- [ ] D4.3 Display server-computed floor prices per commodity in real-time.
- [ ] D4.4 Commit: `feat(client): live config validation and floor price preview`.

### D5. Config Import/Export & CLI Launch Helper
- [ ] D5.1 Add "Export JSON" button downloading valid `session.json`.
- [ ] D5.2 Add "Import JSON" file upload loading external configurations.
- [ ] D5.3 Add "Copy Server Launch Command" helper button (`.\dev.ps1 run -config session.json`).
- [ ] D5.4 Commit: `feat(client): config export, import and CLI launch helper`.

---

## Phase E — M0 Verification & Exit Gate

- [ ] E1. Connect client to running Go server: verify `/api/health` response and live config validation.
- [ ] E2. Run full Vitest suite (`npm test`) — 100% pass.
- [ ] E3. Run `npm run check` (`svelte-check`) — 0 errors, 0 warnings.
- [ ] E4. Document client dev workflow in `README.md`.
- [ ] E5. Tag: `client-m0`. Commit: `chore(client): complete Milestone 0`.
