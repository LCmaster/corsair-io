# Milestone 2: Naval Combat & Warfare Systems — Master Roadmap

> **Target Milestone:** M2 (Naval Combat & Warfare Systems)  
> **Scope:** Full-stack authoritative combat simulation (Go Server) and stylized audiovisual combat experience (Three.js / Svelte Client).  
> **Status:** Planning & Ready for Execution  

---

## 1. Executive Summary & Vision

Milestone 1 established the nautical foundation: authentic ship kinematics, stepped sail notches, responsive rudder control, Gerstner ocean waves, island collision physics, atmospheric horizon culling, and safe harbor ports.

**Milestone 2 (M2)** transforms the archipelago into a high-stakes naval warzone. M2 introduces:
- **Authoritative Ballistics & Multi-Gun Broadsides:** Multi-cannon configurations, staggered salvos, angle-of-incidence hit registration, and physical ramming mechanics.
- **Physical Damage Model & Sinking Drama:** Visual hull damage states (splinters, smoke, fire), progressive flooding, and dramatic 5-second capsizing animations upon reaching 0 HP.
- **Combat Juice, VFX & WebAudio:** Muzzle fire starbursts, rolling gunpowder smoke clouds, water geysers, screen shake with distance falloff, and thunderous naval audio.
- **Combat HUD & Tactical Feedback:** Dynamic hit markers, floating damage indicators, reload progress dials, and a real-time kill feed.

```mermaid
flowchart TD
    M1["Milestone 1: Seamanship & World<br/>(Sailing, Ocean, Islands, Docking)"] --> M2["Milestone 2: Naval Combat & Warfare<br/>(Broadsides, Damage, Sinking, VFX/Audio)"]
    M2 --> M3["Milestone 3: Economy & Progression<br/>(Trading, Banking, Vessel Tiers)"]
```

---

## 2. System Architecture & Technical Specifications

```mermaid
sequenceDiagram
    autonumber
    participant C1 as Attacking Client
    participant S as Authoritative Go Server (20 Hz)
    participant C2 as Target Client
    
    C1->>S: CmdInput (Aim Vector, Fire Broadside Request)
    S->>S: Validate Cooldown, Ammo & Not Moored
    S->>S: Spawn Projectiles with Parabolic Trajectory
    S-->>C1: Immediate Visual Echo (Muzzle Flash, Smoke, Screen Shake)
    S-->>C2: Incoming Cannonballs in World Snapshot
    
    loop Every Tick (50ms)
        S->>S: Integrate Ballistics & Hull Collision Raycasts
    end
    
    S->>S: Hit Confirmed (Calculate Angle of Incidence & Damage)
    S->>S: Deduct Target HP (Update Damage State or Trigger Sinking)
    S-->>C1: MsgCombatEvent (Hit Marker, Damage Dealt, Audio Ping)
    S-->>C2: MsgCombatEvent (Damage Taken, Hull Splinters, Screen Shake)
    
    opt Target HP Reaches 0
        S->>S: Transition Target to EntityStateSinking (5s)
        S-->>C1: Kill Feed Announcement & Bounty Notification
        S-->>C2: Sinking Camera Transition
        Note over S: After 5s: Spawn Floating Plunder Crate (80% Cargo)
    end
```

### 2.1 Authoritative Ballistics & Gunnery Formulas
1. **Cannonball Trajectory:**
   $$\mathbf{x}(t) = \mathbf{x}_0 + \mathbf{v}_{\text{horiz}} \cdot t$$
   $$y(t) = y_0 + v_{y0} \cdot t - \frac{1}{2} g t^2$$
   - Muzzle velocity: $v_{\text{horiz}} = 45.0\,\text{m/s}$
   - Max range: $75.0\,\text{m}$ (Time-of-flight $\approx 1.66\,\text{s}$)
   - Gravity: $g = 9.8\,\text{m/s}^2$

2. **Angle of Incidence & Armor Pen:**
   Let $\hat{\mathbf{v}}$ be the projectile velocity vector and $\hat{\mathbf{n}}$ be the target hull surface normal at impact.
   $$\cos(\theta) = |\hat{\mathbf{v}} \cdot \hat{\mathbf{n}}|$$
   - **Glancing Blow ($\theta > 65^\circ$):** $50\%$ damage ($5\,\text{HP}$), ricochet spark visual, no hull breach.
   - **Direct Penetration ($\theta \le 65^\circ$):** $100\%$ damage ($10\,\text{HP}$), wood splinter explosion, combat event recorded.

