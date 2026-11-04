import type { CanonicalCoastline, Point2D, TriangulatedMesh2D } from '../core/types';
import type { PRNG } from '../core/random';
import type { SignedDistanceField } from '../shape/signed-distance';
import type { Bounds2D } from '../core/types';
import { CDTAdapter, type CDTEdge } from './cdt-adapter';
import { sampleInteriorPoints, type InteriorSamplerConfig } from './interior-sampler';
import { isPointInPolygon } from '../shape/spatial-index';

export interface BaseMeshBuilderConfig extends InteriorSamplerConfig {
	/**
	 * Tolerance for degenerate face area (default: 1e-6)
	 */
	minTriangleArea?: number;
	/**
	 * Optional closed or open constraint loops (e.g. strata cliff rim & toe contours)
	 * embedded as constrained edges in the 2D Delaunay triangulation.
	 */
	constraintLoops?: Point2D[][];
}

/**
 * Builds a 2D constrained Delaunay triangulated base mesh conforming strictly
 * to the authoritative island coastline polygon.
 */
export function buildBaseTriangulatedMesh(
	canonicalCoastline: CanonicalCoastline,
	bounds: Bounds2D,
	sdf: SignedDistanceField,
	prng: PRNG,
	config: BaseMeshBuilderConfig = {}
): TriangulatedMesh2D {
	const boundaryPoints = canonicalCoastline.resampledBoundary;
	const boundaryCount = boundaryPoints.length;

	// 1. Construct boundary constraint edges: [0, 1], [1, 2], ..., [B-1, 0]
	const boundaryEdges: CDTEdge[] = [];
	for (let i = 0; i < boundaryCount; i++) {
		boundaryEdges.push([i, (i + 1) % boundaryCount]);
	}

	// 2. Generate deterministic interior sampling points
	const interiorPoints = sampleInteriorPoints(
		canonicalCoastline.originalPolygon,
		bounds,
		sdf,
		prng,
		config
	);

	// 3. Assemble complete vertex list: [boundaryVertices..., interiorVertices..., constraintVertices...]
	const allPoints: Point2D[] = [];
	for (let i = 0; i < boundaryCount; i++) {
		allPoints.push([boundaryPoints[i][0], boundaryPoints[i][1]]);
	}
	for (let i = 0; i < interiorPoints.length; i++) {
		allPoints.push([interiorPoints[i][0], interiorPoints[i][1]]);
	}

	// 4. Append optional constraint loop vertices and edges
	const allEdges: CDTEdge[] = [...boundaryEdges];
	if (config.constraintLoops && config.constraintLoops.length > 0) {
		for (const loop of config.constraintLoops) {
			if (loop.length < 2) continue;
			const loopStartIdx = allPoints.length;
			for (let p = 0; p < loop.length; p++) {
				allPoints.push([loop[p][0], loop[p][1]]);
			}
			for (let e = 0; e < loop.length - 1; e++) {
				allEdges.push([loopStartIdx + e, loopStartIdx + e + 1]);
			}
			// If closed loop (first and last points coincide or distance < 0.1)
			const isClosed =
				Math.hypot(
					loop[0][0] - loop[loop.length - 1][0],
					loop[0][1] - loop[loop.length - 1][1]
				) < 0.2;
			if (isClosed && loop.length > 2) {
				allEdges.push([loopStartIdx + loop.length - 1, loopStartIdx]);
			}
		}
	}

	// 5. Run Constrained Delaunay Triangulation
	const rawTriangles = CDTAdapter.triangulate(allPoints, allEdges, {
		delaunay: true,
		interior: true,
		exterior: false
	});

	// 5. Filter and normalize triangles
	const validIndices: number[] = [];
	const minArea = config.minTriangleArea ?? 1e-6;

	for (let i = 0; i < rawTriangles.length; i++) {
		let [ia, ib, ic] = rawTriangles[i];

		const [xa, za] = allPoints[ia];
		const [xb, zb] = allPoints[ib];
		const [xc, zc] = allPoints[ic];

		// Signed 2D area (positive = CCW)
		const signedArea2 = (xb - xa) * (zc - za) - (zb - za) * (xc - xa);
		const area = Math.abs(signedArea2) * 0.5;

		if (area < minArea) {
			continue; // Skip degenerate sliver triangles
		}

		// Ensure CCW winding order
		if (signedArea2 < 0) {
			const tmp = ib;
			ib = ic;
			ic = tmp;
		}

		// Containment check: verify centroid resides strictly inside authoritative polygon
		const centroidX = (xa + xb + xc) / 3.0;
		const centroidZ = (za + zb + zc) / 3.0;

		if (!isPointInPolygon(centroidX, centroidZ, canonicalCoastline.originalPolygon)) {
			continue;
		}

		validIndices.push(ia, ib, ic);
	}

	// 6. Pack into typed arrays
	const vertexCount = allPoints.length;
	const positions = new Float32Array(vertexCount * 2);
	for (let i = 0; i < vertexCount; i++) {
		positions[i * 2] = allPoints[i][0];
		positions[i * 2 + 1] = allPoints[i][1];
	}

	const indices = new Uint32Array(validIndices);

	return {
		positions,
		indices,
		vertexCount,
		triangleCount: indices.length / 3,
		boundaryVertexCount: boundaryCount
	};
}
