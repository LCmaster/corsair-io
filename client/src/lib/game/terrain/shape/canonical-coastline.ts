import type { CanonicalCoastline, Point2D, Polygon2D } from '../core/types';

export const DEFAULT_MAX_COASTLINE_SEGMENT_LENGTH = 10.0; // meters

/**
 * Creates a canonical coastline representation.
 * - Retains the authoritative original polygon as an immutable reference.
 * - Subdivides long segments so that visual geometry has consistent resolution.
 * - Invariant: All resampled vertices lie strictly on the original segments (0.0m deviation).
 */
export function createCanonicalCoastline(
	originalPolygon: Polygon2D,
	maxSegmentLength = DEFAULT_MAX_COASTLINE_SEGMENT_LENGTH
): CanonicalCoastline {
	const n = originalPolygon.length;
	if (n < 3) {
		throw new Error('Canonical coastline requires at least 3 vertices');
	}

	// Deep clone original polygon for immutability
	const originalCopy: Polygon2D = originalPolygon.map((p) => [p[0], p[1]]);

	const resampled: Point2D[] = [];

	for (let i = 0; i < n; i++) {
		const p1 = originalCopy[i];
		const p2 = originalCopy[(i + 1) % n];

		// Always preserve original corner vertex
		resampled.push([p1[0], p1[1]]);

		const dx = p2[0] - p1[0];
		const dz = p2[1] - p1[1];
		const edgeLen = Math.hypot(dx, dz);

		if (edgeLen > maxSegmentLength) {
			const subdivisions = Math.ceil(edgeLen / maxSegmentLength);
			for (let step = 1; step < subdivisions; step++) {
				const t = step / subdivisions;
				resampled.push([p1[0] + dx * t, p1[1] + dz * t]);
			}
		}
	}

	// Compute metric segment lengths and cumulative distances
	const m = resampled.length;
	const segmentLengths = new Float32Array(m);
	const cumulativeDistances = new Float32Array(m + 1);

	let total = 0;
	cumulativeDistances[0] = 0;

	for (let i = 0; i < m; i++) {
		const [x1, z1] = resampled[i];
		const [x2, z2] = resampled[(i + 1) % m];
		const len = Math.hypot(x2 - x1, z2 - z1);
		segmentLengths[i] = len;
		total += len;
		cumulativeDistances[i + 1] = total;
	}

	return {
		originalPolygon: originalCopy,
		resampledBoundary: resampled,
		segmentLengths,
		cumulativeDistances,
		totalPerimeter: total
	};
}
