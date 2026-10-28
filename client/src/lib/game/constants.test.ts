import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DETECTION_RADIUS } from './constants';

describe('constants', () => {
	it('mirrors the documented server detection radius (500)', () => {
		expect(DETECTION_RADIUS).toBe(500);
	});

	it('matches the Go server constant', () => {
		const go = readFileSync(
			new URL('../../../../server/internal/sim/snapshot_builder.go', import.meta.url),
			'utf8'
		);
		const m = go.match(/const DetectionRadius float32 = ([0-9.]+)/);
		expect(m).not.toBeNull();
		expect(Number(m![1])).toBe(DETECTION_RADIUS);
	});
});
