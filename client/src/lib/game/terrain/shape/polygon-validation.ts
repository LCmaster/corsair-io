import type { Bounds2D, Point2D, Polygon2D } from '../core/types';

export interface PolygonValidationResult {
	isValid: boolean;
	cleanPolygon: Polygon2D;
	bounds: Bounds2D;
	signedArea: number;
	isCounterClockwise: boolean;
	duplicateVerticesRemoved: number;
	hasSelfIntersections: boolean;
	errors: string[];
}

/**
 * Computes the 2D bounding box of a point collection.
 */
export function computeBounds(points: Point2D[]): Bounds2D {
	if (points.length === 0) {
		return { minX: 0, minZ: 0, maxX: 0, maxZ: 0, width: 0, height: 0 };
	}
	let minX = Infinity;
	let minZ = Infinity;
	let maxX = -Infinity;
	let maxZ = -Infinity;

	for (let i = 0; i < points.length; i++) {
		const [x, z] = points[i];
		if (x < minX) minX = x;
		if (x > maxX) maxX = x;
		if (z < minZ) minZ = z;
		if (z > maxZ) maxZ = z;
	}

	return {
		minX,
		minZ,
		maxX,
		maxZ,
		width: maxX - minX,
		height: maxZ - minZ
	};
}

/**
 * Computes signed area of a 2D polygon using the Shoelace formula.
 * Positive for Counter-Clockwise (CCW), negative for Clockwise (CW).
 */
export function computeSignedArea(polygon: Polygon2D): number {
	const n = polygon.length;
	if (n < 3) return 0;
	let area = 0;
	for (let i = 0; i < n; i++) {
		const [x1, z1] = polygon[i];
		const [x2, z2] = polygon[(i + 1) % n];
		area += x1 * z2 - x2 * z1;
	}
	return area * 0.5;
}

/**
 * Checks if two line segments (p1-p2) and (p3-p4) intersect properly in 2D.
 */
function segmentsIntersect(
	p1: Point2D,
	p2: Point2D,
	p3: Point2D,
	p4: Point2D
): boolean {
	const [x1, z1] = p1;
	const [x2, z2] = p2;
	const [x3, z3] = p3;
	const [x4, z4] = p4;

	const d1 = (x4 - x3) * (z1 - z3) - (z4 - z3) * (x1 - x3);
	const d2 = (x4 - x3) * (z2 - z3) - (z4 - z3) * (x2 - x3);
	const d3 = (x2 - x1) * (z3 - z1) - (z2 - z1) * (x3 - x1);
	const d4 = (x2 - x1) * (z4 - z1) - (z2 - z1) * (x4 - x1);

	// Strict intersection
	if (
		((d1 > 1e-7 && d2 < -1e-7) || (d1 < -1e-7 && d2 > 1e-7)) &&
		((d3 > 1e-7 && d4 < -1e-7) || (d3 < -1e-7 && d4 > 1e-7))
	) {
		return true;
	}
	return false;
}

/**
 * Validates, normalizes, and cleans an authoritative island polygon.
 * - Strips redundant duplicate end vertices if ring is closed explicitly.
 * - Removes consecutive duplicate or near-coincident vertices (< 1e-4m).
 * - Enforces Counter-Clockwise (CCW) winding order.
 * - Detects self-intersections.
 */
export function validateAndNormalizePolygon(
	rawPoints: [number, number][]
): PolygonValidationResult {
	const errors: string[] = [];
	if (!rawPoints || rawPoints.length < 3) {
		return {
			isValid: false,
			cleanPolygon: [],
			bounds: { minX: 0, minZ: 0, maxX: 0, maxZ: 0, width: 0, height: 0 },
			signedArea: 0,
			isCounterClockwise: false,
			duplicateVerticesRemoved: 0,
			hasSelfIntersections: false,
			errors: ['Polygon must contain at least 3 points']
		};
	}

	// 1. Check for finite coordinates
	for (let i = 0; i < rawPoints.length; i++) {
		const [x, z] = rawPoints[i];
		if (!Number.isFinite(x) || !Number.isFinite(z)) {
			errors.push(`Invalid non-finite vertex at index ${i}: [${x}, ${z}]`);
		}
	}
	if (errors.length > 0) {
		return {
			isValid: false,
			cleanPolygon: [],
			bounds: { minX: 0, minZ: 0, maxX: 0, maxZ: 0, width: 0, height: 0 },
			signedArea: 0,
			isCounterClockwise: false,
			duplicateVerticesRemoved: 0,
			hasSelfIntersections: false,
			errors
		};
	}

	// 2. Filter consecutive duplicate vertices
	const filtered: Point2D[] = [];
	let duplicatesRemoved = 0;
	const EPSILON_SQ = 1e-8; // 0.0001m

	for (let i = 0; i < rawPoints.length; i++) {
		const pt: Point2D = [rawPoints[i][0], rawPoints[i][1]];
		if (filtered.length === 0) {
			filtered.push(pt);
			continue;
		}
		const prev = filtered[filtered.length - 1];
		const dx = pt[0] - prev[0];
		const dz = pt[1] - prev[1];
		if (dx * dx + dz * dz < EPSILON_SQ) {
			duplicatesRemoved++;
		} else {
			filtered.push(pt);
		}
	}

	// If last point duplicates first point (explicitly closed ring), remove it for canonical open representation
	if (filtered.length > 2) {
		const first = filtered[0];
		const last = filtered[filtered.length - 1];
		const dx = first[0] - last[0];
		const dz = first[1] - last[1];
		if (dx * dx + dz * dz < EPSILON_SQ) {
			filtered.pop();
			duplicatesRemoved++;
		}
	}

	if (filtered.length < 3) {
		errors.push('Polygon contains fewer than 3 unique vertices after deduplication');
		return {
			isValid: false,
			cleanPolygon: [],
			bounds: { minX: 0, minZ: 0, maxX: 0, maxZ: 0, width: 0, height: 0 },
			signedArea: 0,
			isCounterClockwise: false,
			duplicateVerticesRemoved: duplicatesRemoved,
			hasSelfIntersections: false,
			errors
		};
	}

	// 3. Compute signed area and verify orientation
	let signedArea = computeSignedArea(filtered);
	let isCCW = signedArea > 0;

	if (Math.abs(signedArea) < 1e-4) {
		errors.push('Polygon has zero or near-zero area (collinear polygon)');
	}

	// Enforce CCW winding order
	if (signedArea < 0) {
		filtered.reverse();
		signedArea = -signedArea;
		isCCW = true;
	}

	// 4. Check for self-intersections
	let hasSelfIntersections = false;
	const n = filtered.length;
	for (let i = 0; i < n; i++) {
		const p1 = filtered[i];
		const p2 = filtered[(i + 1) % n];
		for (let j = i + 2; j < n; j++) {
			if ((j + 1) % n === i) continue; // Skip adjacent edges sharing vertex
			const p3 = filtered[j];
			const p4 = filtered[(j + 1) % n];
			if (segmentsIntersect(p1, p2, p3, p4)) {
				hasSelfIntersections = true;
				errors.push(`Self-intersection detected between edges [${i}, ${(i + 1) % n}] and [${j}, ${(j + 1) % n}]`);
				break;
			}
		}
		if (hasSelfIntersections) break;
	}

	const bounds = computeBounds(filtered);
	const isValid = errors.length === 0;

	return {
		isValid,
		cleanPolygon: filtered,
		bounds,
		signedArea,
		isCounterClockwise: isCCW,
		duplicateVerticesRemoved: duplicatesRemoved,
		hasSelfIntersections,
		errors
	};
}
