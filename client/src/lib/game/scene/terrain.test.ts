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

	it('creates and positions a SandbarMesh in Three.js scene coordinates without surface foam mesh', () => {
		const sandbar = new SandbarMesh({
			id: 2,
			x: 800,
			z: 1500,
			radius: 120
		});

		expect(sandbar.group.position.x).toBe(800);
		expect(sandbar.group.position.z).toBe(-1500); // Negated for Three.js North
		expect(sandbar.group.children.length).toBe(1); // Submerged shoal mesh only (no surface foam rim)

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

	it('generates multi-elevation procedural heightfield with vertex colors', () => {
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

		island.group.traverse((child) => {
			if (child instanceof THREE.Mesh && child.geometry.attributes.color) {
				hasTerrainWithColors = true;
			}
		});

		expect(hasTerrainWithColors).toBe(true);

		island.dispose();
	});

	it('computes upward-facing front normals (+Y > 0) for island and sandbar meshes', () => {
		const island = new IslandMesh({
			id: 1,
			name: 'Tortuga',
			x: 1000,
			z: 1000,
			radius: 200,
			dockRadius: 280
		});

		let terrainMesh: THREE.Mesh | undefined;
		island.group.traverse((child) => {
			if (child instanceof THREE.Mesh && child.geometry.attributes.color) {
				terrainMesh = child;
			}
		});

		expect(terrainMesh).toBeDefined();
		const normalAttr = terrainMesh!.geometry.attributes.normal;
		expect(normalAttr).toBeDefined();

		// Check the summit vertex (first ring vertex) and average Y normal across the island
		let upwardNormalCount = 0;
		const vertexCount = normalAttr.count;
		for (let i = 0; i < vertexCount; i++) {
			const ny = normalAttr.getY(i);
			if (ny > 0) {
				upwardNormalCount++;
			}
		}

		// Terrain slopes gently downward from peak to sea, so almost all vertex normals (>95%) must point upward (+Y > 0)
		expect(upwardNormalCount / vertexCount).toBeGreaterThan(0.95);

		// Peak vertex normal should point almost directly straight up (+Y >= 0.8)
		const peakNy = normalAttr.getY(0);
		expect(peakNy).toBeGreaterThan(0.8);

		island.dispose();

		// Check Sandbar shoal mesh
		const sandbar = new SandbarMesh({
			id: 2,
			x: 500,
			z: 500,
			radius: 100
		});

		let shoalMesh: THREE.Mesh | undefined;
		sandbar.group.traverse((child) => {
			if (child instanceof THREE.Mesh && child.geometry.index) {
				shoalMesh = child;
			}
		});

		expect(shoalMesh).toBeDefined();
		const shoalNormals = shoalMesh!.geometry.attributes.normal;
		const shoalVertexCount = shoalNormals.count;
		let shoalUpwardCount = 0;
		for (let i = 0; i < shoalVertexCount; i++) {
			if (shoalNormals.getY(i) > 0) shoalUpwardCount++;
		}
		expect(shoalUpwardCount / shoalVertexCount).toBeGreaterThan(0.95);

		sandbar.dispose();
	});

	it('validates atmospheric horizon distance culling threshold (800m)', () => {
		const MAX_HORIZON_VISIBILITY = 800;

		const nearIsland = new IslandMesh({
			id: 1,
			name: 'Near Port',
			x: 1000,
			z: 1500,
			radius: 200,
			dockRadius: 350
		});

		const farIsland = new IslandMesh({
			id: 2,
			name: 'Far Mountain',
			x: 1000,
			z: 3000,
			radius: 200,
			dockRadius: 350
		});

		// Ship at (1000, 1000)
		const shipPos = { x: 1000, z: -1000 }; // Scene coords

		// Near island distance: |1500 - 1000| = 500m. 500 - 200 = 300m <= 800m -> visible
		const nearDist = Math.hypot(
			nearIsland.group.position.x - shipPos.x,
			nearIsland.group.position.z - shipPos.z
		);
		nearIsland.group.visible = nearDist - nearIsland.config.radius <= MAX_HORIZON_VISIBILITY;
		expect(nearIsland.group.visible).toBe(true);

		// Far island distance: |3000 - 1000| = 2000m. 2000 - 200 = 1800m > 800m -> culled
		const farDist = Math.hypot(
			farIsland.group.position.x - shipPos.x,
			farIsland.group.position.z - shipPos.z
		);
		farIsland.group.visible = farDist - farIsland.config.radius <= MAX_HORIZON_VISIBILITY;
		expect(farIsland.group.visible).toBe(false);

		nearIsland.dispose();
		farIsland.dispose();
	});

	it('creates IslandMesh with shape-aware boundary polygon', () => {
		const boundary: [number, number][] = [
			[-200, -100],
			[200, -100],
			[250, 0],
			[200, 100],
			[-200, 100],
			[-250, 0]
		];

		const island = new IslandMesh({
			id: 1,
			name: 'Elongated Isle',
			x: 1000,
			z: 1000,
			radius: 180,
			dockRadius: 280,
			boundary
		});

		expect(island.group.children.length).toBeGreaterThanOrEqual(4);
		// Find docking line child
		const line = island.group.children.find((c) => c instanceof THREE.Line) as
			THREE.Line | undefined;
		expect(line).toBeDefined();
		expect(line!.geometry.attributes.position.count).toBe(boundary.length + 1); // Vertices + loop closure
		island.dispose();
	});

	it('updates terrain geometry when applyRawHeightmap is invoked', () => {
		const island = new IslandMesh({
			id: 2,
			name: 'Heightmap Isle',
			x: 2000,
			z: 2000,
			radius: 200,
			dockRadius: 350
		});

		const origCount = island.terrainMesh.geometry.attributes.position.count;

		// 128x128 grid of raw float32 elevations
		const raw = new Float32Array(128 * 128);
		for (let i = 0; i < raw.length; i++) {
			raw[i] = 12.5; // Uniform 12.5m elevation
		}

		island.applyRawHeightmap(raw, 128);

		expect(island.terrainMesh.geometry.attributes.position.count).toBe(41040);
		expect(island.terrainMesh.geometry.attributes.position.count).not.toBe(origCount);
		expect(island.terrainMesh.geometry.attributes.normal.count).toBe(41040);
		island.dispose();
	});

	it('creates smooth organic radial geometry in applyRawHeightmap', () => {
		const island = new IslandMesh({
			id: 3,
			name: 'Smooth Isle',
			x: 2000,
			z: 2000,
			radius: 200,
			dockRadius: 350
		});

		const res = 16;
		const raw = new Float32Array(res * res);
		raw.fill(-10.0);
		raw[7 * res + 7] = 5.0; // emergent center land

		island.applyRawHeightmap(raw, res);

		const vertexCount = island.terrainMesh.geometry.attributes.position.count;
		expect(vertexCount).toBeGreaterThan(0);
		island.dispose();
	});

	it('creates velvety smooth 3D sandbar with upward front normals and vertex color gradient', () => {
		const sandbar = new SandbarMesh({
			id: 7,
			x: 1000,
			z: 1000,
			radius: 150
		});

		const shoalMesh = sandbar.group.children[0] as THREE.Mesh<
			THREE.BufferGeometry,
			THREE.MeshStandardMaterial
		>;
		expect(shoalMesh).toBeDefined();
		expect(shoalMesh.material.flatShading).toBe(false);
		expect(shoalMesh.material.vertexColors).toBe(true);
		expect(shoalMesh.material.roughness).toBe(0.85);

		const posAttr = shoalMesh.geometry.attributes.position;
		const normAttr = shoalMesh.geometry.attributes.normal;
		const colAttr = shoalMesh.geometry.attributes.color;

		expect(posAttr).toBeDefined();
		expect(normAttr).toBeDefined();
		expect(colAttr).toBeDefined();
		expect(posAttr.count).toBe((32 + 1) * (64 + 1));

		// Check center vertex elevation is submerged at -0.55m
		expect(posAttr.getY(0)).toBeCloseTo(-0.55, 2);

		// Check outer apron sinks seamlessly down to seabed depth (-12.0m)
		const outerVertexIdx = posAttr.count - 1;
		expect(posAttr.getY(outerVertexIdx)).toBeCloseTo(-12.0, 1);

		// Check that the vast majority of front normals face upward (+Y > 0.5)
		let upwardNormals = 0;
		for (let i = 0; i < normAttr.count; i++) {
			if (normAttr.getY(i) > 0.5) upwardNormals++;
		}
		expect(upwardNormals / normAttr.count).toBeGreaterThan(0.95);

		// Rebuild using authoritative server polygon
		const mockPoly: [number, number][] = [];
		for (let k = 0; k < 32; k++) {
			const phi = (k / 32) * Math.PI * 2;
			mockPoly.push([Math.cos(phi) * 180, Math.sin(phi) * 70]);
		}
		sandbar.applyPolygon(mockPoly);

		expect(sandbar.config.polygon).toBe(mockPoly);
		const updatedMesh = sandbar.group.children[0] as THREE.Mesh<
			THREE.BufferGeometry,
			THREE.MeshStandardMaterial
		>;
		expect(updatedMesh.geometry.attributes.position.count).toBe((32 + 1) * (64 + 1));
		sandbar.dispose();
	});

	it('builds procedural curve-aligned island geometry and updates terrainMesh', () => {
		const island = new IslandMesh({
			id: 10,
			name: 'Procedural Atoll',
			x: 3000,
			z: 3000,
			radius: 200,
			dockRadius: 300
		});

		const success = island.buildProceduralIsland(null, null);
		expect(success).toBe(true);
		expect(island.terrainMesh).toBeDefined();
		expect(island.terrainMesh.geometry.attributes.position.count).toBeGreaterThan(0);
		expect(island.terrainMesh.geometry.attributes.color).toBeDefined();

		island.dispose();
	});
});
