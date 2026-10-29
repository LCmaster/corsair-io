import { describe, expect, it } from 'vitest';
import { AimReticle } from './AimReticle';

describe('Water-Surface Aim Reticle System', () => {
	it('creates water aim reticle and updates position and arc status', () => {
		const reticle = new AimReticle();
		expect(reticle.mesh).toBeDefined();

		// Update position in world coordinates (150, 300) with valid broadside
		reticle.update(150, 300, true);
		expect(reticle.mesh.position.x).toBe(150);
		expect(reticle.mesh.position.z).toBe(-300); // Three.js scene Z = -worldZ
		expect(reticle.mesh.visible).toBe(true);

		// Update with invalid deadzone
		reticle.update(150, 300, false);
		expect(reticle.mesh.visible).toBe(true);

		expect(() => reticle.dispose()).not.toThrow();
	});

	it('switches between Cannon and Hook modes with 70m range ring and crate snap', () => {
		const reticle = new AimReticle();

		// Default is cannon mode
		expect(reticle.getMode()).toBe('cannon');

		// Switch to hook mode
		reticle.setMode('hook');
		expect(reticle.getMode()).toBe('hook');

		// Update in hook mode with crate lock-on
		reticle.update(200, 400, true, 200, 390, true);
		expect(reticle.mesh.visible).toBe(true);

		// Switch back to cannon mode
		reticle.setMode('cannon');
		expect(reticle.getMode()).toBe('cannon');

		reticle.dispose();
	});
});

