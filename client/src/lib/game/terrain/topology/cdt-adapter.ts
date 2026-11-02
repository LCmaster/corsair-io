import cdt2d from 'cdt2d';
import type { Point2D } from '../core/types';

export interface CDTOptions {
	delaunay?: boolean;
	interior?: boolean;
	exterior?: boolean;
}

export type CDTEdge = [number, number];
export type CDTTriangle = [number, number, number];

/**
 * Adapter wrapping the cdt2d Constrained Delaunay Triangulation engine.
 * Computes 2D CDT with edge constraints and robust orientation predicates.
 */
export class CDTAdapter {
	/**
	 * Triangulates a set of 2D points with optional constraint edges.
	 *
	 * @param points Array of [x, z] coordinates.
	 * @param edges Array of index pairs [i, j] representing constraint edges.
	 * @param options Triangulation options (default: { delaunay: true, interior: true, exterior: false }).
	 * @returns Array of triangle index triplets [i0, i1, i2].
	 */
	public static triangulate(
		points: Point2D[],
		edges: CDTEdge[] = [],
		options: CDTOptions = { delaunay: true, interior: true, exterior: false }
	): CDTTriangle[] {
		if (points.length < 3) return [];

		// cdt2d expects array of [x, y] coordinates
		const rawTriangles = cdt2d(points as [number, number][], edges as [number, number][], {
			delaunay: options.delaunay ?? true,
			interior: options.interior ?? true,
			exterior: options.exterior ?? false
		}) as [number, number, number][];

		return rawTriangles;
	}
}
