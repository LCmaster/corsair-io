# Corsair.io — Stylized Ship Wake & Foam System
**Engineering Implementation Specification**

Version: 1.0  
Target: Three.js / WebGL  
Rendering style: Stylized cartoon  
Priority: Medium  
Scope: Client-side visual effects

---

## 1. Objective

Implement a performant, procedural ship wake system that generates two distinct white foam trails behind sailing ships.

The wake should:
- Follow the actual trajectory of the ship.
- Produce two independent, diverging foam trails.
- Curve naturally when the ship turns.
- Scale in width and intensity according to ship speed.
- Gradually dissolve and disappear.
- Maintain a stylized cartoon aesthetic.
- Work independently on every multiplayer client.

The implementation must not require fluid simulation or server-side wake replication.

## 2. Visual Design Requirements

### 2.1 Overall appearance

Each ship produces two distinct white foam trails.

The trails should:
- Originate near the rear sides of the ship.
- Gradually diverge outward.
- Maintain a visible separation.
- Have irregular, organic edges.
- Use soft, rounded foam shapes.
- Fade progressively with distance and age.

Avoid:
- A single large V-shaped foam surface.
- Perfectly straight geometric lines.
- Excessively realistic water simulation.
- Excessively noisy or fragmented foam.
- Large particle explosions.

### 2.2 Visual hierarchy

The main wake geometry is responsible for the recognizable trail silhouette.

The shader adds organic edge breakup and animation.

Optional foam particles provide additional detail without dominating the effect.

## 3. Technical Architecture

Suggested architecture:

```text
ShipWakeSystem
├── ShipWakeController
│   ├── WakeHistory
│   ├── WakeParameters
│   └── update()
│
├── WakeGeometryGenerator
│   ├── LeftWakeGeometry
│   ├── RightWakeGeometry
│   └── updateGeometry()
│
├── WakeMaterial
│   ├── VertexShader
│   └── FragmentShader
│
├── WakeParticleSystem (optional)
│   ├── FoamInstances
│   └── updateParticles()
│
└── WakeLODController
    └── updateVisibility()
```

The wake system must remain independent of the ship controller and physics implementation.

It should consume ship movement information through a clearly defined interface.

## 4. Wake History

Maintain a short history of ship movement.

Each history sample should contain:

```typescript
interface WakeSample {
    position: Vector3;
    heading: number;
    speed: number;
    timestamp: number;
}
```

Requirements:

- Store samples in a circular buffer.
- Sample based on movement distance and elapsed time.
- Avoid creating samples when the ship is stationary.
- Avoid redundant samples when movement is negligible.
- Retain enough history for the configured wake lifetime.
- Interpolate between samples where necessary to avoid visible gaps.

Use a fixed-capacity buffer to avoid unnecessary memory allocations.

The history should represent the ship's movement trajectory, not simply its current orientation.

## 5. Geometry Generation

### 5.1 General approach

Use two independent `THREE.BufferGeometry` objects.

Each geometry represents one foam trail.

Generate each trail as a triangle strip using dynamically updated vertex buffers.

Use:

```typescript
geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(positions, 3)
        .setUsage(THREE.DynamicDrawUsage)
);
```

Use indexed geometry where appropriate.

Reuse allocated buffers instead of recreating geometry every frame.

### 5.2 Trail positioning

For each historical movement sample:

1. Calculate the local movement tangent using neighboring samples.
2. Calculate the perpendicular direction.
3. Determine the sample's distance behind the ship.
4. Calculate the outward divergence.
5. Calculate the trail's width.
6. Generate the corresponding mesh vertices.

Conceptually:

```text
             SHIP
          /       \
         /         \
        /           \
       /             \
      /               \
     /                 \
    /                   \
   LEFT                 RIGHT
   TRAIL                TRAIL
```

The two trails must remain separate.

### 5.3 Divergence

The trail centerlines should progressively move away from the ship's central trajectory.

Use a configurable divergence function based on the age or distance of each sample.

For example:

```typescript
divergence = smoothstep(
    0.0,
    wakeLength,
    distanceBehindShip
) * maxDivergence;
```