3. **Ramming Damage Formulation:**
   Relative velocity along collision normal $\mathbf{v}_{\text{rel}} = (\mathbf{v}_A - \mathbf{v}_B) \cdot \hat{\mathbf{n}}$.
   $$\text{Damage}_{\text{target}} = \min(40.0, \; \max(0.0, \; (\mathbf{v}_{\text{rel}} - 5.0) \times 3.0))$$
   $$\text{Damage}_{\text{rammer}} = \text{Damage}_{\text{target}} \times 0.25$$

---

## 3. Detailed Work Breakdown: Tracks & Phases

### Phase 1: Authoritative Combat Simulation (Server Track S)

#### S1.1: Multi-Cannon Salvos & Broadsides
- [ ] Refactor `cannon.go` to support multi-barrel salvos per ship entity:
  - Sloop: 2 cannons (staggered twin salvo with 0.15s inter-shot delay).
  - Brigantine: 4 cannons (2 port, 2 starboard).
  - Galleon: 8 cannons (4 port, 4 starboard).
- [ ] Add salvo spread cone ($\pm 2.5^\circ$) to simulate authentic smoothbore cannon inaccuracy at range.
- [ ] Enforce weapons lockout when safe harbor protected (`isDocked == true`).

#### S1.2: Hit Registration & Angle of Incidence
- [ ] Upgrade circular hull detection to oriented bounding box (OBB) or dual-circle capsule matching the ship's 12m hull length.
- [ ] Implement angle-of-incidence damage attenuation (glancing ricochets vs direct penetrations).
- [ ] Add ramming collision damage calculation in `ResolveShipCollisions` based on relative bow impact velocity.

#### S1.3: Progressive Damage & Sinking State Machine
- [ ] Add `DamageState` enum to `ShipEntity`:
  - `DamageStatePristine` ($100\%\text{--}75\%$)
  - `DamageStateDamaged` ($74\%\text{--}40\%$)
  - `DamageStateCritical` ($39\%\text{--}1\%$, applies $15\%$ max speed penalty)
  - `DamageStateSinking` ($0\%$, 5.0-second non-interactive capsizing timer)
- [ ] When `DamageStateSinking` completes:
  - Spawn floating loot crate containing $80\%$ of held gold and commodities.
  - Broadcast `MsgCombatEvent(EventShipSunk, KillerID, VictimID)`.
  - Deregister sunken ship from active simulation.

---

### Phase 2: Visuals, VFX & Environmental Juice (Client Track V)

#### V2.1: Stylized Gunpowder Smoke & Muzzle Fire
- [ ] Create `MuzzleFlash.ts`:
  - 3D stylized low-poly starburst mesh or billboard flare appearing at cannon muzzle locators for $0.08\,\text{s}$.
  - Dynamic point light pulse illuminating ship deck and nearby ocean surface.
- [ ] Create `SmokePlume.ts`:
  - Instanced particle emitter creating billowing, volumetric gunpowder smoke clouds.
  - Smoke drifts with wind direction fan ($28^\circ\text{--}44^\circ$) and expands while fading over $1.5\,\text{s}$.

#### V2.2: Impact VFX (Plumes, Geysers & Splinters)
- [ ] Create `CombatImpacts.ts`:
  - **Hull Impact:** Explosive shower of 12–18 low-poly wood splinter debris particles with physics bounce on water surface.
  - **Ocean Near-Miss:** Vertical water geyser column ($4\text{--}6\,\text{m}$ tall) with concentric expanding foam ring ripples.
  - **Glancing Ricochet:** Golden spark burst and projectile deflection path.

#### V2.3: Ship Damage States & Sinking Animation
- [ ] Update `SloopMesh.ts`:
  - Attach smoke/fire particle locators at midships and stern activated when $\text{HP} \le 39\%$.
  - Implement 5.0-second procedural sinking death sequence:
    - Yaw stalls, vessel lists $25^\circ$ port or starboard.
    - Bow pitches down $-35^\circ$ as hull takes on water.
    - Hull sinks $-6.0\,\text{m}$ below sea level with churning surface foam bubbles.
    - Sloop mesh scales to zero as floating loot crate pops up.

#### V2.4: Tactile Screen Shake & Recoil
- [ ] Create `ScreenShake.ts` in `CameraController`:
  - Rotational and translational camera jitter based on trauma metric ($T^2$).
  - Full recoil shake when firing own broadsides.
  - Heavy shockwave shake when taking direct hull hits.
  - Ambient rumble when enemy cannonballs land within $30\,\text{m}$.

