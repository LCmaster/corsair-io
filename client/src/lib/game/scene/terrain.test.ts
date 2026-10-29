import { describe, expect, it } from 'vitest';
import { IslandMesh } from './IslandMesh';
import { SandbarMesh } from './SandbarMesh';

describe('3D Terrain Meshes (Island & Sandbar)', () => {
	it('creates and positions an IslandMesh in Three.js scene coordinates', () => {
		const island = new IslandMesh({
			id: 1,
			name: 'Tortuga',
			x: 1200,
			z: 3400,
			radius: 200,
			dockRadius: 300
		});

		expect(island.group.position.x).toBe(1200);
		expect(island.group.position.z).toBe(-3400); // Negated for Three.js North
		expect(island.group.children.length).toBeGreaterThanOrEqual(4);

		// Clean disposal
		expect(() => island.dispose()).not.toThrow();
	});

	it('creates and positions a SandbarMesh in Three.js scene coordinates', () => {
		const sandbar = new SandbarMesh({
			id: 2,
			x: 800,
			z: 1500,
			radius: 120
		});

		expect(sandbar.group.position.x).toBe(800);
		expect(sandbar.group.position.z).toBe(-1500); // Negated for Three.js North
		expect(sandbar.group.children.length).toBe(2);

		// Clean disposal
		expect(() => sandbar.dispose()).not.toThrow();
	});
});
