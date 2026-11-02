import type { Bounds2D } from '../../core/types';

export type FalloffType = 'smooth' | 'smoother' | 'linear' | 'gaussian' | 'sharp';

/**
 * Standard cubic smoothstep: 3x^2 - 2x^3
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
	return t * t * (3.0 - 2.0 * t);
}

/**
 * Ken Perlin's quintic smootherstep: 6x^5 - 15x^4 + 10x^3
 */
export function smootherstep(edge0: number, edge1: number, x: number): number {
	const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
	return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

/**
 * Applies a normalized falloff curve to a distance ratio u in [0, 1] (0 = center, 1 = edge).
 * Returns weight in [0, 1] where 1 is center and 0 is edge.
 */
export function evaluateFalloff(u: number, type: FalloffType = 'smooth'): number {
	if (u >= 1.0) return 0.0;
	if (u <= 0.0) return 1.0;

	switch (type) {
		case 'linear':
			return 1.0 - u;
		case 'smooth':
			return 1.0 - smoothstep(0, 1, u);
		case 'smoother':
			return 1.0 - smootherstep(0, 1, u);
		case 'gaussian': {
			// e^(-3.5 * u^2) ensures value drops below 0.03 at u=1
			const factor = Math.exp(-3.5 * u * u);
			return (factor - 0.03) / 0.97;
		}
		case 'sharp': {
			// Sharp summit, steep falloff
			return Math.pow(1.0 - u, 2.5);
		}
		default:
			return 1.0 - smoothstep(0, 1, u);
	}
}

/**
 * Common interface for all visual terrain primitives.
 */
export interface TerrainPrimitive {
	readonly id: string;
	readonly type: 'peak' | 'ridge' | 'plateau' | 'valley';
	readonly weight: number; // Amplitude / height / depth in meters

	/**
	 * Evaluates visual elevation contribution in meters at local (x, z).
	 */
	evaluate(x: number, z: number): number;

	/**
	 * Bounding box of primitive influence.
	 */
	getBounds(): Bounds2D;

	/**
	 * Maximum influence radius from center.
	 */
	getInfluenceRadius(): number;
}
