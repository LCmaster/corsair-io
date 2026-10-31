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

### Milestone 1: Client 3D Material Palette & Mesh Modularization
* **Goal**: Eliminate redundant Three.js material/texture allocations and shrink `SloopMesh.ts` (17.8 KB) and `IslandMesh.ts` (18.6 KB).
* **Deliverables**:
  - `client/src/lib/game/scene/NauticalPalette.ts`: Shared singleton cache for standard hull wood, deck planks, sail canvas, brass metal, and lantern glow materials.
  - `client/src/lib/game/scene/builders/ShipHullBuilder.ts`: Procedural hull and deck assembly.
  - `client/src/lib/game/scene/builders/ShipRiggingBuilder.ts`: Masts, yards, procedural sails with wind billow, and rigging stays.
  - Streamline `SloopMesh.ts` to orchestrate builders and manage LOD/rotation/sinking animations.
* **Verification**: `npm test` + `npm run check` + visual parity check in Vitest.

### Milestone 2: Headless Web Audio Subsystem (`AudioController.ts`)
* **Goal**: Provide spatial 3D procedural/synthesized audio without coupling audio code to Three.js scenes or Svelte markup.
* **Deliverables**:
  - `client/src/lib/game/audio/AudioController.ts`: Web Audio API synthesizer for:
    - Cannon broadside (low-frequency explosion + high-frequency crack).
    - Water cannonball splash / plunge.
    - Hull impact / wood splinter creak.
    - Golden doubloon salvage chime.
    - Anchor drop bell.
  - Direct reactive subscription to `GameSession` event callbacks.
* **Verification**: Unit tests for audio event subscriptions and gain node management.

### Milestone 3: Server Bot AI State Machine Decoupling (`bot_state.go`)
* **Goal**: Decompose `bot.go` (445 lines / 15.6 KB) into modular states adhering to the Strategy/State Pattern.
* **Deliverables**:
  - `server/internal/sim/bot_state.go`: `BotState` interface (`Enter`, `Step`, `Exit`).
  - `server/internal/sim/bot_state_cruising.go`: Cruising behavior across trader/patrol/corsair roles.
  - `server/internal/sim/bot_state_combat.go`: Broadside engagement and target tracking.
  - `server/internal/sim/bot_state_salvage.go`: Crate collection behavior.
* **Verification**: `go test ./...` in `server` (must pass 100% of bot tests and soak test).

### Milestone 4: Map Editor Decomposition (`routes/editor/+page.svelte`)
* **Goal**: Decompose `routes/editor/+page.svelte` (17.1 KB) using the Headless Session pattern.
* **Deliverables**:
  - `client/src/lib/editor/EditorSession.svelte.ts`: Svelte 5 runes for tool state, brush sizing, heightmap modifications, seed generation.
  - `client/src/lib/components/editor/EditorToolbar.svelte`: Top bar controls and action buttons.
  - `client/src/lib/components/editor/EditorInspector.svelte`: Island attributes and layer inspector.
  - Slim down `routes/editor/+page.svelte` to a clean container (~120 lines).
* **Verification**: `npm test` + `npm run check` + `npm run lint`.

### Milestone 5: Port UI Micro-Component Suite
* **Goal**: Reduce boilerplate across `ShipyardTab.svelte` and `MarketTab.svelte`.
* **Deliverables**:
  - `client/src/lib/components/ui/PortStatRow.svelte`: Reusable label/value stat indicator with progress bars.
  - `client/src/lib/components/ui/PortActionButton.svelte`: Standardized brass/wood nautical button.
  - Refactor `ShipyardTab.svelte` and `MarketTab.svelte`.
* **Verification**: `npm test` + `npm run check` + `npm run lint`.
