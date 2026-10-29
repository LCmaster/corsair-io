import { describe, expect, it } from 'vitest';
import {
	worldToScene,
	sceneToWorld,
	headingToSceneYaw,
	sceneYawToHeading
} from './coords';

describe('Coordinate Transformation (Canonical World <-> Three.js Scene)', () => {
	it('maps world coordinates to scene coordinates with negated Z', () => {
		const scene = worldToScene(200, 500);
		expect(scene.x).toBe(200);
		expect(scene.z).toBe(-500);
	});

	it('inverts scene coordinates back to canonical world coordinates', () => {
		const world = sceneToWorld(200, -500);
		expect(world.x).toBe(200);
		expect(world.z).toBe(500);
	});

	it('converts North heading (0) to scene yaw 0 (pointing -Z)', () => {
		const yaw = headingToSceneYaw(0);
		expect(yaw).toBe(0);
		expect(sceneYawToHeading(yaw)).toBe(0);
	});

	it('converts Starboard/East heading (+pi/2) to scene yaw -pi/2 (pointing +X)', () => {
		const yaw = headingToSceneYaw(Math.PI / 2);
		expect(yaw).toBeCloseTo(-Math.PI / 2, 5);
		expect(sceneYawToHeading(yaw)).toBeCloseTo(Math.PI / 2, 5);
	});

	it('converts Port/West heading (-pi/2) to scene yaw +pi/2 (pointing -X)', () => {
		const yaw = headingToSceneYaw(-Math.PI / 2);
		expect(yaw).toBeCloseTo(Math.PI / 2, 5);
		expect(sceneYawToHeading(yaw)).toBeCloseTo(-Math.PI / 2, 5);
	});

	it('converts South heading (pi) to scene yaw pi (pointing +Z)', () => {
		const yaw = headingToSceneYaw(Math.PI);
		expect(Math.abs(yaw)).toBeCloseTo(Math.PI, 5);
		expect(Math.abs(sceneYawToHeading(yaw))).toBeCloseTo(Math.PI, 5);
	});
});
