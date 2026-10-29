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
        Aim["Dynamic Reticle System<br/>(360° Ballistic Arc vs 35m Crate Snap)"]
        FX["3D Visuals & FX<br/>(Wind Waker Cannonball, Plunge Puff, 3-Prong Grapnel, Rope)"]
    end

    subgraph Protocol["Binary WebSocket Protocol"]
        InputMsg["MsgPlayerInput (Fire / ThrowHook / AimYaw / PitchDist)"]
        SnapMsg["MsgWorldSnapshot (Projectiles, Ships, Crates, Events)"]
    end

    subgraph Server["Authoritative 20 Hz Go Engine"]
        CannonSim["Cannon Ballistics & Cooldown<br/>(2.0s Cooldown, 10 Base Damage)"]
        HookSim["Salvage Hook Reel<br/>(35m Range, 0.3s Reel, Gold Award)"]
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

## Phase 1: Server Simulation & Combat Engine (Tandem Track S)

### S1.1: Cannon Cooldown & Base Damage Calibration
- [ ] Update `CannonReloadCooldownSec` in `server/internal/sim/cannon.go` from `3.0` to `2.0` seconds.
- [ ] Define `CannonBaseDamage float32 = 10.0` in `server/internal/sim/cannon.go`.
- [ ] Update `HookCooldownDurationSec` in `server/internal/sim/hook.go` to `2.0` seconds and `HookReelDurationSec` to `0.3` seconds.
- [ ] Update `HookMaxRange` to `35.0` meters.
- **Verification:** Unit tests in `cannon_test.go` and `hook_test.go` assert 2.0s cooldown and 0.3s reel duration.

### S1.2: Server-Side Projectile Collision & Ship Hit Registration
- [ ] Implement projectile-to-ship sphere/capsule intersection in `server/internal/sim/cannon.go` (`StepProjectiles`):
  - For each active projectile, check distance against all enemy ships (`id != proj.OwnerID()`).
  - Ship hit cylinder radius: $R_{\text{hit}} = 4.2\,\text{m}$ (matching Sloop hull bounds).
  - On intersection:
    - Deduct `CannonBaseDamage` ($10\,\text{HP}$) from target ship.
    - Emit `protocol.CombatEventCannonHit` at target coordinates with target ship ID.
    - Immediately remove projectile entity from world.
- [ ] Ship Decommission & Loot Crate on 0 HP:
  - If target ship HP $\le 0$:
    - Trigger `CombatEventShipSunk`.
    - Spawn floating `CrateEntity` at sinking ship coordinates containing gold bounty.
    - Mark ship as sunk / remove from active simulation.
- **Verification:** Headless Go integration test in `cannon_test.go` spawning two ships, firing cannon, and verifying HP drops from 100 to 90 with `CombatEventCannonHit`.

### S1.3: Salvage Hook Miss Handling & Cooldown Safety
- [ ] In `server/internal/sim/hook.go`:
  - When `LaunchHook` is triggered without a valid crate ID or if target crate is out of range ($> 35\,\text{m}$), transition ship to `HookStateCooldown` for $2.0\,\text{s}$ (fire-and-miss).
  - Ensure reel completion cleanly awards crate gold and removes crate from spatial grid.
- **Verification:** Test `TestHook_MissTriggersCooldown` in `hook_test.go`.

---

## Phase 2: Client Controls, HUD Mode Toggle & Reticles (Tandem Track C)

### C2.1: Unified Primary Action & Mode Switch HUD
- [ ] Add active tool state in `client/src/routes/play/+page.svelte`:
  - `activeTool: 'cannon' | 'hook'` (default `'cannon'`).
  - Keybinds: `[1]` activates Cannon mode, `[2]` activates Hook mode.
- [ ] Build touch-friendly on-screen tool toggle button (`client/src/lib/components/game/ToolToggle.svelte`):
  - Displays current mode (`💣 CANNONS [1]` vs `🪝 HOOK [2]`).
  - Shows cooldown progress ring overlay when reloading / reeling.
  - Tappable/clickable on mobile and desktop.
- [ ] Update `Cooldowns.svelte`:
  - Calibrate reload timers to 2.0s base (matching server `CannonReloadCooldownSec`).
- **Verification:** Vitest component tests verifying mode switching, keydown handlers, and cooldown bar percentages.