The exact implementation should be adjusted to the game's coordinate system and desired visual proportions.

### 5.4 Trail width

Trail width should increase with ship speed.

Use configurable minimum and maximum widths:

```typescript
trailWidth = lerp(
    minWidth,
    maxWidth,
    normalizedSpeed
);
```

Add subtle width variation along the trail to avoid a perfectly uniform appearance.

## 6. Foam Shader

Implement a custom `THREE.ShaderMaterial`.

### Vertex shader responsibilities

- Pass UV coordinates.
- Pass wake age or normalized distance.
- Pass vertex opacity information.
- Transform positions into clip space.

### Fragment shader responsibilities

Generate the cartoonish foam appearance using:

1. White or slightly off-white base color.
2. Procedural noise.
3. Animated UV distortion.
4. Irregular edge breakup.
5. Progressive alpha fading.
6. Subtle foam opacity variation.

The shader must produce soft, organic foam rather than a solid white geometric ribbon.

### Dissolving effect

Do not fade the entire wake uniformly.

Use procedural noise to progressively break apart the foam.

Older foam should develop irregular transparent areas before disappearing completely.

### Material configuration

Recommended starting configuration:

```typescript
{
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
}
```

Use an appropriate blending mode and render order based on the existing ocean rendering pipeline.

Avoid unnecessary depth conflicts with the ocean surface.

## 7. Ship Movement Integration

The wake must respond naturally to ship movement.

| Ship behavior | Expected visual result |
|---|---|
| Stationary | No new wake |
| Slow sailing | Thin trails |
| Medium speed | Clearly visible trails |
| High speed | Wider and more intense trails |
| Acceleration | Increasing foam intensity |
| Deceleration | Gradually decreasing intensity |
| Turning | Curved trails following trajectory |
| Reversing | Wake direction follows actual movement |

Important:

The existing wake must not immediately rotate when the ship turns.

It must preserve the historical trajectory.

This is essential for realistic-looking curved trails.

## 8. Multiplayer Architecture

Wake generation must be entirely client-side.

The server should only replicate authoritative ship movement data.

Each client independently generates the wake from interpolated ship transforms.

Do not replicate:
- Individual foam particles.
- Wake vertices.
- Wake geometry.
- Shader animation state.
- Foam textures.

The wake should be reconstructed locally from ship movement.

Ensure that interpolation and correction of networked ship transforms do not create excessive wake artifacts.

## 9. Performance Requirements

Initial tuning targets:

| Parameter | Starting value |
|---|---:|
| History samples | 40–60 |
| Wake lifetime | 2–4 seconds |
| Trail meshes per ship | 2 |
| Foam particle instances | Optional, 30–60 |
| Geometry allocations | Zero per-frame |
| Main wake draw calls | 2 per ship |
| Particle draw calls | 1 per ship, if enabled |

These are initial targets, not fixed requirements.

The implementation should support configurable quality levels.

### Level 1 — High quality
- Both detailed wake meshes.
- Full shader effects.
- Optional foam particles.

### Level 2 — Medium quality
- Both simplified wake meshes.
- Reduced shader complexity.
- No optional particles.

### Level 3 — Low quality
- Simplified wake geometry.
- Reduced update frequency.
- No optional particles.

Wake visibility should also consider camera distance.

## 10. Configuration

Provide a centralized configuration object.

Suggested structure:

```typescript
interface WakeConfig {
    enabled: boolean;

    lifetime: number;
    sampleDistance: number;
    sampleInterval: number;

    minSpeed: number;
    maxSpeed: number;

    minWidth: number;
    maxWidth: number;

    maxDivergence: number;

    foamOpacity: number;
    noiseScale: number;
    noiseSpeed: number;

    particleEnabled: boolean;
    particleCount: number;
}
```

All visual parameters should be tunable without modifying geometry generation logic.

Avoid scattering hardcoded visual constants throughout the implementation.

## 11. Resource Management

The system must correctly manage Three.js resources.

Requirements:

- Reuse geometries.
- Reuse materials where possible.
- Dispose of resources when appropriate.
- Remove wake controllers when ships are destroyed.
- Clear history when a ship is respawned or teleported.
- Avoid memory leaks.
- Avoid unnecessary object creation inside update loops.

