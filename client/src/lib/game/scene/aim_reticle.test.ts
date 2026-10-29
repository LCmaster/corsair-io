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
});

