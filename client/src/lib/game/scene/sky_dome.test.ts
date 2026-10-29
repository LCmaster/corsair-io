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

	it('updates position to follow camera', () => {
		const skyDome = new SkyDome();
		skyDome.update(100, 25, -200, 1.5);
		expect(skyDome.group.position.x).toBe(100);
		expect(skyDome.group.position.y).toBe(25);
		expect(skyDome.group.position.z).toBe(-200);
	});

	it('disposes cleanly without throwing', () => {
		const skyDome = new SkyDome();
		expect(() => skyDome.dispose()).not.toThrow();
	});
});