### C2.2: Dynamic Dual-Mode Reticle (360° Cannon Arc vs 35m Crate Snap)
- [ ] Update `AimReticle.ts` & `aim_arc.ts`:
  - In `cannon` mode: Render the 360° parabolic trajectory ribbon with distance-scaled height terminating in the tactical reticle.
  - In `hook` mode:
    - Render a $35\,\text{m}$ circular range ring on the water around the ship.
    - Perform raycast / proximity test against nearby crates. If cursor hovers within $8\,\text{m}$ of a crate inside the $35\,\text{m}$ range, snap a bright turquoise/gold lock-on target ring over that crate.
- **Verification:** Unit tests in `aim_reticle.test.ts` verifying reticle state transitions between Cannon and Hook modes.

---

## Phase 3: 3D Visual Assets & Effects (Wind Waker Cannonball & 3-Prong Grapnel)

### C3.1: Stylized Wind Waker Cannonball & Trajectory
- [ ] Overhaul `client/src/lib/game/scene/Projectiles.ts`:
  - Cannonball geometry: Low-poly sphere (radius $0.35\,\text{m}$, charcoal-black `#1c1c1c` finish).
  - Stylized white specular dot: Billboard or decal facet providing a crisp, graphic highlight that remains readable against dark water.
  - White air-streak tracer line: Dynamic 2-segment motion blur tail trailing behind the ball.
  - Vertical parabolic height calculation:
    $$y(t) = y_{\text{water}} + 4.0 \cdot h_{\text{peak}} \cdot \left(\frac{t}{T}\right) \cdot \left(1.0 - \frac{t}{T}\right)$$
    where $h_{\text{peak}} = \text{clamp}(\text{distance} \times 0.15, 3.5, 20.0)$.
- **Verification:** Unit test asserting projectile creation, parabolic elevation calculation, and clean disposal.

### C3.2: Plunge Puff & Ship Hit Visual Juice
- [ ] Create `WaterPlungePuff.ts`:
  - Lightweight pooling system for subtle water plunge rings.
  - Expanding flat white foam ring ($r = 0.4\,\text{m} \rightarrow 3.2\,\text{m}$) fading out over $0.45\,\text{s}$.
  - Zero heavy particle emitters to maintain locked 60+ FPS performance.
- [ ] Ship Hit Flash & Muzzle Flash:
  - On firing: Nearest cannon on ship triggers a micro orange/white muzzle flash billboard sprite ($0.1\,\text{s}$ duration).
  - On ship hit: Target ship hull flashes white/orange for $0.15\,\text{s}$ with floating damage indicator.
- **Verification:** Visual test verifying mesh recycling and zero memory leaks.

### C3.3: 3-Pronged Forged Iron Grapnel & Rapid Reel
- [ ] Create `SalvageHookMesh.ts`:
  - Procedural 3-pronged iron grapnel:
    - Central shank cylinder ($0.8\,\text{m}$ length, dark wrought iron).
    - 3 curved barbed flukes radiating at $120^\circ$ angles.
    - Top eyelet ring attached to braided hemp rope line.
- [ ] Reel & Zip-Back Animation:
  - Snag Line: 3D line geometry from ship midships $(0, 2, 0)$ to grapnel.
  - On Crate Hit: Crate rapidly slides into ship hull over $0.3\,\text{s}$, pops with gold sparkle, and displays `+X Gold` popup.
  - On Miss: Grapnel reaches target distance (max 35m), spawns plunge puff, and zips back to ship over $0.2\,\text{s}$.
- **Verification:** Unit test verifying grapnel geometry construction, rope interpolation, and disposal.

---

## Phase 4: Integration, Playtest & Documentation

### T4.1: End-to-End Simulation & Network Verification
- [ ] Run full Go testkit autonomous bot combat scenario (`go test ./...`).
- [ ] Run client test suite (`npm --prefix client test`) and typecheck (`npm --prefix client run check`).
- [ ] Verify zero regressions, zero TypeScript errors, and byte-exact protocol alignment.

### T4.2: Documentation & Roadmap Signoff
- [ ] Update `docs/roadmap_client.md` and `docs/roadmap_server.md` with completed milestone status.
- [ ] Commit all changes following Conventional Commits (`feat(combat): ...`, `feat(salvage): ...`).
