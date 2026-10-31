import { describe, expect, it } from 'vitest';
import { Ocean, sampleWaveHeight } from './Ocean';

describe('Tropical Ocean System', () => {
	it('samples wave height and normal consistently', () => {
		const sample1 = sampleWaveHeight(100, 200, 1.0);
		expect(Number.isFinite(sample1.y)).toBe(true);
		expect(sample1.normal.length()).toBeCloseTo(1.0, 3);

		// Time progression alters wave height
		const sample2 = sampleWaveHeight(100, 200, 2.5);
		expect(sample1.y).not.toBe(sample2.y);
	});

	it('initializes tropical ocean shader with high-poly radial geometry and terrain uniforms', () => {
		const ocean = new Ocean(4000, 100);

		expect(ocean.material.uniforms.uTerrainCount).toBeDefined();
		expect(ocean.material.uniforms.uTerrainPosRadius).toBeDefined();
		expect(ocean.material.uniforms.uDeepColor).toBeDefined();
		expect(ocean.material.uniforms.uShallowColor).toBeDefined();
		expect(ocean.material.uniforms.uBeachColor).toBeDefined();
		expect(ocean.material.uniforms.uFogNear.value).toBe(380.0);
		expect(ocean.material.uniforms.uFogFar.value).toBe(800.0);

		// Set terrain data (island + sandbar with coastline)
		ocean.setTerrain([
			{
				x: 1000,
				z: 2000,
				radius: 250,
				isSandbar: false,
				coastline: [
					[150, 0],
					[0, 180],
					[-160, 0],
					[0, -170]
				]
			},
			{ x: 500, z: 800, radius: 120, isSandbar: true }
		]);

		expect(ocean.material.uniforms.uTerrainCount.value).toBe(2);
		expect(ocean.material.uniforms.uShorelineMap).toBeDefined();
		const shoreTex = ocean.material.uniforms.uShorelineMap.value;
		expect(shoreTex.image.data[0]).toBeCloseTo(150.0, 1);
		const posRad = ocean.material.uniforms.uTerrainPosRadius.value;
		expect(posRad[0].x).toBe(1000);
		expect(posRad[0].y).toBe(-2000); // Three.js scene Z = -worldZ
		expect(posRad[0].z).toBe(0.0); // Island: gets shoreline surf wash
		expect(posRad[0].w).toBe(250);

		expect(posRad[1].z).toBe(1.0); // Sandbar: color/transparency only, no shoreline foam

		// Follows ship center
		ocean.update(120, 50, -30);
		expect(ocean.mesh.position.x).toBe(50);
		expect(ocean.mesh.position.z).toBe(-30);

		expect(() => ocean.dispose()).not.toThrow();
	});
});
