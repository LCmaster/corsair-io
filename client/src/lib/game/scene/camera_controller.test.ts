import { describe, it, expect, beforeEach } from 'vitest';
import { CameraController } from './CameraController';

describe('CameraController', () => {
	let controller: CameraController;

	beforeEach(() => {
		controller = new CameraController();
	});

	it('defaults to tactical mode with expected initial dimensions', () => {
		expect(controller.getMode()).toBe('tactical');
		expect(controller.getTargetDistance()).toBe(95);
		expect(controller.getTargetHeight()).toBe(80);
		expect(controller.getTargetFov()).toBe(50);
	});

	it('toggles mode between tactical and chase correctly', () => {
		const newMode = controller.toggleMode();
		expect(newMode).toBe('chase');
		expect(controller.getMode()).toBe('chase');
		expect(controller.getTargetDistance()).toBe(24);
		expect(controller.getTargetHeight()).toBe(7.5);
		expect(controller.getTargetFov()).toBe(65);

		const backMode = controller.toggleMode();
		expect(backMode).toBe('tactical');
		expect(controller.getMode()).toBe('tactical');
		expect(controller.getTargetDistance()).toBe(95);
		expect(controller.getTargetHeight()).toBe(80);
		expect(controller.getTargetFov()).toBe(50);
	});

	it('clamps zoom distance within mode min/max limits', () => {
		controller.setMode('chase'); // min: 16, max: 45
		controller.zoom(-50);
		expect(controller.getTargetDistance()).toBe(16);

		controller.zoom(100);
		expect(controller.getTargetDistance()).toBe(45);

		controller.setMode('tactical'); // min: 55, max: 145
		controller.zoom(-100);
		expect(controller.getTargetDistance()).toBe(55);

		controller.zoom(200);
		expect(controller.getTargetDistance()).toBe(145);
	});

	it('updates camera orbit yaw delta and normalizes angle', () => {
		expect(controller.getYawOffset()).toBe(0);
		controller.addOrbitYaw(Math.PI / 2);
		expect(controller.getYawOffset()).toBeCloseTo(Math.PI / 2, 5);

		controller.addOrbitYaw(2 * Math.PI);
		expect(controller.getYawOffset()).toBeCloseTo(Math.PI / 2, 5);

		controller.resetOrbit();
		expect(controller.getYawOffset()).toBe(0);
	});

	it('reacts to pointer screen position horizontally while locking pitch in chase mode', () => {
		controller.setMode('chase');

		// Center of screen (normX = 0, normY = 0)
		controller.setPointerScreenPosition(0, 0);
		expect(controller.getPointerOffsetYaw()).toBeCloseTo(0);
		expect(controller.getTargetOrbitPitch()).toBeCloseTo(0.38, 2);

		// Mouse to the right (+1.0)
		controller.setPointerScreenPosition(1.0, 0);
		expect(controller.getPointerOffsetYaw()).toBeCloseTo(-Math.PI, 4);
		expect(controller.getTargetOrbitPitch()).toBeCloseTo(0.38, 2);

		// Mouse to the left (-1.0)
		controller.setPointerScreenPosition(-1.0, 0);
		expect(controller.getPointerOffsetYaw()).toBeCloseTo(Math.PI, 4);
		expect(controller.getTargetOrbitPitch()).toBeCloseTo(0.38, 2);

		// Vertical movements do not alter pitch in chase mode (pure horizontal orbit)
		controller.setPointerScreenPosition(0, 1.0);
		expect(controller.getTargetOrbitPitch()).toBeCloseTo(0.38, 2);

		controller.setPointerScreenPosition(0, -1.0);
		expect(controller.getTargetOrbitPitch()).toBeCloseTo(0.38, 2);
	});

	it('calculates spherical orbit offsets with pitch clamping', () => {
		controller.setMode('chase');
		controller.setTargetOrbitYaw(Math.PI / 2);
		controller.setPointerScreenPosition(0, 0);

		// Update to converge
		for (let i = 0; i < 40; i++) controller.update(0.1);

		const offset = controller.getSphericalOffset();
		expect(offset.x).toBeGreaterThan(15);
		expect(offset.z).toBeCloseTo(0, 1);
		expect(offset.y).toBeGreaterThan(5);
	});

	it('smoothly steps position toward target', () => {
		controller.setMode('chase');
		expect(controller.getCurrentDistance()).toBe(95);

		controller.update(0.1);
		expect(controller.getCurrentDistance()).toBeLessThan(95);
		expect(controller.getCurrentDistance()).toBeGreaterThan(24);

		// Step long enough to converge
		for (let i = 0; i < 50; i++) {
			controller.update(0.1);
		}
		expect(controller.getCurrentDistance()).toBeCloseTo(24, 1);
		expect(controller.getCurrentHeight()).toBeCloseTo(7.5, 1);
		expect(controller.getCurrentFov()).toBeCloseTo(65, 1);
	});

	it('supports immediate snapOrbit to align angles on mode change', () => {
		controller.setMode('chase');
		controller.setTargetOrbitYaw(1.23);
		controller.setPointerScreenPosition(0, 0.5);

		expect(controller.getCurrentOrbitYaw()).not.toBeCloseTo(1.23);
		controller.snapOrbit();
		expect(controller.getCurrentOrbitYaw()).toBeCloseTo(1.23, 4);
		expect(controller.getCurrentOrbitPitch()).toBeCloseTo(controller.getTargetOrbitPitch(), 4);
	});

	it('rotates orbit angles smoothly with realistic frame delta time (16ms)', () => {
		controller.setMode('chase');
		controller.setTargetOrbitYaw(Math.PI / 4);
		const initialYaw = controller.getCurrentOrbitYaw();

		// Simulate 1 frame at 60 FPS (~0.016s)
		controller.update(0.016);
		const delta1 = Math.abs(controller.getCurrentOrbitYaw() - initialYaw);
		expect(delta1).toBeGreaterThan(0.05); // visibly moves within 1 frame

		// Simulate 15 frames (~0.25s)
		for (let i = 0; i < 15; i++) {
			controller.update(0.016);
		}
		expect(controller.getCurrentOrbitYaw()).toBeCloseTo(Math.PI / 4, 1);
	});
});
