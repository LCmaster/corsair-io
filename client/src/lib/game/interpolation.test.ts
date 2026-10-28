import { describe, expect, it } from 'vitest';
import { interpolateAngle, normalizeAngle } from './math';

describe('Angle Interpolation & Normalization', () => {
	it('normalizes angles into [-pi, pi]', () => {
		expect(normalizeAngle(0)).toBeCloseTo(0);
		expect(normalizeAngle(Math.PI)).toBeCloseTo(Math.PI);
		expect(normalizeAngle(-Math.PI)).toBeCloseTo(-Math.PI);
		expect(normalizeAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
		expect(normalizeAngle(-3 * Math.PI)).toBeCloseTo(-Math.PI);
		expect(normalizeAngle(2 * Math.PI + 0.5)).toBeCloseTo(0.5);
	});

	it('interpolates along direct arc when no wrap is involved', () => {
		const a = 0.2;
		const b = 0.8;
		expect(interpolateAngle(a, b, 0.0)).toBeCloseTo(0.2);
		expect(interpolateAngle(a, b, 0.5)).toBeCloseTo(0.5);
		expect(interpolateAngle(a, b, 1.0)).toBeCloseTo(0.8);
	});

	it('interpolates along shortest arc across [-pi, pi] boundary', () => {
		// Just before +pi to just after -pi
		const a = Math.PI - 0.1; // ~3.0416
		const b = -Math.PI + 0.1; // ~ -3.0416
		// Shortest delta is +0.2 across the seam, midpoint is exact PI / -PI
		const mid = interpolateAngle(a, b, 0.5);
		expect(Math.abs(mid)).toBeCloseTo(Math.PI);

		// Interpolating backwards from -pi + 0.1 to pi - 0.1
		const midReverse = interpolateAngle(b, a, 0.5);
		expect(Math.abs(midReverse)).toBeCloseTo(Math.PI);
	});
});
