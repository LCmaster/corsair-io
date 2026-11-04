import type { Point2D } from '../core/types';
import type { SignedDistanceField } from '../shape/signed-distance';

export interface ContourPoint {
	x: number;
	z: number;
	nx: number; // Unit outward normal pointing downhill (towards lower tier / water)
	nz: number;
	angle: number; // Signed turning angle in radians (positive = turning right, negative = turning left)
}

export interface StrataContour {
	tierIndex: number;
	rawElevation: number;
	points: ContourPoint[];
	totalLength: number;
	isClosed: boolean;
}

export interface GridRaster {
	elevations: Float32Array;
	resolution: number;
	minX: number;
	minZ: number;
	cellSize: number;
}

/**
 * 2D vector normalization helper.
 */
function normalize2D(x: number, z: number): [number, number] {
	const len = Math.hypot(x, z);
	if (len < 1e-6) return [0, 0];
	return [x / len, z / len];
}

/**
 * Applies Chaikin's corner-cutting algorithm for smooth organic contour curves.
 */
export function smoothPolyline(points: Point2D[], iterations = 2, isClosed = true): Point2D[] {
	if (points.length < 3) return points;

	let current = points;
	for (let it = 0; it < iterations; it++) {
		const next: Point2D[] = [];
		const n = current.length;

		if (isClosed) {
			for (let i = 0; i < n; i++) {
				const p0 = current[i];
				const p1 = current[(i + 1) % n];

				const q: Point2D = [0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]];
				const r: Point2D = [0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]];
				next.push(q, r);
			}
		} else {
			next.push(current[0]);
			for (let i = 0; i < n - 1; i++) {
				const p0 = current[i];
				const p1 = current[i + 1];

				const q: Point2D = [0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]];
				const r: Point2D = [0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]];
				next.push(q, r);
			}
			next.push(current[n - 1]);
		}
		current = next;
	}

	return current;
}

/**
 * Computes outward normals and signed turning angles for a polyline.
 * Outward normal points downhill towards lower elevation / water.
 */
export function buildContourPoints(
	polyline: Point2D[],
	isClosed: boolean,
	sdf?: SignedDistanceField
): ContourPoint[] {
	const n = polyline.length;
	if (n < 2) return [];

	const result: ContourPoint[] = [];

	for (let i = 0; i < n; i++) {
		const [x, z] = polyline[i];

		// Tangent vector
		let tx = 0;
		let tz = 0;
		if (isClosed) {
			const prev = polyline[(i - 1 + n) % n];
			const next = polyline[(i + 1) % n];
			tx = next[0] - prev[0];
			tz = next[1] - prev[1];
		} else {
			if (i === 0) {
				tx = polyline[1][0] - polyline[0][0];
				tz = polyline[1][1] - polyline[0][1];
			} else if (i === n - 1) {
				tx = polyline[n - 1][0] - polyline[n - 2][0];
				tz = polyline[n - 1][1] - polyline[n - 2][1];
			} else {
				tx = polyline[i + 1][0] - polyline[i - 1][0];
				tz = polyline[i + 1][1] - polyline[i - 1][1];
			}
		}

		const [tHatX, tHatZ] = normalize2D(tx, tz);
		// Candidate normal perpendicular to tangent: (-tHatZ, tHatX)
		let nx = -tHatZ;
		let nz = tHatX;

		// Verify outward direction: the outward normal should point towards lower SDF (towards water)
		if (sdf) {
			const dCenter = sdf.getSignedDistance(x, z);
			const probeDist = 1.0;
			const dProbe = sdf.getSignedDistance(x + nx * probeDist, z + nz * probeDist);
			if (dProbe > dCenter) {
				// Points uphill/inward! Flip to point outward/downhill
				nx = -nx;
				nz = -nz;
			}
		}

		// Turning angle between incoming segment and outgoing segment
		let angle = 0;
		if (isClosed || (i > 0 && i < n - 1)) {
			const prevIdx = (i - 1 + n) % n;
			const nextIdx = (i + 1) % n;
			const inX = x - polyline[prevIdx][0];
			const inZ = z - polyline[prevIdx][1];
			const outX = polyline[nextIdx][0] - x;
			const outZ = polyline[nextIdx][1] - z;

			const [inHatX, inHatZ] = normalize2D(inX, inZ);
			const [outHatX, outHatZ] = normalize2D(outX, outZ);

			const dot = inHatX * outHatX + inHatZ * outHatZ;
			const cross = inHatX * outHatZ - inHatZ * outHatX;
			angle = Math.atan2(cross, Math.max(-1.0, Math.min(1.0, dot)));
		}

		result.push({ x, z, nx, nz, angle });
	}

	return result;
}

/**
 * Extracts 2D iso-elevation contours from an elevation raster using Marching Squares.
 */
