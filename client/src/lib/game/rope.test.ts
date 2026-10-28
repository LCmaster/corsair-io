import { describe, expect, it } from 'vitest';
import { generateRopePoints, type Vec3D } from './rope';

describe('Rope Curve Geometry', () => {
	it('generates segmented curve points with realistic catenary sag', () => {
		const start: Vec3D = { x: 0, y: 5, z: 0 };
		const end: Vec3D = { x: 50, y: 1, z: 0 };
		const segments = 10;
		const sag = 2.0;

		const points = generateRopePoints(start, end, segments, sag);

		expect(points.length).toBe(segments + 1);

		// First point matches start
		expect(points[0].x).toBeCloseTo(start.x);
		expect(points[0].y).toBeCloseTo(start.y);
		expect(points[0].z).toBeCloseTo(start.z);

		// Last point matches end
		expect(points[segments].x).toBeCloseTo(end.x);
		expect(points[segments].y).toBeCloseTo(end.y);
		expect(points[segments].z).toBeCloseTo(end.z);

		// Midpoint should sag lower than linear interpolation
		const midLinearY = (start.y + end.y) / 2; // (5 + 1)/2 = 3.0
		const midPoint = points[5];
		expect(midPoint.y).toBeLessThan(midLinearY);
		expect(midPoint.y).toBeCloseTo(midLinearY - sag, 0.5);
	});
});
