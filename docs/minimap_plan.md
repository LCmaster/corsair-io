# Minimap & World-Frame Implementation Plan

> **Decisions taken (user: "proceed"):** detection radius stays **500**; the client mirrors the radius as a constant (no wire change); saved centered-frame sessions are **not** preserved.
> **Progress:** Phases 0-6 complete. All phases implemented, verified, and tested.

> **Format:** matches [m1_tasks.md](file:///d:/Workspace/corsair-io/docs/m1_tasks.md) (tandem server/client tracks, strict TDD, one Conventional Commit per phase, author `LCmaster`).
> **Source of truth:** [implementation_plan.md](file:///d:/Workspace/corsair-io/implementation_plan.md) wins on rule conflicts; this plan only adds a minimap/world-frame addendum.

## 1. Agreed design (from the grill-me)

| Area | Decision |
|---|---|
| Orientation | Local radar is **north-up, fixed**. The ship icon rotates. |
| Scope | Local radar plus an **`M` toggle** full-world chart (semi-transparent, game keeps running). |
| Always shown | Islands (named), ports, sandbars, world border. |
| Fog of war | Ships and crates only inside the detection range, **enforced server-side**. |
| Markers | Own ship (heading arrow), hostile ships (red), crates, islands with dock-radius ring (full chart only), sandbars, border. |
| Coordinate frame | Canonical world is `[0, worldSize]²` with origin at the south-west corner. |

## 2. What already exists (so we don't rebuild it)

| Need | Existing state | Evidence |
|---|---|---|
| Server interest filter | **Done.** `SnapshotBuilder` filters ships, projectiles and crates by `aoiRadius` (default **500**), using `SpatialGrid`. | `sim/snapshot_builder.go`, S1.5 in `m1_tasks.md`, `roadmap_server_v1.md` |
| Islands and sandbars to client | **Done.** `MsgWelcome` carries `worldSize`, islands and sandbars, and `decoders.ts` decodes them. | `protocol/server_messages.go`, `decoders.ts` |
| World size on client | Set from welcome via `setWorldSize`, but `EntityStore` default is 2000 (stale). | `play/+page.svelte:124`, `entity_store.ts:14` |
| Islands on the minimap | **Missing.** `roadmap_client_v1.md` marks "Minimap (self, nearby ships, islands)" as `[x]`, but `Minimap.svelte` draws no islands and the client never stores them. | `Minimap.svelte`, `play/+page.svelte` |
| Frame consistency | **Broken.** `config.Validate` (`config.go:183,257`), `Generate` (`generator.go:66,95,123`) and the editor treat the world as centered (`±halfWorld`), while physics, buoys and minimap use `[0, worldSize]`. | see §4 |

**Consequences:**
- No new protocol opcode is needed, and **no wire-format change**, so the protocol version stays at `1`.
- The only server snapshot work is making the detection radius a named constant and deciding 500 vs 600 (see §6).
- The biggest piece is the **frame migration**, which touches config, generator, editor and fixtures.

## 3. Phase overview

```mermaid
flowchart TD
    P0["Phase 0: Doc reconciliation"] --> P1["Phase 1: World-frame migration (server + editor)"]
    P1 --> P2["Phase 2: Detection radius constant and docs"]
    P1 --> P3["Phase 3: Client terrain store"]
    P2 --> P4["Phase 4: North-up local radar"]
    P3 --> P4
    P4 --> P5["Phase 5: M full-world chart"]
    P5 --> P6["Phase 6: Acceptance and docs"]
```

## Phase 0: Doc reconciliation (no code)
- [x] M0.1: Fix stale `roadmap_client_v1.md` line 84 (still says `Reverse [-1]`, `Battle [1]`, `Full [2]`) to the `[0,5]` notch model in `ship_movement_spec.md`.
- [x] M0.2: Uncheck the minimap line `roadmap_client_v1.md:113` and reword it to the new scope, so the roadmap stops claiming islands are drawn.
- [x] M0.3: Add a "Map & Minimap" section to `docs/game-rules.md` (frame, fog of war, `M` chart).
- [x] **Commit M0:** `docs: reconcile roadmap with notch model and define minimap scope`

## Phase 1: World-frame migration to `[0, worldSize]²`
### Server track
- [x] M1.1 (Red): `config_test.go`: islands and sandbars must be inside `[0, worldSize]`. A centered island at `x=-3000` is now invalid, and one at `x=500` is valid.
- [x] M1.2 (Green): Update `Validate` bounds in `config.go` (lines 183 and 257) from `±halfWorld` to `[0, worldSize]`.
- [x] M1.3 (Red): `generator_test.go`: every generated island and sandbar lies in `[margin, worldSize - margin]` for many seeds, with no overlaps, and the result passes `Validate`.
- [x] M1.4 (Green): Rewrite placement in `generator.go` to sample `[margin, worldSize - margin]`. Change the fallback ring to center `(worldSize/2, worldSize/2)`.
- [x] M1.5: Check that spawn and docking logic use `[0, worldSize]` (the grep found no stale `halfWorld` outside config and generator). Add a test that a generated session never overlaps a spawn point.
- [x] M1.6: Regenerate or update any session fixtures under `docs/fixtures/` and `server/internal/testkit`.
### Client / editor track
- [x] M1.7 (Red/Green): `client/src/lib/editor/types.ts` (`DEFAULT_SESSION`), `session.ts` and `session.test.ts`: default islands in the new frame.
- [x] M1.8: `MapCanvas.svelte` and `editor/+page.svelte`: the viewport origin is now the SW corner, so remove the centered offset.
- [x] M1.9: `EntityStore` default `worldSize` changes from 2000 to 8000. Welcome stays the authority.
- [x] **Commit M1:** `fix(config): move world frame to [0, worldSize] across validator, generator and editor`

## Phase 2: Detection radius (fog of war)
- [x] M2.1: Promote the AOI radius to a named exported constant (`sim.DetectionRadius`) and use it in `SnapshotBuilder` and in `Manager`'s `NewSnapshotBuilder(...)` call.
- [x] M2.2 (Red/Green): extend `snapshot_builder_test.go` with a boundary test: a ship at `DetectionRadius - ε` is included and one at `DetectionRadius + ε` is excluded. Cover crates too, and assert islands and sandbars are never filtered (they live in welcome).
- [x] M2.3: Expose the radius to the client without changing the wire format. The simplest option is to mirror the constant in `client/src/lib/game/constants.ts` and cover it with a Vitest test that reads the documented value. See §6 for the alternative.
- [x] M2.4: Document it in `protocol.md` (§5: "AOI = detection radius") and `game-rules.md`.
- [x] **Commit M2:** `feat(sim): named detection radius for snapshot AOI with boundary tests`

## Phase 3: Client terrain store (TDD)
- [x] M3.1 (Red): `entity_store.test.ts`: `setTerrain({islands, sandbars})` and `getIslands()`, `getSandbars()`; a welcome message populates them.
- [x] M3.2 (Green): add terrain fields and accessors to `entity_store.ts`.
- [x] M3.3: In `play/+page.svelte`, store `msg.islands` and `msg.sandbars` from the welcome handler, next to `setWorldSize`.
- [x] M3.4 (Red/Green): pure helper `client/src/lib/game/minimap_math.ts` with `worldToRadar(world, self, range, size, northUp)`, `visibleBorderSegments`, `clipToCircle` and `worldToChart(world, worldSize, size)`. Tests cover north-up (no rotation), corner mapping and clipping. This moves the math out of the Svelte component, per the client roadmap rule "keep rules out of components".
- [x] **Commit M3:** `feat(client): terrain store and tested minimap projection math`

## Phase 4: North-up local radar
- [x] M4.1: Refactor `Minimap.svelte` to use `minimap_math.ts` and drop `selfHeading` rotation of the world.
- [x] M4.2: Draw the player arrow rotated by heading at the centre. The N-up compass tick (N) is fixed at the top.
- [x] M4.3: Draw islands as filled parchment-green discs with a thin ring, and sandbars as pale hatched discs. Clip everything to the circle.
- [x] M4.4: Ships and crates come from the snapshot, so they already respect the detection radius. Set the radar range equal to `DetectionRadius` so the visible edge matches the data edge.
- [x] M4.5: Keep the existing parchment and brass styling from `Minimap.svelte`.
- [x] **Commit M4:** `feat(client): north-up minimap with islands, sandbars and detection-range ships`

## Phase 5: `M` full-world chart
- [x] M5.1 (Red): `input.test.ts`: `KeyM` toggles a `chartOpen` state but does not affect rudder, throttle, flags or sequence numbers.
- [x] M5.2 (Green): handle `KeyM` in `play/+page.svelte` and `InputController`'s sibling UI state (not the sim input).
- [x] M5.3: New `WorldChart.svelte`: a large semi-transparent parchment overlay, with the whole `[0, worldSize]²` square, island names, dock-radius rings, sandbars, border, own ship arrow and in-range ships and crates.
- [x] M5.4: The overlay is `pointer-events: none` so aiming and firing keep working. Do not capture mouse input.
- [x] M5.5: Add `M` Chart to the controls placard.
- [x] **Commit M5:** `feat(client): M-toggle full-world sea chart overlay`

## Phase 6: Acceptance and docs
- [x] M6.1: Extend `docs/playtest.md` with a minimap checklist (north-up, islands visible, fog of war hides distant second client, `M` chart toggles, border correct).
- [x] M6.2: Update `ship_movement_spec.md` §9.5 (minimap representation) and `docs/client_m1_tasks.md` with the new phases.
- [x] M6.3: Two-client integration test in `server/internal/testkit`: client B outside the detection radius does not appear in A's snapshot, and appears after moving into range.
- [x] M6.4: Run `dev.ps1 test:all`, `npm run check`, `npm run lint`; update tags `server-m1` and `client-m1`.
- [x] **Commit M6:** `docs(test): minimap playtest checklist and two-client fog-of-war integration test`

## 4. Risks and notes

> [!WARNING]
> **Phase 1 is a breaking change for saved sessions.** Any `session.json` authored in the centered frame will fail validation. The plan assumes no session files need preserving. Please confirm in §6.

- The **editor and validator must move together** with the generator, otherwise the editor will produce sessions the server rejects.
- `SceneManager` and `BuoyPerimeter` already assume `[0, worldSize]`, so no 3D change is needed.
- Sandbars are already in the welcome message, so no protocol change is needed.
- `roadmap_*` files are marked `[x]` in places that the code does not back up, so Phase 0 fixes the docs before building on them.

## 5. Definition of done
- Generated islands always lie inside the playable square, and the minimap shows them where the ships really are.
- A second client beyond the detection radius is absent from the first client's snapshot and minimap.
- Radar is north-up, `M` toggles the chart, and aiming and firing still work while it is open.
- All Go and client tests, `check` and `lint` pass, and each phase is committed under `LCmaster <luizc@users.noreply.github.com>`.

## 6. Open decisions

1. **Detection radius: 500 or 600?** The docs and tests already say **500**. Recommended: keep 500, since that avoids touching the existing tests and docs. I earlier suggested 600.
2. **How the client learns the radius:** mirrored constant (recommended, no wire change) or a new `detectionRadius` field in `MsgWelcome` (a wire change that needs a version bump and fixtures).
3. **Saved sessions:** OK to break centered-frame `session.json` files, or should the validator accept the old frame with a one-time migration?
