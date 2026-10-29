# Roadmap: Docking Fixes, Anchor Countdown & Safe Harbor Opacity

## 1. Executive Summary

This roadmap defines the fine-grained implementation steps to rectify the docking issues discovered during gameplay testing:
1. **Speed Bounce-Back Fix:** Prevent accidental immediate unmooring caused by lingering client throttle streaming. Ensure client sails automatically furl (`sailNotch = 0`) and server requires explicit unmoor commands.
2. **Svelte 5 Reactivity Restoration:** Fix state tracking for `selfFlags`, `isDocked`, and `inCombat` so HUD banners and prompts reactively update upon snapshot arrival.
3. **Anchor Drop & Combat Countdowns:** Introduce a 3.0-second interactive anchor-drop countdown with progress ring on screen, plus a live 10.0-second countdown for combat lockout.
4. **3D Ship Opacity & Safe Harbor Protection:** Smoothly fade ship materials from 1.0 to 0.65 opacity when moored in safe harbor (applied to both player vessel and proximate remote vessels).

---

## 2. Fine-Grained Phase Breakdown

### Phase 1: Mooring Stabilization & Svelte 5 Reactivity (Track S)
- [ ] **S1.1 Client Input Controller (`client/src/lib/game/input.ts`)**:
  - Add `furlSails()` / `resetSailNotch()` method to reset `sailNotch = 0` and clear forward movement.
  - In `handleKeyDown('KeyE')`, invoke `furlSails()` when initiating dock.
  - In `requestToggleDock()`, invoke `furlSails()` when docking.
  - While moored (`isDocked`), prevent forward keys (`KeyW`, `ArrowUp`) from streaming `throttle > 0` until casting off.
- [ ] **S1.2 Authoritative Server Unmooring Lock (`server/internal/wsapi/manager.go`)**:
  - Remove auto-undock on `input.Throttle > 0`. Undocking requires explicit `InputFlagToggleDock` (0x10).
  - Verify `StepDocking` keeps ship stationary at 0 knots.
- [ ] **S1.3 Svelte 5 Reactive State (`client/src/routes/play/+page.svelte`)**:
  - Declare `let selfFlags = $state(0)` in page state.
  - In `socket.onmessage`, update `selfFlags = msg.selfState.flags ?? 0`.
  - Derive `let isDocked = $derived((selfFlags & ShipFlag.Docked) !== 0)`.
  - Derive `let inCombat = $derived((selfFlags & ShipFlag.InCombat) !== 0)`.
- [ ] **S1.4 Automated Unit Tests**:
  - Test `InputController.furlSails()` and throttle clamping in `client/src/lib/game/input.test.ts`.
  - Verify server docking tests pass in `server/internal/sim/dock_test.go`.

### Phase 2: Anchor Drop & Combat Live Countdowns (Track C)
- [ ] **C2.1 Anchor Dropping Channeling Timer**:
  - In `+page.svelte` / `DockPrompt.svelte`, manage a 3.0-second channeling state when the player presses `KeyE` or clicks "Dock at Port".
  - During the 3.0s channel:
    - Display centered countdown card: `⚓ Dropping Anchor... 3.0s` with circular SVG progress ring or brass bar.
    - Sails are furled immediately (`sailNotch = 0`), slowing vessel towards 0.
    - If vessel steers or leaves island docking perimeter, cancel channel with toast notification `"Anchor drop cancelled"`.
    - Once the 3.0s countdown reaches 0, dispatch `InputFlag.ToggleDock` to server to lock moored status.
- [ ] **C2.2 Live Combat Lockout Countdown**:
  - In `+page.svelte` / `DockPrompt.svelte`, track remaining combat lockout seconds (10.0s to 0.0s).
  - Update every animation frame while `inCombat` flag is active or timer > 0.
  - Display live countdown: `⚔ Safe Harbor Locked — In Combat (X.Xs)` with pulsating red alert styling.

### Phase 3: 3D Ship Opacity & Safe Harbor Visuals (Track V)
- [ ] **V3.1 SloopMesh Dynamic Transparency (`client/src/lib/game/scene/SloopMesh.ts`)**:
  - Configure ship materials (`hullMat`, `deckMat`, `darkTrimMat`, `brassMat`, `ironMat`, `sailMaterial`) with `transparent: true`, `depthWrite: true`.
  - Add `setDocked(isDocked: boolean)` and `updateDockedOpacity(dt: number)` to `SloopMesh`.
  - Smoothly interpolate opacity:
    - Target `0.65` when `isDocked = true`.
    - Target `1.00` when `isDocked = false`.
    - Rate of change: `2.0 * dt` (smooth ~0.5s fade).
- [ ] **V3.2 Remote Vessel Safe Harbor Rendering (`client/src/lib/game/scene/SceneManager.ts`)**:
  - In `SceneManager.render()`, pass `(shipPose.flags & ShipFlag.Docked) !== 0` to remote `SloopMesh.setDocked()`.
  - Pass `isSelfDocked` to `selfShipMesh.setDocked()`.

### Phase 4: HUD Component Polish & Documentation (Track D)
- [ ] **D4.1 DockPrompt Svelte Component (`client/src/lib/components/game/DockPrompt.svelte`)**:
  - Integrate 3.0s anchor-drop circular progress bar and timer.
  - Integrate live combat lockout countdown.
  - Polish "Moored at <Island>" gold banner with "Cast Off [E]" action button.
- [ ] **D4.2 Documentation**:
  - Update `docs/game_mechanics.md` (§4.4 Safe Harbor & Docking) with anchor-drop countdown and opacity transition.
- [ ] **D4.3 Verification**:
  - Run all Go server tests (`cd server; go test ./...`).
  - Run all Vitest client tests (`npm --prefix client test`).
  - Run `npm --prefix client run check`.

