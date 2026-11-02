import type { Point2D, Polygon2D, ShapeDescriptors } from '../core/types';
import { computeBounds, computeSignedArea } from './polygon-validation';

/**
 * Computes the geometric centroid (center of mass) of a 2D polygon.
 */
export function computeCentroid(polygon: Polygon2D): Point2D {
	const n = polygon.length;
	if (n < 3) return [0, 0];

	let cx = 0;
	let cz = 0;
	let signedArea = 0;

	for (let i = 0; i < n; i++) {
		const [x0, z0] = polygon[i];
		const [x1, z1] = polygon[(i + 1) % n];
		const a = x0 * z1 - x1 * z0;
		signedArea += a;
		cx += (x0 + x1) * a;
		cz += (z0 + z1) * a;
	}

	signedArea *= 0.5;
	if (Math.abs(signedArea) < 1e-6) {
		// Fallback arithmetic mean if degenerate
		let sx = 0;
		let sz = 0;
		for (let i = 0; i < n; i++) {
			sx += polygon[i][0];
			sz += polygon[i][1];
		}
		return [sx / n, sz / n];
	}

	const factor = 1.0 / (6.0 * signedArea);
	return [cx * factor, cz * factor];
}

/**
 * Computes the principal orientation angle (radians) of a polygon
 * using second-order central moments of inertia.
 */
export function computePrincipalOrientation(polygon: Polygon2D, centroid: Point2D): number {
	const n = polygon.length;
	if (n < 3) return 0;

	const [cx, cz] = centroid;
	let mu20 = 0;
	let mu02 = 0;
	let mu11 = 0;

	for (let i = 0; i < n; i++) {
		const x0 = polygon[i][0] - cx;
		const z0 = polygon[i][1] - cz;
		const x1 = polygon[(i + 1) % n][0] - cx;
		const z1 = polygon[(i + 1) % n][1] - cz;

		const a = x0 * z1 - x1 * z0;

		mu20 += (x0 * x0 + x0 * x1 + x1 * x1) * a;
		mu02 += (z0 * z0 + z0 * z1 + z1 * z1) * a;
		mu11 += (2 * x0 * z0 + x0 * z1 + x1 * z0 + 2 * x1 * z1) * a;
	}

	mu20 /= 12.0;
	mu02 /= 12.0;
	mu11 /= 24.0;

	// Orientation theta = 0.5 * atan2(2 * mu11, mu20 - mu02)
	return 0.5 * Math.atan2(2 * mu11, mu20 - mu02);
}

/**
 * Checks if a polygon is star-convex with respect to a center point.
 * Every ray from center to boundary intersects the boundary at exactly one point.
 */
export function isStarConvex(polygon: Polygon2D, center: Point2D): boolean {
	const n = polygon.length;
	if (n < 3) return false;

	const [cx, cz] = center;
	let prevAngle = Math.atan2(polygon[0][1] - cz, polygon[0][0] - cx);
	let cumulativeAngle = 0;

	for (let i = 1; i <= n; i++) {
		const pt = polygon[i % n];
		const currAngle = Math.atan2(pt[1] - cz, pt[0] - cx);
		let diff = currAngle - prevAngle;
		while (diff > Math.PI) diff -= Math.PI * 2;
		while (diff < -Math.PI) diff += Math.PI * 2;

		// If angle moves backward in polar sweep around center, it is not star-convex
		if (diff <= -1e-5) {
			return false;
		}

		cumulativeAngle += diff;
		prevAngle = currAngle;
	}

	return Math.abs(cumulativeAngle - Math.PI * 2) < 0.1;
}

/**
 * Analyzes and extracts shape descriptors for an island polygon.
 */
export function analyzeShape(polygon: Polygon2D): ShapeDescriptors {
	const area = Math.abs(computeSignedArea(polygon));
	const bounds = computeBounds(polygon);
	const centroid = computeCentroid(polygon);

	let perimeter = 0;
	let radiusSum = 0;
	const n = polygon.length;

	for (let i = 0; i < n; i++) {
		const p1 = polygon[i];
		const p2 = polygon[(i + 1) % n];
		perimeter += Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
		radiusSum += Math.hypot(p1[0] - centroid[0], p1[1] - centroid[1]);
	}

	const meanRadius = n > 0 ? radiusSum / n : 0;
	const principalOrientation = computePrincipalOrientation(polygon, centroid);
	const starConvex = isStarConvex(polygon, centroid);

	return {
		area,
		perimeter,
		centroid,
		bounds,
		principalOrientation,
		meanRadius,
		isStarConvex: starConvex
	};
}
