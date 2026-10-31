# Roadmap & Specification: Stylized Dual Ship Wake & Foam System

Based on the engineering specification in [`IMPROVEMENT_IDEAS.md`](file:///d:/Workspace/corsair-io/IMPROVEMENT_IDEAS.md) and the Corsair.io client architecture, this document outlines the complete architectural design, gap analysis, and implementation roadmap for the procedural dual ship wake system.

---

## 1. Executive Summary & Core Architectural Shift

### The Core Problem with the Previous Single Ribbon
The previous wake implementation in [`WakeRibbon.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/WakeRibbon.ts) generated a **single continuous geometric polygon strip** centered at the stern. This produced a solid, highway-like rectangular polygon trailing the vessel across the sea surface.

### The Target Visual Silhouette
As specified in [`IMPROVEMENT_IDEAS.md`](file:///d:/Workspace/corsair-io/IMPROVEMENT_IDEAS.md):
> **"The two-trail silhouette is the defining visual requirement."**
> Each sailing vessel must produce **two distinct, separated white foam trails** that:
> 1. Originate from the port and starboard stern quarters.
> 2. Maintain clear, open turquoise water between them.
> 3. Diverge progressively outward with distance and age.
> 4. Curve naturally according to historical vessel trajectory during rudder turns.
> 5. Dissolve organically with procedural cartoon breakup holes rather than a uniform linear fade.

```text
              SHIP [Sloop / Galleon]
             /                      \
      Port Stern              Starboard Stern
         /                              \
        /      [ OPEN OCEAN WATER ]      \
       /                                  \
      /                                    \
   LEFT FOAM TRAIL                   RIGHT FOAM TRAIL
   (Organic Cartoon Ribbon)          (Organic Cartoon Ribbon)
```

---

## 2. Gap Analysis: Previous Codebase vs. Specification

| Area | Previous Codebase | Specification Requirement | Implemented Solution |
|---|---|---|---|
| **Geometry Topography** | Single quad strip spanning both sides | Two independent triangle strips (`leftTrail`, `rightTrail`) | Dual independent vertex buffers separated by open sea |
| **Separation & Center** | Filled in with mesh geometry | Clear, visible ocean water between trails | Dual ribbons with outward divergence offset leaving open sea between trails |
| **Trajectory Memory** | Stern position offset based only on current yaw | World-space historical sample points with curve tangents | Full `WakeHistory` ring buffer evaluating tangents from $(p_{i+1} - p_{i-1})$ |
| **Foam Dissolution** | Basic linear/quadratic alpha fade | Organic procedural noise dissolution (holes break apart before fading) | Multi-frequency procedural noise discard in fragment shader |
| **Configuration** | Scattered hardcoded magic constants | Centralized `WakeConfig` interface with quality levels | Dedicated configuration object [`wake_config.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/wake_config.ts) with tunable visual & performance knobs |
| **Edge Breakup** | Continuous straight edges with subtle sin noise | Stylized cartoon scallops and irregular bubbly borders | Shader-driven cellular scalloping and UV distortion |
| **Teleport / Respawn** | Connected last point to new point across the map | Detects distance jumps $> 25\text{m}$ and resets history | Distance threshold validation in history sampling |

---

## 3. Detailed Component Architecture

```mermaid
classDiagram
    class WakeConfig {
        +boolean enabled
        +number lifetime
        +number sampleInterval
        +number sampleDistance
        +number minSpeed
        +number maxSpeed
        +number minWidth
        +number maxWidth
        +number sternSeparation
        +number maxDivergence
        +number foamOpacity
        +number noiseScale
        +number noiseSpeed
        +number dissolvePower
    }

    class WakeSample {
        +Vector3 position
        +Vector3 tangent
        +Vector3 normal
        +number speed
        +number timestamp
    }

    class WakeHistory {
        -WakeSample[] samples
        -number maxCapacity
        +addSample(pos, heading, speed, elapsed, config): boolean
        +prune(elapsed, lifetime): void
        +getSamples(): WakeSample[]
        +clear(): void
    }

    class WakeRibbon {
        +Group group
        +Group mesh
        +Mesh leftMesh
        +Mesh rightMesh
        +WakeConfig config
        -WakeHistory history
        -BufferGeometry leftGeometry
        -BufferGeometry rightGeometry
        +ShaderMaterial material
        +update(worldX, worldZ, heading, speed, elapsed): void
        +dispose(): void
    }

    WakeRibbon --> WakeConfig
    WakeRibbon --> WakeHistory
```

---

## 4. Fine-Grained Implementation Roadmap & Status

### Phase 1: Architecture & Trajectory History Buffer
- [x] **Task 1.1 — Centralized Configuration**:
  - Created [`client/src/lib/game/scene/wake_config.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/wake_config.ts) exporting `WakeConfig` and default presets (`DefaultWakeConfig`).
  - Key parameters:
    - `sternSeparation: 3.6m` (distance between left and right trail origins at the sloop stern)
    - `minWidth: 0.85m`, `maxWidth: 2.8m` (trail thickness scaling with vessel speed)
    - `maxDivergence: 4.2m` (outward V-expansion over lifetime)
    - `lifetime: 3.5s` (duration of wake persistence)
    - `sampleInterval: 0.04s` (25 Hz sampling rate)
    - `sampleDistance: 0.75m` (minimum distance between recorded samples)
- [x] **Task 1.2 — Trajectory History Buffer (`WakeHistory`)**:
  - Implemented [`client/src/lib/game/scene/WakeHistory.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/WakeHistory.ts) with fixed-capacity ring buffering (`MAX_SAMPLES = 75`), instantaneous movement tangents, horizontal perpendicular normals, and teleport distance jump detection ($> 25\text{m}$).
- [x] **Task 1.3 — Unit Testing**:
  - Created [`client/src/lib/game/scene/wake_history.test.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/wake_history.test.ts) verifying circular buffering, tangent computation, zero per-frame heap allocations, and teleport clearing (4/4 tests passing).

---

### Phase 2: Dual Independent Ribbon Geometry Generation
- [x] **Task 2.1 — Left & Right Trail Buffer Allocation**:
  - In [`WakeRibbon.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/WakeRibbon.ts), instantiated two independent `THREE.BufferGeometry` instances (`leftGeometry`, `rightGeometry`) using pre-allocated `Float32Array` attributes with `THREE.DynamicDrawUsage`.
- [x] **Task 2.2 — World-Space Divergence & Width Math**:
  - Implemented outward V-divergence ($D(t) = \text{sternSeparation} \cdot 0.5 + t^{0.85} \cdot \text{maxDivergence}$) and speed-based width scaling ($W(t) = \text{lerp}(W_{\min}, W_{\max}, \text{speedRatio}) \cdot (1 + 0.65t)$).
  - Maintained guaranteed open turquoise sea space between the dual ribbons ($> 1.8\text{m}$ at stern, expanding to $> 8.0\text{m}$ at trail end).
- [x] **Task 2.3 — Dynamic Wave Surface Conforming**:
  - Conformed all 4 ribbon vertices per step to the Gerstner wave spectrum via `sampleWaveHeight`, ensuring ribbons hug ocean waves with zero geometry clipping.

---

### Phase 3: Cartoon Foam Shader with Procedural Dissolution
- [x] **Task 3.1 — Shader Material Setup**:
  - Created custom `THREE.ShaderMaterial` with off-white base froth (`#f6fcff`), seafoam turquoise accent (`#cbf1f5`), `transparent: true`, `depthWrite: false`, and `renderOrder: 3`.
- [x] **Task 3.2 — Vertex Shader**:
  - Passed varying UVs ($U \in [0, 1]$ across width, $V \in [0, 1]$ along wake age) and world coordinates.
- [x] **Task 3.3 — Fragment Shader & Procedural Dissolution**:
  - Implemented fast procedural value noise and thresholded dissolution: older foam naturally breaks apart into irregular clusters before fading completely:
    $$\text{dissolveThreshold} = \text{pow}(V, 1.4) \cdot 0.92$$
  - Added rounded cartoon scallop edge breakup for organic borders instead of straight lines.

---

### Phase 4: Integration with Ships & Multiplayer Scene Manager
- [x] **Task 4.1 — `SloopMesh` Updates**:
  - Fully compatible with [`SloopMesh.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SloopMesh.ts).
- [x] **Task 4.2 — Remote & AI Ships (`SceneManager.ts`)**:
  - Group-based hierarchy ensures `SceneManager` automatically manages both trails on local, remote, and AI ships.

---

### Phase 5: Verification, Quality Tuning & Automated Tests
- [x] **Task 5.1 — Unit Tests**:
  - Updated [`client/src/lib/game/scene/wake_ribbon.test.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/wake_ribbon.test.ts) testing dual meshes, open-water lateral separation, speed scaling, and disposal.
  - All 144 client unit tests passing cleanly.
- [x] **Task 5.2 — Git Commit**:
  - Committed in `596da3f` on `main`.

---

## 5. Architectural Constraints & Guarantees

1. **Zero Server Overhead**: 100% client-side procedural simulation; zero network packets sent for wake.
2. **Zero Per-Frame Allocations**: Fixed ring buffers and pre-allocated `Float32Array` attributes using `DynamicDrawUsage`.
3. **No Fluid Sim**: Pure procedural trajectory math and WebGL shader noise.
4. **Backward Compatibility**: Fully compatible with existing Three.js scene hierarchy and `SceneManager` lifecycle methods (`wake.mesh` alias).

