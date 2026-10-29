import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { IslandMesh } from './IslandMesh';
import { SandbarMesh } from './SandbarMesh';
import { ReefMesh } from './ReefMesh';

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

	it('creates and positions a ReefMesh with submerged hazard crags', () => {
		const reef = new ReefMesh({
			id: 5,
			x: 950,
			z: 1800,
			radius: 100
		});

		expect(reef.group.position.x).toBe(950);
		expect(reef.group.position.z).toBe(-1800); // Negated for Three.js North
		expect(reef.group.children.length).toBeGreaterThanOrEqual(5);

		// Clean disposal
		expect(() => reef.dispose()).not.toThrow();
	});

	it('preserves relative East/West and North/South alignment with ship mesh', () => {
		// Ship at (1000, 2000), Island at (1500, 2500) -> Island is East (+X) and North (+Z) of ship
		const island = new IslandMesh({
			id: 3,
			name: 'Port Royal',
			x: 1500,
			z: 2500,
			radius: 180,
			dockRadius: 270
		});

		// In Three.js coordinates:
		// Ship is at (1000, -2000), Island is at (1500, -2500)
		expect(island.group.position.x).toBeGreaterThan(1000); // +X (East/Starboard)
		expect(island.group.position.z).toBeLessThan(-2000); // -Z (North/Ahead into screen)

		island.dispose();
	});

	it('generates multi-elevation procedural heightfield with vertex colors and harbor pier', () => {
		const island = new IslandMesh({
			id: 4,
			name: 'Nassau',
			x: 2000,
			z: 2000,
			radius: 250,
			dockRadius: 360
		});

		// Check for terrain mesh with vertex colors
		let hasTerrainWithColors = false;
		let hasPier = false;

		island.group.traverse((child) => {
			if (child instanceof THREE.Mesh && child.geometry.attributes.color) {
				hasTerrainWithColors = true;
			}
			if (child instanceof THREE.Group && child.children.length > 2) {
				hasPier = true;
			}
		});

		expect(hasTerrainWithColors).toBe(true);
		expect(hasPier).toBe(true);

		island.dispose();
	});
});
