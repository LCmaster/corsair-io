# Implementation Roadmap: Chase Camera Enhancements & 360° Omnidirectional Combat

> **Design Reference:** Architectural alignment from `/grill-me` session.  
> **Master Roadmap:** [docs/visual_overhaul_tasks.md](visual_overhaul_tasks.md)

---

## Bundle 1: Full 360° Omnidirectional Cannon Firing (Server & Client)

- [x] **Task 1.1 (Red): Go Sim Unit Tests for 360° Firing** (`server/internal/sim/cannon_test.go`)
  - Add test cases verifying shots dead ahead ($0^\circ$) and astern ($180^\circ$) succeed with valid projectile creation and correct side assignment.
- [x] **Task 1.2 (Green): Update Server `ValidateBroadsideShot`** (`server/internal/sim/cannon.go`)
  - Remove the $\pm 50^\circ$ restriction; all angles are valid.
  - Partition side into `SidePort` vs `SideStarboard` based on which hemisphere/half-plane the `aimYaw` falls into relative to heading.
- [x] **Task 1.3: Run Server Test Suite**
  - Execute `go test ./...` in `server/`.
- [x] **Task 1.4 (Red/Green): Client `checkBroadsideArc` Updates** (`client/src/lib/game/aim_arc.ts`, `aim_arc.test.ts`)
  - Update unit tests and implementation so `checkBroadsideArc` returns `valid: true` for all $360^\circ$ angles, selecting `'port'` or `'starboard'` based on the nearest broadside beam.
- [x] **Task 1.5: Client Firing Handler Verification** (`client/src/routes/play/+page.svelte`)
  - Ensure mouse click and Spacebar trigger firing at any angle without being rejected by client-side arc guards.
- [x] **Task 1.6: Bundle 1 Verification & Commit**
  - Run `npm --prefix client test`.
  - Git commit: `feat(combat): enable full 360-degree omnidirectional cannon firing on server and client`.

---

## Bundle 2: Fixed Horizontal Orbit in Chase Camera

- [ ] **Task 2.1 (Red): Camera Controller Unit Tests** (`client/src/lib/game/scene/camera_controller.test.ts`)
  - Test that in Chase mode, `setPointerScreenPosition(normX, normY)` maintains a fixed pitch of $0.38\,\text{rad}$ ($\approx 22^\circ$) regardless of `normY`.
  - Test that horizontal orbit yaw $X$ continues to map $[-1, 1]$ smoothly to $[-\pi, \pi]$.
- [ ] **Task 2.2 (Green): Implement Fixed Pitch in `CameraController.ts`**
  - Lock `currentOrbitPitch` and `targetOrbitPitch` to `FIXED_CHASE_PITCH = 0.38` in chase mode.
- [ ] **Task 2.3: Bundle 2 Verification & Commit**
  - Run `npm --prefix client test` and `npm --prefix client run check`.
  - Git commit: `feat(client): lock chase camera pitch to fixed elevation with pure horizontal orbit`.

---

## Bundle 3: Dynamic Angular Sail Fading Behind Stern

- [ ] **Task 3.1: Configurable Sail Transparency in `SloopMesh.ts`**
  - Ensure sail materials use `transparent: true`, `opacity: 1.0`, and correct rendering settings.
  - Add `setSailOpacity(opacity: number)` method to `SloopMesh`.
- [ ] **Task 3.2: Angular Sail Fade Logic in `SceneManager.ts`**
  - Calculate angle $\Delta\theta$ between camera orbit bearing and ship heading.
  - When camera is directly behind the stern looking forward ($|\Delta\theta| < 40^\circ$), smoothly reduce sail opacity to $\approx 0.25$.
  - When viewing from the sides or front, maintain $1.0$ opacity.
- [ ] **Task 3.3: Unit Tests for Sail Mesh Transparency** (`client/src/lib/game/scene/sloop_mesh.test.ts`)
  - Verify `setSailOpacity` clamps and correctly applies opacity to all sail meshes.
- [ ] **Task 3.4: Bundle 3 Verification & Commit**
  - Run full client unit test suite and `svelte-check`.
  - Git commit: `feat(client): add dynamic angular sail fading when chase camera looks ahead`.
