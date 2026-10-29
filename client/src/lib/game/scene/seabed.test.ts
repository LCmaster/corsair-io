import { describe, it, expect } from 'vitest';
import { SeabedMesh } from './SeabedMesh';

describe('SeabedMesh', () => {
	it('creates seabed ground mesh with geometry and material', () => {
		const seabed = new SeabedMesh(6000, 100);
		expect(seabed.mesh).toBeDefined();
		expect(seabed.mesh.geometry).toBeDefined();
		expect(seabed.mesh.material).toBeDefined();
	});

	it('updates position snapped to grid around camera', () => {
		const seabed = new SeabedMesh(6000, 100);
		seabed.update(155, -235);
		expect(seabed.mesh.position.y).toBe(-6.5);
		expect(Math.abs(seabed.mesh.position.x - 155)).toBeLessThanOrEqual(60);
		expect(Math.abs(seabed.mesh.position.z - -235)).toBeLessThanOrEqual(60);
	});

	it('disposes cleanly without throwing', () => {
		const seabed = new SeabedMesh(1000, 20);
		expect(() => seabed.dispose()).not.toThrow();
	});
});
