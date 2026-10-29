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
		expect(controller.getTargetDistance()).toBe(34);
		expect(controller.getTargetHeight()).toBe(14);
		expect(controller.getTargetFov()).toBe(62);

		const backMode = controller.toggleMode();
		expect(backMode).toBe('tactical');
		expect(controller.getMode()).toBe('tactical');
		expect(controller.getTargetDistance()).toBe(95);
		expect(controller.getTargetHeight()).toBe(80);
		expect(controller.getTargetFov()).toBe(50);
	});

	it('explicitly sets mode', () => {
		controller.setMode('chase');
		expect(controller.getMode()).toBe('chase');
		expect(controller.getTargetDistance()).toBe(34);

		controller.setMode('chase'); // idempotent
		expect(controller.getMode()).toBe('chase');

		controller.setMode('tactical');
		expect(controller.getMode()).toBe('tactical');
	});

	it('clamps zoom distance within mode min/max limits', () => {
		controller.setMode('chase'); // min: 20, max: 55
		controller.zoom(-50);
		expect(controller.getTargetDistance()).toBe(20);

		controller.zoom(100);
		expect(controller.getTargetDistance()).toBe(55);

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

	it('smoothly steps position toward target', () => {
		controller.setMode('chase');
		// Initial distance was 95 (from tactical), target is 34
		expect(controller.getCurrentDistance()).toBe(95);

		controller.update(0.1);
		expect(controller.getCurrentDistance()).toBeLessThan(95);
		expect(controller.getCurrentDistance()).toBeGreaterThan(34);

		// Step long enough to converge
		for (let i = 0; i < 50; i++) {
			controller.update(0.1);
		}
		expect(controller.getCurrentDistance()).toBeCloseTo(34, 1);
		expect(controller.getCurrentHeight()).toBeCloseTo(14, 1);
		expect(controller.getCurrentFov()).toBeCloseTo(62, 1);
	});
});
