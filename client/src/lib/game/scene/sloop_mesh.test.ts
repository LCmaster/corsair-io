import { describe, it, expect } from 'vitest';
import { SloopMesh } from './SloopMesh';

describe('SloopMesh', () => {
	it('creates sloop mesh hierarchy with nautical detailing and rigging', () => {
		const sloop = new SloopMesh(true);
		expect(sloop.group).toBeDefined();
		expect(sloop.wake).toBeDefined();
		expect(sloop.bowSpray).toBeDefined();
		expect(sloop.billboard).toBeDefined();

		// Check for presence of hull, sails, mast, rigging, cannons, and lantern
		let foundRigging = false;
		let foundCannons = false;
		let foundLantern = false;

		sloop.group.traverse((child) => {
			if (child.name === 'Rigging') foundRigging = true;
			if (child.name === 'Cannons') foundCannons = true;
			if (child.name === 'SternLantern') foundLantern = true;
		});

		expect(foundRigging).toBe(true);
		expect(foundCannons).toBe(true);
		expect(foundLantern).toBe(true);
	});

	it('updates pose and bow spray without throwing', () => {
		const sloop = new SloopMesh(false);
		expect(() => {
			sloop.updatePose(100, -50, Math.PI / 4, 2.5, 0.5, 18.0, 1.0);
		}).not.toThrow();
	});

	it('adjusts dynamic sail opacity and clamps values between 0.1 and 1.0', () => {
		const sloop = new SloopMesh(true);
		expect(sloop.getSailOpacity()).toBeCloseTo(1.0);

		sloop.setSailOpacity(0.25);
		expect(sloop.getSailOpacity()).toBeCloseTo(0.25);

		sloop.setSailOpacity(0.0); // clamped to 0.1
		expect(sloop.getSailOpacity()).toBeCloseTo(0.1);

		sloop.setSailOpacity(1.5); // clamped to 1.0
		expect(sloop.getSailOpacity()).toBeCloseTo(1.0);
	});

	it('disposes all geometries and materials cleanly', () => {
		const sloop = new SloopMesh(true);
		expect(() => sloop.dispose()).not.toThrow();
	});
});
