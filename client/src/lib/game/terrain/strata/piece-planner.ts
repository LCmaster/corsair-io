import type { StrataContour, ContourPoint } from './contours';
import type { StrataPieceKind } from './strata-kit';
import { PRNG, deriveSeed } from '../core/random';

export interface PlannedSlot {
	slotIndex: number;
	tierIndex: number;
	zBase: number;
	kind: StrataPieceKind;
	assetName: string;
	/**
	 * Contour arc parameterization:
	 * Start point and end point along the polyline.
	 */
	startPoint: ContourPoint;
	midPoint: ContourPoint;
	endPoint: ContourPoint;
	spanWidth: number; // typically ~4.0m
	tangent: [number, number]; // [tx, tz]
	normal: [number, number]; // [nx, nz] pointing outward/downhill
}

const SIDE_VARIANTS = [
	'Strata_Side_Grassy_01',
	'Strata_Side_Grassy_02',
	'Strata_Side_Rocky_01'
];

/**
 * Plans kit piece assignments along continuous tier contours.
 */
export function planContourPieces(
	contour: StrataContour,
	zBase: number,
	seed: number
): PlannedSlot[] {
	const points = contour.points;
	const n = points.length;
	if (n < 2 || contour.totalLength < 3.0) return [];

	const prng = new PRNG(deriveSeed(seed, `tier_contour_${contour.tierIndex}_${Math.round(contour.rawElevation)}`));
	const slots: PlannedSlot[] = [];

	// Target nominal piece span is 4.0m
	const nominalSpan = 4.0;
	const slotCount = Math.max(1, Math.round(contour.totalLength / nominalSpan));
	const actualSpan = contour.totalLength / slotCount;

	// Resample polyline at exact arc-length intervals
	// Compute cumulative distance along contour
	const cumDist = new Float32Array(n + (contour.isClosed ? 1 : 0));
	cumDist[0] = 0;
	for (let i = 0; i < n - 1; i++) {
		cumDist[i + 1] = cumDist[i] + Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
	}
	if (contour.isClosed) {
		cumDist[n] = cumDist[n - 1] + Math.hypot(points[0].x - points[n - 1].x, points[0].z - points[n - 1].z);
	}

	const sampleAtArcDist = (s: number): ContourPoint => {
		s = Math.max(0, Math.min(contour.totalLength, s));
		let idx = 0;
		while (idx < cumDist.length - 1 && cumDist[idx + 1] < s) {
			idx++;
		}
		const p0 = points[idx % n];
		const p1 = points[(idx + 1) % n];
		const dSeg = cumDist[idx + 1] - cumDist[idx];
		const t = dSeg > 1e-6 ? (s - cumDist[idx]) / dSeg : 0;

		const x = p0.x + t * (p1.x - p0.x);
		const z = p0.z + t * (p1.z - p0.z);
		const nx = p0.nx + t * (p1.nx - p0.nx);
		const nz = p0.nz + t * (p1.nz - p0.nz);
		const lenN = Math.hypot(nx, nz);

		return {
			x,
			z,
			nx: lenN > 1e-6 ? nx / lenN : p0.nx,
			nz: lenN > 1e-6 ? nz / lenN : p0.nz,
			angle: p0.angle + t * (p1.angle - p0.angle)
		};
	};

	let lastVariant = -1;

	for (let s = 0; s < slotCount; s++) {
		const sStart = s * actualSpan;
		const sMid = (s + 0.5) * actualSpan;
		const sEnd = (s + 1) * actualSpan;

		const startPt = sampleAtArcDist(sStart);
		const midPt = sampleAtArcDist(sMid);
		const endPt = sampleAtArcDist(sEnd);

		// Compute tangent of slot
		let tx = endPt.x - startPt.x;
		let tz = endPt.z - startPt.z;
		const lenT = Math.hypot(tx, tz);
		if (lenT > 1e-6) {
			tx /= lenT;
			tz /= lenT;
		} else {
			tx = 1;
			tz = 0;
		}

		// Detect sharp turning angle over the slot
		// Positive angle = turning right (convex headland), negative = turning left (concave bay)
		let totalAngle = 0;
		for (let i = 0; i < n; i++) {
			if (cumDist[i] >= sStart && cumDist[i] <= sEnd) {
				totalAngle += points[i].angle;
			}
		}

		let kind: StrataPieceKind = 'side';
		let assetName = '';

		// If turning exceeds ~50 degrees (0.87 rad), place a corner module!
		if (totalAngle > 0.85) {
			kind = 'cornerOuter';
			assetName = prng.next() < 0.8 ? 'Strata_Corner_Outer_Grassy_01' : 'Strata_Corner_Outer_Rocky_02';
		} else if (totalAngle < -0.85) {
			kind = 'cornerInner';
			assetName = 'Strata_Corner_Inner_Grassy_01';
		} else {
			kind = 'side';
			// Pick side variant without repeating identical variant twice in a row
			let vIdx = Math.floor(prng.next() * SIDE_VARIANTS.length);
			if (vIdx === lastVariant) {
				vIdx = (vIdx + 1) % SIDE_VARIANTS.length;
			}
			lastVariant = vIdx;
			assetName = SIDE_VARIANTS[vIdx];
		}

		slots.push({
			slotIndex: s,
			tierIndex: contour.tierIndex,
			zBase,
			kind,
			assetName,
			startPoint: startPt,
			midPoint: midPt,
			endPoint: endPt,
			spanWidth: actualSpan,
			tangent: [tx, tz],
			normal: [midPt.nx, midPt.nz]
		});
	}

	return slots;
}
