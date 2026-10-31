# Advanced Architectural Modernization Roadmap

## Executive Summary
Following the initial migration to Lean Composed Architecture, this roadmap tackles the remaining large source files, GPU memory overhead, audio subsystem isolation, and bot AI state encapsulation.

```mermaid
flowchart TD
    M1["Milestone 1: 3D Material Palette & Mesh Modularization"] --> M2["Milestone 2: Headless Web Audio Subsystem"]
    M2 --> M3["Milestone 3: Server Bot State Machine Decoupling"]
    M3 --> M4["Milestone 4: Map Editor Decomposition"]
    M4 --> M5["Milestone 5: Port UI Micro-Component Suite"]
```

---

## Detailed Milestones & Execution Plan

### Milestone 1: Client 3D Material Palette & Mesh Modularization (COMPLETED - Commit `389d499`)
* **Goal**: Eliminate redundant Three.js material/texture allocations and shrink `SloopMesh.ts` (17.8 KB).
* **Deliverables**:
  - `client/src/lib/game/scene/NauticalPalette.ts`: Shared singleton cache for standard hull wood, deck planks, sail canvas, brass metal, and lantern glow materials.
  - `client/src/lib/game/scene/builders/ShipHullBuilder.ts`: Procedural hull and deck assembly.
  - `client/src/lib/game/scene/builders/ShipRiggingBuilder.ts`: Masts, yards, procedural sails with wind billow, and rigging stays.
  - Streamlined `SloopMesh.ts` from 597 lines to 290 lines.
* **Verification**: `npm test` (37 suites, 152 tests passed) + `npm run check` (0 errors) + `npm run lint` (0 errors).

### Milestone 2: Headless Web Audio Subsystem (`AudioController.ts`) (COMPLETED - Commit `10d1a10`)
* **Goal**: Provide spatial 3D procedural/synthesized audio without coupling audio code to Three.js scenes or Svelte markup.
* **Deliverables**:
  - `client/src/lib/game/audio/AudioController.ts`: Web Audio API synthesizer for:
    - Cannon broadside (low-frequency explosion + high-frequency crack).
    - Water cannonball splash / plunge.
    - Hull impact / wood splinter creak.
    - Golden doubloon salvage chime.
    - Anchor drop bell.
  - Direct reactive subscription to `GameSession` event callbacks.
* **Verification**: `AudioController.test.ts` passed; verified in browser and Node environments.

### Milestone 3: Server Bot AI Subsystems Decoupling (COMPLETED - Commit `7150c4e`)
* **Goal**: Decompose `bot.go` into focused subsystems.
* **Deliverables**:
  - `server/internal/sim/bot_avoidance.go`: `CheckBoundaryAvoidance` and `CheckIslandAvoidance`.
  - `server/internal/sim/bot_combat.go`: `stepBotCombat` tactical circling and broadside engagement.
  - Streamlined `bot.go` to focus on manager lifecycle.
* **Verification**: `go test ./...` passed 100% (including `testkit/integration_test.go` multi-client soak test).

### Milestone 4: Map Editor Decomposition (COMPLETED - Commit `759cafc`)
* **Goal**: Decompose `routes/editor/+page.svelte` (17.1 KB) using the Headless Session pattern.
* **Deliverables**:
  - `client/src/lib/editor/EditorSession.svelte.ts`: Svelte 5 runes for tool state, brush sizing, heightmap modifications, seed generation.
  - `client/src/lib/components/editor/EditorToolbar.svelte`: Top bar controls and action buttons.
  - `client/src/lib/components/editor/EditorInspector.svelte`: Island attributes and layer inspector.
  - Reduced `routes/editor/+page.svelte` from 522 lines to 198 lines.
* **Verification**: `npm test` + `npm run check` + `npm run lint`.

### Milestone 5: Port UI Micro-Component Suite (COMPLETED - Commits `95e0377`, `73ac6b6`, `5c54b29`, `15c6b24`)
* **Goal**: Reduce boilerplate across `ShipyardTab.svelte`, `MarketTab.svelte`, and `BankTab.svelte`.
* **Deliverables**:
  - `client/src/lib/components/ui/PortStatRow.svelte`: Reusable label/value stat indicator with progress bars.
  - `client/src/lib/components/ui/PortActionButton.svelte`: Standardized brass/wood nautical button.
  - `client/src/lib/components/game/port/MarketCatalogRow.svelte`: Port commodity purchase list item with quantity sliders and cost breakdown.
  - `client/src/lib/components/game/port/HoldCargoRow.svelte`: Ship cargo hold sell list item.
  - `client/src/lib/components/game/port/VesselCard.svelte`: Vertical vessel card with ship thumbnail, stat badges, and upgrade/switch actions.
  - `client/src/lib/components/game/port/BankTransferCard.svelte`: Parameterized deposit and withdrawal card with quick percentage buttons, bounds validation, and custom color themes.
  - Streamlined `MarketTab.svelte` (254 -> 134 lines), `ShipyardTab.svelte` (338 -> 180 lines), and `BankTab.svelte` (237 -> 119 lines).
* **Verification**: `npm test` (38 suites, 154 tests passed) + `npm run check` (0 errors) + `npm run lint` (0 warnings).
