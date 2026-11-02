import type { Bounds2D, Point2D, Polygon2D } from '../core/types';
import { computeBounds } from './polygon-validation';

/**
 * Tests if point (px, pz) lies strictly inside or on the boundary of a 2D polygon
 * using the Jordan curve theorem ray-casting algorithm.
 */
export function isPointInPolygon(px: number, pz: number, polygon: Polygon2D): boolean {
	let inside = false;
	const n = polygon.length;
	for (let i = 0, j = n - 1; i < n; j = i++) {
		const xi = polygon[i][0];
		const zi = polygon[i][1];
		const xj = polygon[j][0];
		const zj = polygon[j][1];

		// Check if point is exactly on the edge
		if (isPointOnSegment(px, pz, xi, zi, xj, zj)) {
			return true;
		}

		const intersect =
			zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi;
		if (intersect) {
			inside = !inside;
		}
	}
	return inside;
}

/**
 * Tests if point (px, pz) is within epsilon of segment (x1, z1)-(x2, z2).
 */
export function isPointOnSegment(
	px: number,
	pz: number,
	x1: number,
	z1: number,
	x2: number,
	z2: number,
	epsilon = 1e-4
): boolean {
	const dx = x2 - x1;
	const dz = z2 - z1;
	const lenSq = dx * dx + dz * dz;
	if (lenSq < 1e-8) {
		return Math.hypot(px - x1, pz - z1) <= epsilon;
	}

	const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
	const projX = x1 + t * dx;
	const projZ = z1 + t * dz;
	return Math.hypot(px - projX, pz - projZ) <= epsilon;
}

/**
 * Computes minimum distance from point (px, pz) to line segment (x1, z1)-(x2, z2),
 * and returns the closest point coordinates.
 */
export function pointToSegmentDistance(
	px: number,
	pz: number,
	x1: number,
	z1: number,
	x2: number,
	z2: number
): { distance: number; closestX: number; closestZ: number; t: number } {
	const dx = x2 - x1;
	const dz = z2 - z1;
	const lenSq = dx * dx + dz * dz;

	if (lenSq < 1e-8) {
		const dist = Math.hypot(px - x1, pz - z1);
		return { distance: dist, closestX: x1, closestZ: z1, t: 0 };
	}

	const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
	const closestX = x1 + t * dx;
	const closestZ = z1 + t * dz;
	const distance = Math.hypot(px - closestX, pz - closestZ);

	return { distance, closestX, closestZ, t };
}

/**
 * 2D Uniform Spatial Grid for accelerating segment and distance queries.
 */
export class SpatialSegmentGrid {
	private cellSize: number;
	private invCellSize: number;
	private bounds: Bounds2D;
	private grid: Map<number, number[]>; // key -> array of segment indices
	private segments: [number, number, number, number][]; // [x1, z1, x2, z2]
	private cols: number;
	private rows: number;

	constructor(polygon: Polygon2D, targetCellSize = 25.0) {
		this.bounds = computeBounds(polygon);
		this.cellSize = Math.max(10.0, targetCellSize);
		this.invCellSize = 1.0 / this.cellSize;

		this.cols = Math.ceil((this.bounds.maxX - this.bounds.minX) * this.invCellSize) + 1;
		this.rows = Math.ceil((this.bounds.maxZ - this.bounds.minZ) * this.invCellSize) + 1;

		this.grid = new Map();
		this.segments = [];

		const n = polygon.length;
		for (let i = 0; i < n; i++) {
			const [x1, z1] = polygon[i];
			const [x2, z2] = polygon[(i + 1) % n];
			this.segments.push([x1, z1, x2, z2]);
			this.insertSegment(i, x1, z1, x2, z2);
		}
	}

	private hash(col: number, row: number): number {
		return row * this.cols + col;
	}

	private insertSegment(segIdx: number, x1: number, z1: number, x2: number, z2: number): void {
		const minCol = Math.max(0, Math.floor((Math.min(x1, x2) - this.bounds.minX) * this.invCellSize));
		const maxCol = Math.min(this.cols - 1, Math.floor((Math.max(x1, x2) - this.bounds.minX) * this.invCellSize));
		const minRow = Math.max(0, Math.floor((Math.min(z1, z2) - this.bounds.minZ) * this.invCellSize));
		const maxRow = Math.min(this.rows - 1, Math.floor((Math.max(z1, z2) - this.bounds.minZ) * this.invCellSize));

		for (let r = minRow; r <= maxRow; r++) {
			for (let c = minCol; c <= maxCol; c++) {
				const key = this.hash(c, r);
				let list = this.grid.get(key);
				if (!list) {
					list = [];
					this.grid.set(key, list);
				}
				list.push(segIdx);
			}
		}
	}

	/**
	 * Queries the closest boundary segment and returns minimum distance to polygon outline.
	 */
	public findClosestBoundaryPoint(px: number, pz: number): {
		distance: number;
		closestX: number;
		closestZ: number;
		segmentIndex: number;
	} {
		let minDist = Infinity;
		let bestX = px;
		let bestZ = pz;
		let bestSeg = -1;

		// 1. Check local cell first
		const col = Math.floor((px - this.bounds.minX) * this.invCellSize);
		const row = Math.floor((pz - this.bounds.minZ) * this.invCellSize);

		const checked = new Set<number>();

		// Radial search outward in grid rings until minDist <= current radius
		let searchRadius = 0;
		const maxSearchR = Math.max(this.cols, this.rows);

		while (searchRadius <= maxSearchR && (minDist === Infinity || minDist > searchRadius * this.cellSize)) {
			const minC = Math.max(0, col - searchRadius);
			const maxC = Math.min(this.cols - 1, col + searchRadius);
			const minR = Math.max(0, row - searchRadius);
			const maxR = Math.min(this.rows - 1, row + searchRadius);

			for (let r = minR; r <= maxR; r++) {
				for (let c = minC; c <= maxC; c++) {
					// Only visit the boundary perimeter of the search box
					if (searchRadius > 0 && r > minR && r < maxR && c > minC && c < maxC) {
						continue;
					}
					const key = this.hash(c, r);
					const list = this.grid.get(key);
					if (list) {
						for (let i = 0; i < list.length; i++) {
							const segIdx = list[i];
							if (checked.has(segIdx)) continue;
							checked.add(segIdx);

							const [x1, z1, x2, z2] = this.segments[segIdx];
							const res = pointToSegmentDistance(px, pz, x1, z1, x2, z2);
							if (res.distance < minDist) {
								minDist = res.distance;
								bestX = res.closestX;
								bestZ = res.closestZ;
								bestSeg = segIdx;
							}
						}
					}
				}
			}
			searchRadius++;
		}

		// Fallback exhaustive if no segment found in local radius
		if (minDist === Infinity) {
			for (let i = 0; i < this.segments.length; i++) {
				const [x1, z1, x2, z2] = this.segments[i];
				const res = pointToSegmentDistance(px, pz, x1, z1, x2, z2);
				if (res.distance < minDist) {
					minDist = res.distance;
					bestX = res.closestX;
					bestZ = res.closestZ;
					bestSeg = i;
				}
			}
		}

		return {
			distance: minDist,
			closestX: bestX,
			closestZ: bestZ,
			segmentIndex: bestSeg
		};
	}
}
