import type { Polygon2D } from '../core/types';
import { isPointInPolygon, SpatialSegmentGrid } from './spatial-index';

export interface SignedDistanceQuery {
	/**
	 * Signed distance in meters: positive inside island, zero on coastline, negative outside.
	 */
	distance: number;
	closestX: number;
	closestZ: number;
	isInside: boolean;
	segmentIndex: number;
}

/**
 * 2D Signed Distance Field (SDF) evaluator backed by SpatialSegmentGrid.
 */
export class SignedDistanceField {
	private polygon: Polygon2D;
	private spatialGrid: SpatialSegmentGrid;

	constructor(polygon: Polygon2D, targetCellSize = 25.0) {
		this.polygon = polygon;
		this.spatialGrid = new SpatialSegmentGrid(polygon, targetCellSize);
	}

	/**
	 * Evaluates exact signed distance at local coordinates (px, pz).
	 * Positive inside land, zero on coastline, negative outside ocean.
	 */
	public query(px: number, pz: number): SignedDistanceQuery {
		const res = this.spatialGrid.findClosestBoundaryPoint(px, pz);
		const inside = isPointInPolygon(px, pz, this.polygon);

		return {
			distance: inside ? res.distance : -res.distance,
			closestX: res.closestX,
			closestZ: res.closestZ,
			isInside: inside,
			segmentIndex: res.segmentIndex
		};
	}

	/**
	 * Fast distance query returning only signed float.
	 */
	public getSignedDistance(px: number, pz: number): number {
		const res = this.spatialGrid.findClosestBoundaryPoint(px, pz);
		const inside = isPointInPolygon(px, pz, this.polygon);
		return inside ? res.distance : -res.distance;
	}

	/**
	 * Computes inward unit normal from the closest boundary segment.
	 */
	public getInwardNormal(segmentIndex: number): [number, number] {
		const n = this.polygon.length;
		if (segmentIndex < 0 || segmentIndex >= n) {
			return [0, 1];
		}
		const [x1, z1] = this.polygon[segmentIndex];
		const [x2, z2] = this.polygon[(segmentIndex + 1) % n];

		// Tangent along CCW boundary: (dx, dz)
		const dx = x2 - x1;
		const dz = z2 - z1;
		const len = Math.hypot(dx, dz);
		if (len < 1e-6) return [0, 1];

		// For CCW polygon, inward normal is 90 deg counter-clockwise: (-dz, dx)
		return [-dz / len, dx / len];
	}
}
