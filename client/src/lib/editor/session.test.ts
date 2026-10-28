import { describe, it, expect } from 'vitest';
import { DEFAULT_SESSION, type SessionConfig } from './types.js';
import { calculateLocalFloorPrices, checkIslandOverlap } from './session.js';

describe('Editor session logic', () => {
	it('calculates floor prices correctly from catalog', () => {
		const session: SessionConfig = JSON.parse(JSON.stringify(DEFAULT_SESSION));
		// Port Royal: Molasses 40, Rum 120, Tobacco 70
		// Tortuga: Molasses 110, Rum 60, Tobacco 150
		const floor = calculateLocalFloorPrices(session);
		expect(floor[0]).toBe(40); // Molasses floor
		expect(floor[1]).toBe(60); // Rum floor
		expect(floor[2]).toBe(70); // Tobacco floor
	});

	it('detects overlapping islands', () => {
		const session: SessionConfig = JSON.parse(JSON.stringify(DEFAULT_SESSION));
		// Place Tortuga on top of Port Royal
		session.islands[1].x = session.islands[0].x + 10;
		session.islands[1].z = session.islands[0].z + 10;

		const overlaps = checkIslandOverlap(session);
		expect(overlaps.length).toBeGreaterThan(0);
		expect(overlaps[0].islandA.id).toBe(1);
		expect(overlaps[0].islandB.id).toBe(2);
	});
});

describe('World frame', () => {
	it('keeps the default session inside [0, worldSize] (south-west origin)', () => {
		const s = DEFAULT_SESSION;
		for (const e of [...s.islands, ...s.sandbars]) {
			expect(e.x - e.radius).toBeGreaterThanOrEqual(0);
			expect(e.x + e.radius).toBeLessThanOrEqual(s.worldSize);
			expect(e.z - e.radius).toBeGreaterThanOrEqual(0);
			expect(e.z + e.radius).toBeLessThanOrEqual(s.worldSize);
		}
	});
});
