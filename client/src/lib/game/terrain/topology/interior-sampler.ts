import type { Bounds2D, Point2D, Polygon2D } from '../core/types';
import type { PRNG } from '../core/random';
import type { SignedDistanceField } from '../shape/signed-distance';
import { isPointInPolygon } from '../shape/spatial-index';

export interface InteriorSamplerConfig {
	/**
	 * Minimum distance between interior points in meters (default: 16m)
	 */
	minSpacing?: number;
	/**
	 * Minimum clearance from coastline boundary in meters (default: 8m)
	 */
	coastMargin?: number;
	/**
	 * Target maximum number of interior points
	 */
	maxPoints?: number;
}

/**
 * Generates a deterministic Poisson-disc distribution of interior points
 * strictly within the authoritative polygon domain.
 */
export function sampleInteriorPoints(
	polygon: Polygon2D,
	bounds: Bounds2D,
	sdf: SignedDistanceField,
	prng: PRNG,
	config: InteriorSamplerConfig = {}
): Point2D[] {
	const minSpacing = config.minSpacing ?? 16.0;
	const coastMargin = config.coastMargin ?? 8.0;
	const maxPoints = config.maxPoints ?? 1200;

	const minSpacingSq = minSpacing * minSpacing;
	const cellSize = minSpacing / Math.SQRT2;
	const invCellSize = 1.0 / cellSize;

	const cols = Math.ceil(bounds.width * invCellSize) + 1;
	const rows = Math.ceil(bounds.height * invCellSize) + 1;

	// Flat grid storing index into points array (-1 for empty)
	const grid = new Int32Array(cols * rows);
	grid.fill(-1);

	const points: Point2D[] = [];
	const activeList: number[] = [];

	// 1. Find a valid initial seed point inside the polygon
	let foundStart = false;
	const maxAttempts = 100;
	for (let i = 0; i < maxAttempts; i++) {
		const candidateX = bounds.minX + prng.next() * bounds.width;
		const candidateZ = bounds.minZ + prng.next() * bounds.height;

		if (
			isPointInPolygon(candidateX, candidateZ, polygon) &&
			sdf.getSignedDistance(candidateX, candidateZ) >= coastMargin
		) {
			const idx = points.length;
			points.push([candidateX, candidateZ]);
			activeList.push(idx);

			const col = Math.floor((candidateX - bounds.minX) * invCellSize);
			const row = Math.floor((candidateZ - bounds.minZ) * invCellSize);
			if (col >= 0 && col < cols && row >= 0 && row < rows) {
				grid[row * cols + col] = idx;
			}
			foundStart = true;
			break;
		}
	}

	if (!foundStart) {
		return [];
	}

	// 2. Bridson's Poisson-disc expansion
	const k = 24; // Candidates per active sample

	while (activeList.length > 0 && points.length < maxPoints) {
		const randActiveIdx = prng.nextInt(0, activeList.length - 1);
		const pointIdx = activeList[randActiveIdx];
		const basePt = points[pointIdx];
		let foundCandidate = false;

		for (let attempt = 0; attempt < k; attempt++) {
			const angle = prng.next() * Math.PI * 2;
			const radius = minSpacing * (1.0 + prng.next()); // r in [minSpacing, 2*minSpacing)

			const candidateX = basePt[0] + Math.cos(angle) * radius;
			const candidateZ = basePt[1] + Math.sin(angle) * radius;

			// Quick bounds check
			if (
				candidateX < bounds.minX ||
				candidateX > bounds.maxX ||
				candidateZ < bounds.minZ ||
				candidateZ > bounds.maxZ
			) {
				continue;
			}

			// Coast clearance & polygon containment
			if (
				!isPointInPolygon(candidateX, candidateZ, polygon) ||
				sdf.getSignedDistance(candidateX, candidateZ) < coastMargin
			) {
				continue;
			}

			// Grid proximity check
			const col = Math.floor((candidateX - bounds.minX) * invCellSize);
			const row = Math.floor((candidateZ - bounds.minZ) * invCellSize);

			let tooClose = false;
			const minC = Math.max(0, col - 2);
			const maxC = Math.min(cols - 1, col + 2);
			const minR = Math.max(0, row - 2);
			const maxR = Math.min(rows - 1, row + 2);

			for (let r = minR; r <= maxR; r++) {
				for (let c = minC; c <= maxC; c++) {
					const neighborIdx = grid[r * cols + c];
					if (neighborIdx !== -1) {
						const nPt = points[neighborIdx];
						const dx = candidateX - nPt[0];
						const dz = candidateZ - nPt[1];
						if (dx * dx + dz * dz < minSpacingSq) {
							tooClose = true;
							break;
						}
					}
				}
				if (tooClose) break;
			}

			if (!tooClose) {
				const newIdx = points.length;
				points.push([candidateX, candidateZ]);
				activeList.push(newIdx);
				grid[row * cols + col] = newIdx;
				foundCandidate = true;
				break;
			}
		}

		if (!foundCandidate) {
			// Remove from active list
			activeList[randActiveIdx] = activeList[activeList.length - 1];
			activeList.pop();
		}
	}

	return points;
}
