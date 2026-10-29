import { describe, expect, it } from 'vitest';
import { calculateAimFromRay, type Ray3D, type Vec2D } from './aim';

describe('Water-Plane Aim Calculation', () => {
	it('calculates aim yaw and distance from camera ray intersecting water (Y=0)', () => {
		// Ship at (0, 0)
		const shipPos: Vec2D = { x: 0, z: 0 };

		// Camera at (0, 10, -20) looking down towards (0, 0, 50)
		// Ray from (0, 10, 0) angled down at 45 degrees towards +Z: (0, -1, 1) normalized
		const ray: Ray3D = {
			origin: { x: 0, y: 10, z: 0 },
			direction: { x: 0, y: -0.7071, z: 0.7071 }
		};

		const aim = calculateAimFromRay(shipPos, ray, 180);

		// Intersection with Y=0 occurs at (0, 0, 10)
		expect(aim.aimPitchDist).toBeCloseTo(10, 1);
		// Heading pointing along +Z is yaw = 0
		expect(aim.aimYaw).toBeCloseTo(0, 1);
	});

	it('clamps aim distance to max weapon range', () => {
		const shipPos: Vec2D = { x: 0, z: 0 };
		// Ray hitting water far away at Z = 500
		const ray: Ray3D = {
			origin: { x: 0, y: 10, z: 0 },
			direction: { x: 0, y: -0.02, z: 0.9998 }
		};

		const aim = calculateAimFromRay(shipPos, ray, 180);
		expect(aim.aimPitchDist).toBe(180); // clamped to 180

		const aim75 = calculateAimFromRay(shipPos, ray, 75);
		expect(aim75.aimPitchDist).toBe(75); // clamped to 75
	});

	it('handles skyward ray gracefully without NaN or Inf', () => {
		const shipPos: Vec2D = { x: 100, z: 100 };
		const skyRay: Ray3D = {
			origin: { x: 100, y: 10, z: 100 },
			direction: { x: 0, y: 0.5, z: 0.5 } // pointing upwards
		};

		const aim = calculateAimFromRay(shipPos, skyRay, 180);
		expect(Number.isFinite(aim.aimYaw)).toBe(true);
		expect(Number.isFinite(aim.aimPitchDist)).toBe(true);
		expect(aim.aimPitchDist).toBeLessThanOrEqual(180);
	});
});
