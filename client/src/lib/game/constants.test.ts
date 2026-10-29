import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DETECTION_RADIUS, CANNON_MAX_RANGE, HOOK_MAX_RANGE } from './constants';

describe('constants', () => {
	it('mirrors the documented server detection radius (500)', () => {
		expect(DETECTION_RADIUS).toBe(500);
	});

	it('mirrors the halved cannon base range (75m) and hook range (70m)', () => {
		expect(CANNON_MAX_RANGE).toBe(75);
		expect(HOOK_MAX_RANGE).toBe(70);
	});

	it('matches the Go server constants', () => {
		const goSnapshot = readFileSync(
			new URL('../../../../server/internal/sim/snapshot_builder.go', import.meta.url),
			'utf8'
		);
		const mSnap = goSnapshot.match(/const DetectionRadius float32 = ([0-9.]+)/);
		expect(mSnap).not.toBeNull();
		expect(Number(mSnap![1])).toBe(DETECTION_RADIUS);

		const goCannon = readFileSync(
			new URL('../../../../server/internal/sim/cannon.go', import.meta.url),
			'utf8'
		);
		const mCannon = goCannon.match(/CannonMaxRange\s+float32 = ([0-9.]+)/);
		expect(mCannon).not.toBeNull();
		expect(Number(mCannon![1])).toBe(CANNON_MAX_RANGE);
	});
});