export function extractElevationContours(
	grid: GridRaster,
	targetElevation: number,
	minSdfMargin: number = -3.0,
	sdf?: SignedDistanceField
): StrataContour[] {
	const res = grid.resolution;
	const d = grid.cellSize;
	const minX = grid.minX;
	const minZ = grid.minZ;
	const elev = grid.elevations;

	// Edge segment storage: key = `${x0.toFixed(2)}_${z0.toFixed(2)}`
	interface Segment {
		p0: Point2D;
		p1: Point2D;
	}
	const segments: Segment[] = [];

	for (let j = 0; j < res - 1; j++) {
		const z0 = minZ + j * d;
		const z1 = z0 + d;

		for (let i = 0; i < res - 1; i++) {
			const x0 = minX + i * d;
			const x1 = x0 + d;

			const v0 = elev[j * res + i]; // bottom-left (x0, z0)
			const v1 = elev[j * res + (i + 1)]; // bottom-right (x1, z0)
			const v2 = elev[(j + 1) * res + (i + 1)]; // top-right (x1, z1)
			const v3 = elev[(j + 1) * res + i]; // top-left (x0, z1)

			let cellCase = 0;
			if (v0 >= targetElevation) cellCase |= 1;
			if (v1 >= targetElevation) cellCase |= 2;
			if (v2 >= targetElevation) cellCase |= 4;
			if (v3 >= targetElevation) cellCase |= 8;

			if (cellCase === 0 || cellCase === 15) continue;

			// Linear interpolation along edges
			const lerp = (a: number, b: number, valA: number, valB: number) => {
				const denom = valB - valA;
				if (Math.abs(denom) < 1e-6) return 0.5 * (a + b);
				const t = (targetElevation - valA) / denom;
				return a + Math.max(0.0, Math.min(1.0, t)) * (b - a);
			};

			const bPt: Point2D = [lerp(x0, x1, v0, v1), z0]; // Bottom edge (0->1)
			const rPt: Point2D = [x1, lerp(z0, z1, v1, v2)]; // Right edge (1->2)
			const tPt: Point2D = [lerp(x0, x1, v3, v2), z1]; // Top edge (3->2)
			const lPt: Point2D = [x0, lerp(z0, z1, v0, v3)]; // Left edge (0->3)

			switch (cellCase) {
				case 1:
				case 14:
					segments.push({ p0: lPt, p1: bPt });
					break;
				case 2:
				case 13:
					segments.push({ p0: bPt, p1: rPt });
					break;
				case 3:
				case 12:
					segments.push({ p0: lPt, p1: rPt });
					break;
				case 4:
				case 11:
					segments.push({ p0: rPt, p1: tPt });
					break;
				case 5:
					segments.push({ p0: lPt, p1: tPt });
					segments.push({ p0: bPt, p1: rPt });
					break;
				case 6:
				case 9:
					segments.push({ p0: bPt, p1: tPt });
					break;
				case 7:
				case 8:
					segments.push({ p0: lPt, p1: tPt });
					break;
				case 10:
					segments.push({ p0: lPt, p1: bPt });
					segments.push({ p0: tPt, p1: rPt });
					break;
			}
		}
	}

	if (segments.length === 0) return [];

	// Connect segments into continuous polylines
	const polylines: Point2D[][] = [];
	const visited = new Uint8Array(segments.length);
	const snapDist = d * 0.75;

	for (let s = 0; s < segments.length; s++) {
		if (visited[s]) continue;
		visited[s] = 1;

		const currentChain: Point2D[] = [segments[s].p0, segments[s].p1];
		let extended = true;

		while (extended) {
			extended = false;
			const head = currentChain[0];
			const tail = currentChain[currentChain.length - 1];

			for (let k = 0; k < segments.length; k++) {
				if (visited[k]) continue;

				const { p0, p1 } = segments[k];

				// Check tail connection
				if (Math.hypot(tail[0] - p0[0], tail[1] - p0[1]) < snapDist) {
					currentChain.push(p1);
					visited[k] = 1;
					extended = true;
					break;
				} else if (Math.hypot(tail[0] - p1[0], tail[1] - p1[1]) < snapDist) {
					currentChain.push(p0);
					visited[k] = 1;
					extended = true;
					break;
				}
				// Check head connection
				else if (Math.hypot(head[0] - p1[0], head[1] - p1[1]) < snapDist) {
					currentChain.unshift(p0);
					visited[k] = 1;
					extended = true;
					break;
				} else if (Math.hypot(head[0] - p0[0], head[1] - p0[1]) < snapDist) {
					currentChain.unshift(p1);
					visited[k] = 1;
					extended = true;
					break;
				}
			}
		}

		// Filter out tiny noise loops (less than 4 vertices or 8m perimeter)
		if (currentChain.length >= 4) {
			let len = 0;
			for (let i = 0; i < currentChain.length - 1; i++) {
				len += Math.hypot(
					currentChain[i + 1][0] - currentChain[i][0],
					currentChain[i + 1][1] - currentChain[i][1]
				);
			}
			if (len >= 8.0) {
				polylines.push(currentChain);
			}
		}
	}

	// Post-process polylines: check closure, clip by minSdfMargin, smooth with Chaikin
	const contours: StrataContour[] = [];

	for (const rawPoly of polylines) {
		const isClosed =
			Math.hypot(
				rawPoly[0][0] - rawPoly[rawPoly.length - 1][0],
				rawPoly[0][1] - rawPoly[rawPoly.length - 1][1]
			) < snapDist * 2.0;

		// Filter points by minSdfMargin
		let filtered: Point2D[] = rawPoly;
		if (sdf) {
			filtered = rawPoly.filter((pt) => sdf.getSignedDistance(pt[0], pt[1]) >= minSdfMargin);
			if (filtered.length < 3) continue;
		}

		// Smooth polyline
		const smoothed = smoothPolyline(filtered, 2, isClosed);
		const points = buildContourPoints(smoothed, isClosed, sdf);

		let totalLength = 0;
		const m = points.length;
		for (let i = 0; i < (isClosed ? m : m - 1); i++) {
			const p0 = points[i];
			const p1 = points[(i + 1) % m];
			totalLength += Math.hypot(p1.x - p0.x, p1.z - p0.z);
		}

		contours.push({
			tierIndex: 0,
			rawElevation: targetElevation,
			points,
			totalLength,
			isClosed
		});
	}

	return contours;
}
