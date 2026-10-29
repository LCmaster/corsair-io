# Task List: Orbital 3rd-Person Camera & Window-Blur Ship Speed Preservation

> **Design Reference:** `implementation_plan_camera_and_blur.md`  
> **Master Roadmap:** [docs/visual_overhaul_tasks.md](visual_overhaul_tasks.md)

---

## Phase 1: Input Blur & Persistent Sailing Trim (TDD)

- [x] **C.1.1 (Red): Input Controller Unit Tests** (`client/src/lib/game/input.test.ts`)
  - Verify that `releaseHeldKeys()` centers rudder (`getRudder() === 0`) and clears combat flags (`flags === 0`).
  - Verify that `releaseHeldKeys()` strictly retains `sailNotch` (sails stay set at trimmed speed).
  - Verify that full `reset()` still zeros all state including `sailNotch`.
- [x] **C.1.2 (Green): Implement `releaseHeldKeys()`** (`client/src/lib/game/input.ts`)
  - Clear momentary key states (`forwardKeyDown`, `backwardKeyDown`, `port`, `starboard`, `flags`), leaving `sailNotch` untouched.
- [x] **C.1.3: Update Window Blur Handler** (`client/src/routes/play/+page.svelte`)
  - Change `onBlur()` to invoke `inputController.releaseHeldKeys()`.
- [x] **C.1.4: Verify Phase 1 Tests**
  - Run `npx vitest run src/lib/game/input.test.ts`.

---

## Phase 2: Orbital Third-Person Camera with Ship Pivot Center (TDD)

- [x] **C.2.1 (Red): Camera Controller Orbit Tests** (`client/src/lib/game/scene/camera_controller.test.ts`)
  - Test Chase preset: distance `24`, height `7.5`, FOV `65°`.
  - Test spherical orbit coordinate calculation:
    - Orbit yaw $\theta$ wraps properly in $[-\pi, \pi]$.
    - Orbit pitch $\phi$ clamps within $[0.12, 1.15]$ radians ($7^\circ$ to $66^\circ$) to stay above water.
    - Camera position offset relative to pivot $(x = R \cos\phi \sin\theta, y = R \sin\phi, z = R \cos\phi \cos\theta)$.
  - Test `setPointerOrbit(yaw, pitch)`.
- [x] **C.2.2 (Green): Implement Spherical Orbit in `CameraController.ts`**
  - Add `orbitYaw`, `orbitPitch`, target angles, and smooth spring-damped interpolation.
  - Compute relative spherical offset vector `getSphericalOffset()`.
- [x] **C.2.3: Integrate Pivot-Centered Orbit into `SceneManager.ts`**
  - In `render()`:
    - If `tactical`: preserve high overhead overview following ship heading.
    - If `chase`: place camera at `pivot + getOrbitOffset()` where pivot is $(X_{\text{ship}}, Y_{\text{ship}} + 2.5, Z_{\text{ship}})$, and call `camera.lookAt(pivot)`.
    - Zero steering impact: ship heading and rudder remain 100% decoupled from camera view.
- [x] **C.2.4: Wire Pointer Movement to Camera Orbit in `+page.svelte`**
  - Track pointer position in `onMouseMove`:
    - Calculate yaw $\theta$ from mouse azimuth relative to center/ship.
    - Calculate pitch $\phi$ from mouse Y position mapped to $[0.12, 1.15]$.
    - Pass to `sceneManager.setPointerOrbit(yaw, pitch)`.
- [x] **C.2.5: Verify Phase 2 Tests & Typecheck**
  - Run full test suite (`npm test`).
  - Run `npm run check`.
- [x] **Commit:** `fix(client): orbital 3rd-person camera revolving around ship pivot and preserve sail speed on window blur`

---

## Phase 3: Frame Delta & Pointer Motion Unfreezing

- [x] **C.3.1: Replace Broken `THREE.Clock` Delta Timing** (`client/src/lib/game/scene/SceneManager.ts`)
  - Problem: `clock.getElapsedTime()` immediately before `clock.getDelta()` reset `oldTime` to microseconds, starving `dt` to `0.00002s` and freezing interpolation.
  - Solution: Replaced with high-precision `performance.now()` delta timing tracking frame-to-frame delta bounded to $[0.001, 0.05]$ seconds.
- [x] **C.3.2: Reorder Controller Update & Target Yaw Computation** (`client/src/lib/game/scene/SceneManager.ts`)
  - Ensure `setTargetOrbitYaw(targetYaw)` is set before `cameraController.update(dt)` in the render loop.
  - Add `snapOrbit()` on mode transition so switching into 3rd person instantly locks to the current cursor bearing.
- [x] **C.3.3: Direct Canvas Mousemove and Orbit Responsiveness** (`client/src/routes/play/+page.svelte`, `CameraController.ts`)
  - Increased `orbitSpeed` to 16.0 for responsive and smooth tracking.
  - Bound `onmousemove` and pointer move on `<canvas>` with screen boundary clamping.
- [x] **C.3.4: Tests & Validation**
  - Added unit tests for 16ms frame delta progression and `snapOrbit()`.
  - All 106 unit tests passing; `svelte-check` 0 errors, 0 warnings.
- [x] **Commit:** `fix(client): replace broken clock delta timing to unfreeze third-person camera orbit`
