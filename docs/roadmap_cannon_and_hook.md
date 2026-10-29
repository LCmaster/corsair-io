# Corsair.io — Detailed Cannon & Salvage Hook Implementation Roadmap

> **Specification Reference:** Aligned with `docs/game_mechanics.md` §3 and user grill interview.
> **Scope:** Tandem Server & Client implementation of 360° omnidirectional cannons (10 base damage, 2.0s cooldown, Wind Waker stylized cannonballs) and salvage grappling hook (unified single-action left-click, mobile toggle, 3-pronged grapnel, instant snag line, 0.3s rapid reel).

---

## Architecture & System Overview

```mermaid
flowchart TD
    subgraph Client["Client Viewport & UI"]
        HUD["HUD Action Toggle Pill<br/>[1] Cannon | [2] Salvage Hook"]
        Input["Unified Left-Click / Tap"]
        Aim["Dynamic Reticle System<br/>(360° Ballistic Arc vs 70m Crate Snap)"]
        FX["3D Visuals & FX<br/>(Wind Waker Cannonball, Plunge Puff, 3-Prong Grapnel, Rope)"]
    end

    subgraph Protocol["Binary WebSocket Protocol"]
        InputMsg["MsgPlayerInput (Fire / ThrowHook / AimYaw / PitchDist)"]
        SnapMsg["MsgWorldSnapshot (Projectiles, Ships, Crates, Events)"]
    end

    subgraph Server["Authoritative 20 Hz Go Engine"]
        CannonSim["Cannon Ballistics & Cooldown<br/>(2.0s Cooldown, 10 Base Damage)"]
        HookSim["Salvage Hook Reel<br/>(70m Range, 0.3s Reel, Gold Award)"]
        HitReg["Ship Hit Detection & Sinking<br/>(10 Hits to Sink Sloop, Loot Crate Spawn)"]
    end

    HUD --> Input
    Input --> Aim --> InputMsg
    InputMsg --> CannonSim
    InputMsg --> HookSim
    CannonSim --> HitReg --> SnapMsg
    HookSim --> SnapMsg
    SnapMsg --> FX
```

---

## Phase 1: Server Simulation & Combat Engine (Tandem Track S) — Completed

### S1.1: Cannon Cooldown & Base Damage Calibration
- [x] Update `CannonReloadCooldownSec` in `server/internal/sim/cannon.go` from `3.0` to `2.0` seconds.
- [x] Define `CannonBaseDamage uint16 = 10` in `server/internal/sim/cannon.go`.
- [x] Update `HookCooldownDurationSec` in `server/internal/sim/hook.go` to `2.0` seconds and `HookReelDurationSec` to `0.3` seconds.
- [x] Update `HookMaxRange` to `70.0` meters (doubled from 35m).
- **Verification:** Unit tests in `cannon_test.go` and `hook_test.go` assert 2.0s cooldown, 70m range, and 0.3s reel duration.

### S1.2: Server-Side Projectile Collision & Ship Hit Registration
- [x] Implement projectile-to-ship sphere/capsule intersection in `server/internal/sim/cannon.go` (`StepProjectiles`):
  - For each active projectile, check distance against all enemy ships (`id != proj.OwnerID()`).
  - Ship hit cylinder radius: $R_{\text{hit}} = 12.0\,\text{m}$ (matching standard Sloop hull bounds).
  - On intersection:
    - Deduct `CannonBaseDamage` ($10\,\text{HP}$) from target ship.
    - Emit `protocol.CombatEventCannonHit` at target coordinates with target ship ID.
    - Immediately remove projectile entity from world.
- [x] Ship Decommission & Loot Crate on 0 HP:
  - If target ship HP $\le 0$:
    - Trigger `CombatEventShipSunk`.
    - Spawn floating `CrateEntity` at sinking ship coordinates containing gold bounty.
    - Mark ship as sunk / remove from active simulation.
- **Verification:** Headless Go integration tests `TestCannon_HitDetectionAndDamage` and `TestCannon_TenHitsSinkShipAndSpawnCrate` in `cannon_test.go`.

### S1.3: Salvage Hook Miss Handling & Cooldown Safety
- [x] In `server/internal/sim/hook.go` and `server/internal/wsapi/manager.go`:
  - When hook is triggered without a valid crate ID or if target crate is out of range ($> 70\,\text{m}$), transition ship to `HookStateCooldown` for $2.0\,\text{s}$ (fire-and-miss).
  - Ensure reel completion cleanly awards crate gold and removes crate from spatial grid.
- **Verification:** Tested in `hook_test.go` and integration testkit.

---

## Phase 2: Client Controls, HUD Mode Toggle & Reticles (Tandem Track C) — Completed

### C2.1: Unified Primary Action & Mode Switch HUD
- [x] Add active tool state in `client/src/routes/play/+page.svelte`:
  - `activeTool: 'cannon' | 'hook'` (default `'cannon'`).
  - Keybinds: `[1]` activates Cannon mode, `[2]` activates Hook mode, `[Q]` / `[Tab]` toggles.
