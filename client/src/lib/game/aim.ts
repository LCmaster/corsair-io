import { normalizeAngle } from './math';

export interface Vec2D {
	x: number;
	z: number;
}

export interface Vec3D {
	x: number;
	y: number;
	z: number;
}

export interface Ray3D {
	origin: Vec3D;
	direction: Vec3D;
}

export interface AimResult {
	aimYaw: number;
	aimPitchDist: number;
	waterHitPoint: Vec2D;
}

/**
 * Intersects a 3D camera ray with the horizontal water surface (Y = 0)
 * and computes relative aim heading (yaw) and clamped horizontal distance
 * from the ship's current position.
 */
export function calculateAimFromRay(shipPos: Vec2D, ray: Ray3D, maxRange: number): AimResult {
	const eps = 1e-5;

	// Check if ray is pointing downward toward the water
	if (ray.direction.y < -eps) {
		const t = -ray.origin.y / ray.direction.y;
		if (t >= 0) {
			const hitX = ray.origin.x + ray.direction.x * t;
			const hitZ = ray.origin.z + ray.direction.z * t;

			const dx = hitX - shipPos.x;
			const dz = hitZ - shipPos.z;
			const dist = Math.hypot(dx, dz);
			const clampedDist = Math.min(dist, maxRange);
			const yaw = normalizeAngle(Math.atan2(dx, dz));

			return {
				aimYaw: yaw,
				aimPitchDist: clampedDist,
				waterHitPoint: { x: hitX, z: hitZ }
			};
		}
	}

	// Skyward or parallel ray fallback: project forward along horizontal ray heading
	const horizDist = Math.hypot(ray.direction.x, ray.direction.z);
	let yaw = 0;
	if (horizDist > eps) {
		yaw = normalizeAngle(Math.atan2(ray.direction.x, ray.direction.z));
	}

	const fallbackHitX = shipPos.x + Math.sin(yaw) * maxRange;
	const fallbackHitZ = shipPos.z + Math.cos(yaw) * maxRange;

	return {
		aimYaw: yaw,
		aimPitchDist: maxRange,
		waterHitPoint: { x: fallbackHitX, z: fallbackHitZ }
	};
}
