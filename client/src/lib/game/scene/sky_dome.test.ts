import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { SkyDome } from './SkyDome';

describe('SkyDome', () => {
	it('creates sky dome mesh and materials with correct parameters', () => {
		const skyDome = new SkyDome();
		expect(skyDome.group).toBeDefined();
		expect(skyDome.domeMesh).toBeDefined();
		expect(skyDome.domeMesh.material).toBeDefined();
		expect(skyDome.group.children.length).toBeGreaterThan(0);
	});

	it('creates layered billboard clouds with multiple sprite clusters', () => {
		const skyDome = new SkyDome();
		expect(skyDome.cloudsGroup).toBeDefined();
		expect(skyDome.cloudsGroup.children.length).toBeGreaterThan(0);

		// Verify clusters contain THREE.Sprite instances
		let spriteCount = 0;
		skyDome.cloudsGroup.traverse((obj) => {
			if (obj instanceof THREE.Sprite) {
				spriteCount++;
			}
		});
		expect(spriteCount).toBeGreaterThan(30);
	});

	it('updates position and drifts cloud layer over time', () => {
		const skyDome = new SkyDome();
		skyDome.update(100, 25, -200, 1.5);
		expect(skyDome.group.position.x).toBe(100);
		expect(skyDome.group.position.y).toBe(25);
		expect(skyDome.group.position.z).toBe(-200);
		expect(skyDome.cloudsGroup.rotation.y).toBeCloseTo(1.5 * 0.002);
	});

	it('disposes cleanly without throwing', () => {
		const skyDome = new SkyDome();
		expect(() => skyDome.dispose()).not.toThrow();
	});
});
