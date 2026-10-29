import { describe, it, expect } from 'vitest';
import { SeabedMesh } from './SeabedMesh';

describe('SeabedMesh', () => {
	it('creates seabed ground mesh with geometry and clean bathymetric material', () => {
		const seabed = new SeabedMesh(6000, 100);
		expect(seabed.mesh).toBeDefined();
		expect(seabed.mesh.geometry).toBeDefined();
		expect(seabed.mesh.material).toBeDefined();
		expect(seabed.material.uniforms.uSandColor).toBeDefined();
		expect(seabed.material.uniforms.uDeepSandColor).toBeDefined();
	});

	it('updates position snapped to grid around camera', () => {
		const seabed = new SeabedMesh(6000, 100);
		seabed.update(155, -235);
		expect(seabed.mesh.position.y).toBe(0);
		expect(Math.abs(seabed.mesh.position.x - 155)).toBeLessThanOrEqual(60);
		expect(Math.abs(seabed.mesh.position.z - -235)).toBeLessThanOrEqual(60);
	});

	it('sets bathymetric terrain uniforms for sloping shoals', () => {
		const seabed = new SeabedMesh(6000, 100);
		seabed.setTerrain([{ x: 500, z: 1200, radius: 200 }]);
		expect(seabed.material.uniforms.uTerrainCount.value).toBe(1);
		const posRad = seabed.material.uniforms.uTerrainPosRadius.value;
		expect(posRad[0].x).toBe(500);
		expect(posRad[0].y).toBe(-1200);
		expect(posRad[0].w).toBe(200);
		seabed.dispose();
	});

	it('disposes cleanly without throwing', () => {
		const seabed = new SeabedMesh(1000, 20);
		expect(() => seabed.dispose()).not.toThrow();
	});
});
