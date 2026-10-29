/**
 * Server detection radius in world units (mirrors Go sim.DetectionRadius).
 * The server only sends ships, crates and projectiles within this distance of the player's ship,
 * so the minimap radar range uses the same value. Keep in sync with docs/game_mechanics.md.
 */
export const DETECTION_RADIUS = 500;

/**
 * Maximum cannon broadside firing range in world meters (halved from 150m to 75m).
 * Keep in sync with server/internal/sim/cannon.go and docs/game_mechanics.md.
 */
export const CANNON_MAX_RANGE = 75;

/**
 * Maximum salvage grappling hook throw range in world meters.
 * Keep in sync with server/internal/sim/hook.go.
 */
export const HOOK_MAX_RANGE = 70;
