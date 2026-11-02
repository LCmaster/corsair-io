import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { RaftMesh } from './RaftMesh';
import { SloopMesh } from './SloopMesh';
import { GalleonMesh } from './GalleonMesh';

describe('RaftMesh', () => {
	it('creates raft mesh hierarchy with nautical detailing and invulnerability shield', () => {
		const raft = new RaftMesh(true);
		expect(raft.group).toBeDefined();
		expect(raft.wake).toBeDefined();
		expect(raft.bowSpray).toBeDefined();
		expect(raft.billboard).toBeDefined();

		// Check for presence of procedural raft deck fallback
		let foundDeck = false;
		raft.group.traverse((child) => {
			if (child.name === 'ProceduralRaftHull') foundDeck = true;
		});

		expect(foundDeck).toBe(true);
	});

	it('updates pose and bow spray without throwing', () => {
		const raft = new RaftMesh(false);
		expect(() => {
			raft.updatePose(100, -50, Math.PI / 4, 2.5, 0.5, 18.0, 1.0);
		}).not.toThrow();
	});

	it('progressively sinks hull into water as health declines', () => {
		const raft = new RaftMesh(false);
		raft.setHealth(100, 100);
		raft.updatePose(0, 0, 0, 0);
		const fullHealthY = raft.group.position.y;

		raft.setHealth(0, 100);
		raft.updatePose(0, 0, 0, 0);
		const zeroHealthY = raft.group.position.y;

		expect(zeroHealthY).toBeCloseTo(fullHealthY - 0.40, 2);
	});

	it('adjusts dynamic sail opacity and clamps values between 0.1 and 1.0', () => {
		const raft = new RaftMesh(true);
		expect(raft.getSailOpacity()).toBeCloseTo(1.0);

		raft.setSailOpacity(0.25);
		expect(raft.getSailOpacity()).toBeCloseTo(0.25);

		raft.setSailOpacity(0.0); // clamped to 0.1
		expect(raft.getSailOpacity()).toBeCloseTo(0.1);

		raft.setSailOpacity(1.5); // clamped to 1.0
		expect(raft.getSailOpacity()).toBeCloseTo(1.0);
	});

	it('smoothly interpolates ship opacity when docked in safe harbor', () => {
		const raft = new RaftMesh(true);
		expect(raft.getShipOpacity()).toBeCloseTo(1.0);
		expect(raft.isShipDocked()).toBe(false);

		// Dock ship: target opacity becomes 0.65
		raft.setDocked(true);
		expect(raft.isShipDocked()).toBe(true);

		// Step delta-time by 0.1s: opacity decreases towards 0.65
		raft.updateDockedOpacity(0.1);
		expect(raft.getShipOpacity()).toBeLessThan(1.0);
		expect(raft.getShipOpacity()).toBeGreaterThan(0.65);

		// Step delta-time to completion (0.5s total)
		raft.updateDockedOpacity(0.5);
		expect(raft.getShipOpacity()).toBeCloseTo(0.65, 2);

		// Undock ship: target opacity returns to 1.0
		raft.setDocked(false);
		raft.updateDockedOpacity(0.5);
		expect(raft.getShipOpacity()).toBeCloseTo(1.0, 2);
	});

	it('disposes all geometries and materials cleanly', () => {
		const raft = new RaftMesh(true);
		expect(() => raft.dispose()).not.toThrow();
	});

	it('switches to GLTF model when applyGLTFModel is called matching raft.glb node names', () => {
		const raft = new RaftMesh(true);
		expect(raft.isUsingGLTF()).toBe(false);
		expect(raft.proceduralGroup.visible).toBe(true);

		// Create mock GLTF model hierarchy matching raft.glb
		const mockModel = new THREE.Group();
		const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 3.6));
		deckMesh.name = 'Deck';
		const mastMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 3.3));
		mastMesh.name = 'Mast';
		const ropeMesh = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 3.6));
		ropeMesh.name = 'Ropes';
		const sailMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.9));
		sailMesh.name = 'Sail';

		mockModel.add(deckMesh, mastMesh, ropeMesh, sailMesh);

		raft.applyGLTFModel(mockModel);

		expect(raft.isUsingGLTF()).toBe(true);
		expect(raft.proceduralGroup.visible).toBe(false);
		expect(raft.gltfGroup.visible).toBe(true);
		expect(raft.gltfGroup.children.length).toBe(1);

		// If sail texture is present, verify it is rotated 90 degrees (Math.PI * 0.5)
		const appliedSail = mockModel.getObjectByName('Sail') as THREE.Mesh;
		const sailMat = appliedSail.material as THREE.MeshStandardMaterial;
		if (sailMat.map) {
			expect(sailMat.map.rotation).toBeCloseTo(Math.PI * 0.5);
			expect(sailMat.map.center.x).toBeCloseTo(0.5);
			expect(sailMat.map.center.y).toBeCloseTo(0.5);
		}
	});

	it('verifies the 3-tier vessel scale hierarchy: Raft < Sloop < Galleon', () => {
		const raft = new RaftMesh(false);
		const sloop = new SloopMesh(false);
		const galleon = new GalleonMesh(false);

		const raftBeam = raft.getGunwaleWorldPos('port').distanceTo(raft.getGunwaleWorldPos('starboard'));
		const sloopBeam = sloop.getGunwaleWorldPos('port').distanceTo(sloop.getGunwaleWorldPos('starboard'));
		const galleonBeam = galleon.getGunwaleWorldPos('port').distanceTo(galleon.getGunwaleWorldPos('starboard'));

		expect(raftBeam).toBeLessThan(sloopBeam);
		expect(sloopBeam).toBeLessThan(galleonBeam);
	});
});

