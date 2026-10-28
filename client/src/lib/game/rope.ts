export interface Vec3D {
	x: number;
	y: number;
	z: number;
}

/**
 * Generates an array of 3D points forming a sagging catenary rope between two endpoints.
 * @param start Origin point (e.g. ship harpoon mount)
 * @param end Destination point (e.g. hooked crate or water surface)
 * @param segments Number of subdivisions
 * @param sag Vertical downward droop amount in units
 */
export function generateRopePoints(start: Vec3D, end: Vec3D, segments = 12, sag = 1.5): Vec3D[] {
	const points: Vec3D[] = [];

	for (let i = 0; i <= segments; i++) {
		const t = i / segments;
		const x = start.x + (end.x - start.x) * t;
		const z = start.z + (end.z - start.z) * t;

		// Linear vertical interpolation with downward parabolic sag: 4 * sag * t * (1 - t)
		const linearY = start.y + (end.y - start.y) * t;
		const y = linearY - 4 * sag * t * (1 - t);

		points.push({ x, y, z });
	}

	return points;
}

export const HookConstants = {
	MaxRange: 180,
	ReelDurationMs: 500,
	CooldownMs: 3000
} as const;
