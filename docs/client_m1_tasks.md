# Client Milestone 1 — Sailing, Cannon & Hook Task List

> **Master Plan:** [docs/m1_tasks.md](m1_tasks.md) (Tandem Server & Client Execution)  
> **Roadmap Reference:** [roadmap_client_v1.md](../roadmap_client_v1.md) §M1  
> **Author / Alias:** `LCmaster`

---

## Phase C1.1: Snapshot Interpolation Engine & Entity Store (TDD)
- [x] C1.1.1 (Red): Angle wrap shortest-arc interpolation tests across $[-\pi, \pi]$ (`client/src/lib/game/interpolation.test.ts`)
- [x] C1.1.2 (Green): Implement `interpolateAngle(a, b, t)` (`client/src/lib/game/math.ts`)
- [x] C1.1.3 (Red): `SnapshotBuffer` ring buffer tests (render delay ~100ms, packet jitter, teleport snap) (`client/src/lib/game/snapshot_buffer.test.ts`)
- [x] C1.1.4 (Green): Implement `SnapshotBuffer` (`client/src/lib/game/snapshot_buffer.ts`)
- [x] C1.1.5 (Red): `EntityStore` tests (upsert ships, projectiles, crates from snapshots) (`client/src/lib/game/entity_store.test.ts`)
- [x] C1.1.6 (Green): Implement `EntityStore` (`client/src/lib/game/entity_store.ts`)
- [x] **Commit C1.1:** `feat(client): snapshot ring buffer, angle wrap interpolation and entity store`

## Phase C1.2: Client Input Sampler & Aim Raycaster (TDD)
- [x] C1.2.1 (Red): Input mapping tests (W/S throttle, A/D rudder, sequence numbers, focus loss reset) (`client/src/lib/game/input.test.ts`)
- [x] C1.2.2 (Green): Implement `InputController` (`client/src/lib/game/input.ts`)
- [x] C1.2.3 (Red): Camera ray to water-plane ($Y=0$) intersection tests (`aimYaw`, clamped `aimPitchDist`) (`client/src/lib/game/aim.test.ts`)
- [x] C1.2.4 (Green): Implement water plane aim calculation (`client/src/lib/game/aim.ts`)
- [x] **Commit C1.2:** `feat(client): input sampler, sequence numbering and water plane aim raycasting`

## Phase C1.3: Weapons Visuals & Reticle (TDD)
- [x] C1.3.1 (Red): Broadside cone tests ($\pm 50^\circ$ port/stbd arcs) (`client/src/lib/game/aim_arc.test.ts`)
- [x] C1.3.2 (Green): Implement broadside cone geometry and water landing reticle (`client/src/lib/game/aim_arc.ts`)
- [x] C1.3.3: Implement cannonball projectile object pooling, muzzle flash/smoke, and water splash VFX (`client/src/lib/game/projectiles.ts`)
- [x] **Commit C1.3:** `feat(client): broadside cone overlays, landing reticle, cannonball pooling and splash VFX`

## Phase C1.4: Grappling Hook Presentation & Rope Geometry (TDD)
- [x] C1.4.1 (Red): Dynamic rope vertex generation tests (`client/src/lib/game/rope.test.ts`)
- [x] C1.4.2 (Green): Implement dynamic Three.js rope renderer (`client/src/lib/game/rope.ts`)
- [x] C1.4.3: Implement hook range circle indicator and crate latch visual feedback
- [x] **Commit C1.4:** `feat(client): grappling hook range indicator, dynamic rope renderer and crate latch VFX`

## Phase C1.5: Three.js Viewport, Ocean & Sloop Rendering
- [x] C1.5.1: Implement `SceneManager` (`client/src/lib/game/scene/SceneManager.ts`) with requestAnimationFrame decoupled loop
- [x] C1.5.2: Implement Gerstner ocean vertex shader (`client/src/lib/game/scene/Ocean.ts`) with foam, fog, and shallow turquoise water
- [x] C1.5.3: Implement procedural low-poly Sloop mesh (`client/src/lib/game/scene/SloopMesh.ts`) sampling visual wave height for pitch/roll/bobbing
- [x] C1.5.4: Implement smooth orbit/follow camera
- [x] **Commit C1.5:** `feat(client): Three.js scene manager, Gerstner ocean shader, procedural Sloop mesh and camera`

## Phase C1.6: Captain Name Embark Screen, Ship HUD & /play Route
- [x] C1.6.1: Build Captain Name embark modal/screen: username input (3-16 chars), `localStorage` persistence, "Set Sail" button invoking `POST /api/auth/guest`
- [x] C1.6.2: Build HUD components: Speedometer, Compass Rose, Captain Name badge, Reload/Hook Cooldown bars, 2D Minimap radar
- [x] C1.6.3: Create `/play` route (`client/src/routes/play/+page.svelte`) orchestrating embark flow, WebSocket connection, Three.js canvas, and input controls
- [x] C1.6.4: Pirate adventure visual theme styling: dark mahogany wood planking, aged parchment sea charts & commission scroll, burnished nautical brass gimbal compass & rivets, gunpowder fuse battery indicators, and pirate typography (`Pirata One`, `Cinzel`, `IM Fell English`)
- [x] C1.6.5: North-up local radar with island/sandbar terrain rendering, authoritative server fog-of-war alignment, and `M` key toggleable semi-transparent full-world Carta Marina overlay (`WorldChart.svelte`)
- [x] **Commit C1.6:** `feat(client): captain name embark screen, ship HUD overlay and main /play game route`

## Phase C1.7: Playwright Smoke & Acceptance
- [x] C1.7.1: Playwright smoke test loading `/play`, joining world, verifying canvas rendering
- [x] C1.7.2: Playtest verification checklist in `docs/playtest.md`
- [x] **Commit C1.7:** `test(client): Playwright smoke test and playtest checklist`