Do not share mutable geometry between different ships.

Materials may be shared when their configuration and uniforms permit it.

## 12. Acceptance Criteria

The implementation is considered complete when all the following conditions are met.

### Visual correctness

- [ ] Two distinct foam trails appear behind a moving ship.
- [ ] Trails originate near the rear sides of the ship.
- [ ] Trails diverge gradually.
- [ ] Trails remain visually separated.
- [ ] Foam has irregular cartoonish edges.
- [ ] Foam progressively dissolves.
- [ ] No visible gaps occur during normal sailing.
- [ ] Trails follow curved ship trajectories correctly.

### Movement behavior

- [ ] Stationary ships do not generate new wake.
- [ ] Wake width responds to ship speed.
- [ ] Foam intensity responds to acceleration.
- [ ] Turning produces naturally curved trails.
- [ ] Deceleration does not abruptly remove existing wake.
- [ ] Reversing does not produce an incorrectly oriented trail.
- [ ] Teleportation does not generate long artificial wake connections.

### Multiplayer

- [ ] Multiple ships can generate wakes simultaneously.
- [ ] Wake geometry is generated locally.
- [ ] No wake-specific network messages are required.
- [ ] Network interpolation does not produce excessive artifacts.
- [ ] Ship destruction properly cleans up wake resources.

### Performance

- [ ] No continuous geometry allocation occurs during normal updates.
- [ ] No unnecessary per-frame material creation occurs.
- [ ] Buffers are reused.
- [ ] Quality settings can reduce rendering cost.
- [ ] Performance is tested with multiple ships simultaneously.

## 13. Testing Strategy

Create a dedicated wake testing scene.

Include the following scenarios:

1. Ship moving in a straight line.
2. Ship performing a gradual turn.
3. Ship performing a sharp turn.
4. Ship accelerating from a standstill.
5. Ship decelerating to a standstill.
6. Ship reversing.
7. Multiple ships moving simultaneously.
8. Ship teleportation or respawning.
9. Multiple ships entering and leaving camera view.

Test at different camera zoom levels.

Pay particular attention to the appearance of curved trails and the separation between the two foam ribbons.

## 14. Implementation Instructions for the Coding Agent

Before implementing:

1. Inspect the existing Corsair.io rendering architecture.
2. Identify the ship movement and interpolation systems.
3. Identify the ocean rendering implementation.
4. Determine the coordinate system and water surface orientation.
5. Identify existing particle, shader and resource-management conventions.
6. Follow existing project architecture rather than introducing unnecessary abstractions.

Implementation should proceed in these milestones:

**Milestone 1 — Basic wake geometry**

Generate two independently curved trails using historical ship positions.

**Milestone 2 — Cartoon foam shader**

Implement procedural foam appearance, irregular edges and progressive dissolution.

**Milestone 3 — Movement integration**

Connect the wake system to ship movement, speed, acceleration and turning.

**Milestone 4 — Multiplayer integration**

Verify local wake generation using interpolated networked ship transforms.

**Milestone 5 — Optimization**

Introduce quality levels, resource management and multi-ship performance testing.

**Milestone 6 — Visual polish**

Tune trail divergence, width, foam opacity, animation and lifetime to achieve the desired cartoonish aesthetic.

## 15. Important Architectural Constraints

- Do not introduce a fluid simulation.
- Do not use particle systems as the primary wake implementation.
- Do not replicate wake geometry over the network.
- Do not couple wake generation directly to ship physics.
- Do not recreate geometry every frame.
- Do not change the existing ocean rendering architecture unnecessarily.
- Do not introduce new dependencies without a clear justification.

The primary implementation must remain a lightweight procedural geometry and shader solution.

---

## Final Expected Result

A sailing ship should leave two distinct, white, slightly irregular foam trails behind it.

The trails should expand outward, follow the ship's actual movement history, curve naturally during turns and gradually dissolve into the ocean.

The visual result should feel playful, clean and readable, consistent with a stylized cartoon pirate adventure game.

**The two-trail silhouette is the defining visual requirement.**