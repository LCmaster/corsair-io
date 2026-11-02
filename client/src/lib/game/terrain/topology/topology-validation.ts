import type { CanonicalCoastline, TopologyValidationResult, TriangulatedMesh2D } from '../core/types';
import { computeSignedArea } from '../shape/polygon-validation';
import { isPointInPolygon } from '../shape/spatial-index';

/**
 * Validates topological and geometric invariants of a 2D triangulated mesh.
 */
export function validateMeshTopology(
	mesh: TriangulatedMesh2D,
	coastline: CanonicalCoastline
): TopologyValidationResult {
	const errors: string[] = [];
	const positions = mesh.positions;
	const indices = mesh.indices;
	const triangleCount = mesh.triangleCount;

	let degenerateCount = 0;
	let invertedCount = 0;
	let sliverCount = 0;
	let exteriorCount = 0;
	let meshArea = 0;

	const polygonArea = Math.abs(computeSignedArea(coastline.originalPolygon));

	for (let i = 0; i < triangleCount; i++) {
		const ia = indices[i * 3];
		const ib = indices[i * 3 + 1];
		const ic = indices[i * 3 + 2];

		const xa = positions[ia * 2];
		const za = positions[ia * 2 + 1];
		const xb = positions[ib * 2];
		const zb = positions[ib * 2 + 1];
		const xc = positions[ic * 2];
		const zc = positions[ic * 2 + 1];

		// Signed area (positive = CCW)
		const signedArea2 = (xb - xa) * (zc - za) - (zb - za) * (xc - xa);
		const area = signedArea2 * 0.5;

		if (Math.abs(area) < 1e-6) {
			degenerateCount++;
		}
		if (signedArea2 < 0) {
			invertedCount++;
		}

		meshArea += Math.abs(area);

		// Side lengths
		const a = Math.hypot(xb - xc, zb - zc);
		const b = Math.hypot(xc - xa, zc - za);
		const c = Math.hypot(xa - xb, za - zb);

		// Check for extreme sliver triangle using minimum internal angle:
		// sin(A) = 2*area / (b*c)
		if (a > 1e-4 && b > 1e-4 && c > 1e-4) {
			const sinA = (2 * Math.abs(area)) / (b * c);
			const sinB = (2 * Math.abs(area)) / (a * c);
			const sinC = (2 * Math.abs(area)) / (a * b);
			const minSin = Math.min(sinA, sinB, sinC);
			if (minSin < 0.05) {
				// approx < 2.8 degrees
				sliverCount++;
			}
		}

		// Centroid containment
		const cx = (xa + xb + xc) / 3.0;
		const cz = (za + zb + zc) / 3.0;
		if (!isPointInPolygon(cx, cz, coastline.originalPolygon)) {
			exteriorCount++;
			errors.push(`Triangle ${i} centroid [${cx.toFixed(2)}, ${cz.toFixed(2)}] lies outside island polygon`);
		}
	}

	if (degenerateCount > 0) {
		errors.push(`Found ${degenerateCount} degenerate triangle(s)`);
	}
	if (invertedCount > 0) {
		errors.push(`Found ${invertedCount} inverted (CW) triangle(s)`);
	}

	const areaDiff = Math.abs(meshArea - polygonArea);
	const areaDifferenceRatio = polygonArea > 0 ? areaDiff / polygonArea : 0;

	if (areaDifferenceRatio > 0.01) {
		// More than 1% difference between mesh area and authoritative polygon area
		errors.push(
			`Mesh area (${meshArea.toFixed(1)}) deviates from polygon area (${polygonArea.toFixed(1)}) by ${(areaDifferenceRatio * 100).toFixed(2)}%`
		);
	}

	const isValid = errors.length === 0;

	return {
		isValid,
		degenerateCount,
		invertedCount,
		sliverCount,
		exteriorCount,
		meshArea,
		polygonArea,
		areaDifferenceRatio,
		errors
	};
}
