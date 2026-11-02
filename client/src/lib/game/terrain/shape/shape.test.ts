import { describe, expect, it } from 'vitest';
import { validateAndNormalizePolygon, computeSignedArea, computeBounds } from './polygon-validation';
import { createCanonicalCoastline } from './canonical-coastline';
import { isPointInPolygon, pointToSegmentDistance } from './spatial-index';
import { SignedDistanceField } from './signed-distance';
import { analyzeShape, computeCentroid } from './shape-analysis';
import type { Point2D, Polygon2D } from '../core/types';

describe('Stage 1 — Shape Analysis & Validation', () => {
	// Sample square polygon [0, 100]^2
	const square: [number, number][] = [
		[0, 0],
		[100, 0],
		[100, 100],
		[0, 100]
	];

	// Sample star-convex organic island contour (32 points)
	const organicIsland: [number, number][] = [];
	for (let i = 0; i < 32; i++) {
		const theta = (i / 32) * Math.PI * 2;
		const r = 150 + 30 * Math.sin(theta * 3) + 15 * Math.cos(theta * 5);
		organicIsland.push([Math.cos(theta) * r, Math.sin(theta) * r]);
	}

	it('validates and enforces CCW orientation and boundary deduplication', () => {
		// Clockwise polygon with duplicate closing vertex and near-coincident vertex
		const cwPolygon: [number, number][] = [
			[0, 0],
			[0, 100],
			[100, 100],
			[100, 0],
			[100, 0.00000001], // near-duplicate
			[0, 0] // duplicate closure
		];

		const res = validateAndNormalizePolygon(cwPolygon);
		expect(res.isValid).toBe(true);
		expect(res.isCounterClockwise).toBe(true);
		expect(res.signedArea).toBeCloseTo(10000, 1);
		expect(res.duplicateVerticesRemoved).toBeGreaterThanOrEqual(1);
		expect(res.cleanPolygon.length).toBe(4);
	});

	it('detects self-intersecting figures (figure-8)', () => {
		const figure8: [number, number][] = [
			[0, 0],
			[100, 100],
			[0, 100],
			[100, 0]
		];
		const res = validateAndNormalizePolygon(figure8);
		expect(res.isValid).toBe(false);
		expect(res.hasSelfIntersections).toBe(true);
	});

	it('resamples coastline segments with zero boundary deviation', () => {
		const canonical = createCanonicalCoastline(square, 25.0); // 100m sides divided by 25m = 4 sub-segments each

		// Each 100m edge should be split into 4 equal segments of 25m
		expect(canonical.resampledBoundary.length).toBe(16);
		expect(canonical.totalPerimeter).toBeCloseTo(400, 1);

		// Invariant: every resampled vertex must lie on the original square boundary
		for (const pt of canonical.resampledBoundary) {
			const onLeft = Math.abs(pt[0] - 0) < 1e-4 && pt[1] >= 0 && pt[1] <= 100;
			const onRight = Math.abs(pt[0] - 100) < 1e-4 && pt[1] >= 0 && pt[1] <= 100;
			const onBottom = Math.abs(pt[1] - 0) < 1e-4 && pt[0] >= 0 && pt[0] <= 100;
			const onTop = Math.abs(pt[1] - 100) < 1e-4 && pt[0] >= 0 && pt[0] <= 100;
			expect(onLeft || onRight || onBottom || onTop).toBe(true);
		}
	});

	it('computes accurate point-in-polygon containment', () => {
		expect(isPointInPolygon(50, 50, square)).toBe(true);
		expect(isPointInPolygon(0, 0, square)).toBe(true); // Boundary
		expect(isPointInPolygon(150, 50, square)).toBe(false); // Outside
		expect(isPointInPolygon(-10, -10, square)).toBe(false); // Outside
	});

	it('calculates exact 2D signed distance field queries', () => {
		const sdf = new SignedDistanceField(square);

		// Center (50, 50) is 50m from nearest edge
		const centerQ = sdf.query(50, 50);
		expect(centerQ.isInside).toBe(true);
		expect(centerQ.distance).toBeCloseTo(50, 1);

		// Exterior point (120, 50) is 20m outside right edge
		const extQ = sdf.query(120, 50);
		expect(extQ.isInside).toBe(false);
		expect(extQ.distance).toBeCloseTo(-20, 1);

		// Boundary point (100, 50)
		const bndQ = sdf.query(100, 50);
		expect(Math.abs(bndQ.distance)).toBeCloseTo(0, 1);
	});

	it('analyzes shape descriptors on organic island contours', () => {
		const clean = validateAndNormalizePolygon(organicIsland).cleanPolygon;
		const desc = analyzeShape(clean);

		expect(desc.area).toBeGreaterThan(50000);
		expect(desc.perimeter).toBeGreaterThan(800);
		expect(desc.meanRadius).toBeGreaterThan(100);
		expect(desc.isStarConvex).toBe(true);
		expect(Math.hypot(desc.centroid[0], desc.centroid[1])).toBeLessThan(10); // Centered near origin
	});
});
