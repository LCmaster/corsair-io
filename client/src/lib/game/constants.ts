/**
 * Server detection radius in world units (mirrors Go sim.DetectionRadius).
 * The server only sends ships, crates and projectiles within this distance of the player's ship,
 * so the minimap radar range uses the same value. Keep in sync with docs/game-rules.md section 6.
 */
export const DETECTION_RADIUS = 500;
