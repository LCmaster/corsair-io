import { describe, expect, it } from 'vitest';
import { ProjectilePool } from './projectiles';

describe('ProjectilePool', () => {
	it('spawns, updates ballistic arc, and produces splash on landing', () => {
		const pool = new ProjectilePool();

		// Spawn cannonball traveling from (0, 0) to (60, 0) at 60 units/s (duration = 1.0s)
		pool.spawn(1, 0, 0, 60, 0, 60);
		expect(pool.getActiveCount()).toBe(1);

		// Halfway through (0.5s):
		const mid = pool.update(0.5);
		expect(mid.activeCount).toBe(1);
		expect(mid.splashes.length).toBe(0);

		const activeProj = pool.getProjectiles()[0];
		expect(activeProj.x).toBeCloseTo(30, 1);
		expect(activeProj.y).toBeGreaterThan(0); // parabolic height in the air

		// Reaching destination (another 0.6s -> total 1.1s):
		const end = pool.update(0.6);
		expect(end.activeCount).toBe(0);
		expect(end.splashes.length).toBe(1);
		expect(end.splashes[0].x).toBeCloseTo(60, 1);
		expect(end.splashes[0].z).toBeCloseTo(0, 1);
	});
});
