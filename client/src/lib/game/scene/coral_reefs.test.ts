import { describe, it, expect } from 'vitest';
import { CoralReefs } from './CoralReefs';

describe('CoralReefs', () => {
	it('builds instanced coral meshes without errors', () => {
		const reefs = new CoralReefs();
		expect(reefs.group).toBeDefined();
		expect(reefs.group.children.length).toBeGreaterThan(0);
	});

	it('populates coral instances around island positions', () => {
		const reefs = new CoralReefs();
		reefs.setTerrain([
			{ x: 100, z: 200, radius: 45 },
			{ x: -300, z: -150, radius: 60 }
		]);
		expect(reefs.group.children.length).toBeGreaterThan(0);
	});

	it('disposes cleanly', () => {
		const reefs = new CoralReefs();
		expect(() => reefs.dispose()).not.toThrow();
	});
});