---

### Phase 3: Tactical Combat Audio Pipeline (Client Track A)

#### A3.1: WebAudio Sound Engine
- [ ] Create `SoundManager.ts`:
  - WebAudio context with audio asset preloading, pooling, and spatial 3D panning.
  - Volume bus channels: Master, SFX, Ambient, UI.

#### A3.2: Naval Combat Sound Palette
- [ ] Synthesize or integrate curated stylized Caribbean audio assets:
  - `cannon_fire.mp3`: Heavy gunpowder boom with low-frequency sub-bass punch.
  - `cannon_whistle.mp3`: Doppler-shifted whistle for incoming cannonballs.
  - `wood_impact.mp3`: Resonant timber cracking and splinter crunch.
  - `water_splash.mp3`: Heavy ocean plunge and foam geyser.
  - `ricochet.mp3`: Metallic/stone ping for glancing armor strikes.
  - `ship_creak.mp3`: Strained wooden hull creaking under heavy turns.
  - `bell_toll.mp3`: Eerie nautical ship bell ringing on enemy vessel sunk.

---

### Phase 4: Diegetic Combat HUD & Tactical UI (Client Track U)

#### U4.1: Hit Markers & Floating Combat Feedback
- [ ] Create `HitMarker.svelte`:
  - High-contrast animated red/white crosshair pip confirming server-verified hits.
  - Critical hit gold marker with audio chime.
  - Floating damage text (`-10 HP`) rising and fading above target hull.

#### U4.2: Reload Dials & Gunnery State
- [ ] Update `Cooldowns.svelte`:
  - Animated circular brass reload dial showing the 2.0s cannon recharge cycle.
  - Visual ready chime and golden glow when cannons are primed to fire.

#### U4.3: Real-Time Kill Feed & Combat Log
- [ ] Create `KillFeed.svelte`:
  - Top-right HUD feed displaying combat events:
    - `🏴‍☠️ [Captain Blackbeard] sank [HMS Victory]`
    - `⚓ [Player] dropped anchor at [Port Royal]`
  - Auto-dismissing cards after 5 seconds with slide-out animation.

#### U4.4: Sunk / Respawn Modal
- [ ] Create `DeathScreen.svelte`:
  - Nautical parchment death card displayed when player vessel is sunk:
    - Sunk by: `Captain Name`.
    - Voyage statistics: Gold plundered, time survived, cannonballs fired.
    - "Cast Away" respawn button spawning player at a random friendly coastal port with fresh sloop and 5s spawn immunity.

---

## 4. Milestone 2 Implementation Schedule & Deliverables

| Track | Component | Primary Files | Target Deliverable |
| :--- | :--- | :--- | :--- |
| **Track S** | Server Gunnery & Damage | `sim/cannon.go`, `sim/collision.go`, `sim/world.go` | Salvo mechanics, OBB hit registration, ramming, sinking state machine. |
| **Track V** | Visual VFX & Sinking | `scene/MuzzleFlash.ts`, `scene/SmokePlume.ts`, `scene/SloopMesh.ts` | Gunpowder smoke, water geysers, 5s sinking animation, splinters. |
| **Track A** | Combat WebAudio | `audio/SoundManager.ts`, assets | Cannon fire, impacts, whistling shells, hit feedback pings. |
| **Track U** | Tactical Combat HUD | `components/game/HitMarker.svelte`, `KillFeed.svelte`, `DeathScreen.svelte` | Hit markers, reload timers, kill feed, voyage death screen. |

---

## 5. Automated Testing & Verification Plan

1. **Server Unit & Determinism Tests (`server/internal/sim/`):**
   - `TestCannon_SalvoTimingAndSpread`: validates staggered multi-shot timing.
   - `TestCollision_AngleOfIncidence_GlancingVsDirect`: tests damage reduction on shallow hits.
   - `TestCollision_RammingDamage_VelocityScaling`: asserts ramming damage scales with impact speed.
   - `TestShip_SinkingStateMachine_CrateDrop`: verifies 5.0s sinking countdown and cargo crate spawn.
2. **Client Vitest & Smoke Tests (`client/`):**
   - Unit tests for `HitMarker`, `KillFeed`, `ScreenShake`, and `SoundManager`.
   - Visual inspection of muzzle smoke, water splashes, and sinking capsizing sequence.
3. **Multi-Client Soak Test:**
   - 4-bot automated battle in `server/internal/testkit` exchanging broadsides until sinking, asserting zero desync or nil-pointer panics.