- [x] Upgraded `Cooldowns.svelte` with interactive mode selection tabs:
  - Displays active mode (`💣 Cannons [1]` vs `🪝 Salvage Hook [2]`).
  - Shows cooldown progress ring overlay when reloading / reeling.
  - Tappable/clickable on mobile and desktop.
- [x] Calibrated reload timers to 2.0s base (matching server `CannonReloadCooldownSec`).
- **Verification:** Tested component rendering, tool switching, and cooldown bar percentages.

### C2.2: Dynamic Dual-Mode Reticle (360° Cannon Arc vs 70m Crate Snap)
- [x] Upgraded `AimReticle.ts`:
  - In `cannon` mode: Render the 360° omnidirectional aim reticle with valid arc coloring.
  - In `hook` mode:
    - Render a $70\,\text{m}$ circular range ring on the water around the ship.
    - Perform proximity test against nearby crates. If cursor hovers within $8\,\text{m}$ of a crate inside the $70\,\text{m}$ range, snap a bright golden lock-on target ring over that crate.
- **Verification:** Unit tests in `aim_reticle.test.ts` verifying reticle state transitions between Cannon and Hook modes with 70m range.

---

## Phase 3: 3D Visual Assets & Effects (Wind Waker Cannonball & 3-Prong Grapnel) — Completed

### C3.1: Stylized Wind Waker Cannonball & Trajectory
- [x] Created `client/src/lib/game/scene/CannonballView.ts`:
  - Cannonball geometry: Low-poly sphere (radius $0.5\,\text{m}$, matte charcoal-black `#181818` finish).
  - Stylized white specular dot: Upper-left graphic highlight facing the camera.
  - White air-streak tracer line: Dynamic line tail trailing behind the ball.
  - Distance-scaled parabolic elevation:
    $$y(t) = y_{\text{water}} + 4.0 \cdot h_{\text{peak}} \cdot s \cdot (1.0 - s)$$
    where $h_{\text{peak}} = \text{clamp}(\text{distance} \times 0.15, 4.0, 20.0)$.
- **Verification:** Unit test asserting projectile creation, parabolic elevation calculation, and clean disposal.

### C3.2: Plunge Puff Visual Juice
- [x] Created `client/src/lib/game/scene/WaterPlungePuff.ts`:
  - Lightweight pooling system for subtle water plunge rings.
  - Expanding flat white foam ring ($r = 0.6\,\text{m} \rightarrow 2.8\,\text{m}$) fading out over $0.45\,\text{s}$.
  - Zero heavy particle emitters to maintain locked 60+ FPS performance.
- **Verification:** Unit test in `combat_fx.test.ts` verifying mesh recycling and zero memory leaks.

### C3.3: Giant Single Forged Iron Fishing Hook & Hawser Reel
- [x] Created `client/src/lib/game/scene/SalvageHookMesh.ts`:
  - Procedural giant single sea fishing hook:
    - Top burnished brass eyelet ring (`#e5aa38`) tied to hemp rope.
    - Heavy vertical iron shank ($2.2\,\text{m}$ length, tempered gunmetal iron `#34373d`).
    - Sweeping $180^\circ$ curved U-bend/throat ($r = 0.9\,\text{m}$, tube $0.20\,\text{m}$) dropping down and curving up.
    - Rising point arm capped by needle-sharp polished chrome-steel tip (`#e2e6ec`).
    - Inward-facing triangular barb pointing into throat.
    - Solid 3D braided golden hemp hawser cylinder ($0.44\,\text{m}$ diameter) connecting ship deck to hook.
- [x] Reel & Zip-Back Animation:
  - Snag Hawser: 3D solid hemp cylinder connecting ship midships to eyelet ring.
  - On Crate Hit: Crate rapidly slides into ship hull over $0.3\,\text{s}$.
  - On Miss: Hook flies with high $+4.5\,\text{m}$ loft arc to target (max 70m), spawns plunge puff, and zips back to ship over $0.65\,\text{s}$.
- **Verification:** Unit test in `combat_fx.test.ts` verifying fishing hook geometry construction, hawser interpolation, and disposal.

---

## Phase 4: Integration, Playtest & Documentation — Completed

### T4.1: End-to-End Simulation & Network Verification
- [x] Run full Go testkit autonomous bot combat scenario (`go test ./...`) — All suites passed.
- [x] Run client test suite (`npm --prefix client test`) — 33 test suites (116 tests) passed.
- [x] Typecheck (`npm --prefix client run check`) — 0 errors, 0 warnings.

### T4.2: Documentation & Roadmap Signoff
- [x] Updated `docs/game_mechanics.md`, `docs/roadmap_client.md`, and `docs/roadmap_server.md`.
- [x] All commits signed off via Conventional Commits.
