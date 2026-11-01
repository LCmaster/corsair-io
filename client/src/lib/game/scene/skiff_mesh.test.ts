import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SkiffMesh } from './SkiffMesh';
import { SloopMesh } from './SloopMesh';
import { GalleonMesh } from './GalleonMesh';

describe('SkiffMesh', () => {
	it('creates skiff mesh hierarchy with nautical detailing and invulnerability shield', () => {
		const skiff = new SkiffMesh(true);
		expect(skiff.group).toBeDefined();
		expect(skiff.wake).toBeDefined();
		expect(skiff.bowSpray).toBeDefined();
		expect(skiff.billboard).toBeDefined();

		// Check for presence of procedural skiff hull fallback
		let foundHull = false;
		skiff.group.traverse((child) => {
			if (child.name === 'ProceduralSkiffHull') foundHull = true;
		});

		expect(foundHull).toBe(true);
	});

	it('updates pose and bow spray without throwing', () => {
		const skiff = new SkiffMesh(false);
		expect(() => {
			skiff.updatePose(100, -50, Math.PI / 4, 2.5, 0.5, 18.0, 1.0);
		}).not.toThrow();
	});

	it('progressively sinks hull into water as health declines', () => {
		const skiff = new SkiffMesh(false);
		skiff.setHealth(100, 100);
		skiff.updatePose(0, 0, 0, 0);
		const fullHealthY = skiff.group.position.y;

		skiff.setHealth(0, 100);
		skiff.updatePose(0, 0, 0, 0);
		const zeroHealthY = skiff.group.position.y;

		expect(zeroHealthY).toBeCloseTo(fullHealthY - 0.45, 2);
	});

	it('adjusts dynamic sail opacity and clamps values between 0.1 and 1.0', () => {
		const skiff = new SkiffMesh(true);
		expect(skiff.getSailOpacity()).toBeCloseTo(1.0);

		skiff.setSailOpacity(0.25);
		expect(skiff.getSailOpacity()).toBeCloseTo(0.25);

		skiff.setSailOpacity(0.0); // clamped to 0.1
		expect(skiff.getSailOpacity()).toBeCloseTo(0.1);

		skiff.setSailOpacity(1.5); // clamped to 1.0
		expect(skiff.getSailOpacity()).toBeCloseTo(1.0);
	});

	it('smoothly interpolates ship opacity when docked in safe harbor', () => {
		const skiff = new SkiffMesh(true);
		expect(skiff.getShipOpacity()).toBeCloseTo(1.0);
		expect(skiff.isShipDocked()).toBe(false);

		// Dock ship: target opacity becomes 0.65
		skiff.setDocked(true);
		expect(skiff.isShipDocked()).toBe(true);

		// Step delta-time by 0.1s: opacity decreases towards 0.65
		skiff.updateDockedOpacity(0.1);
		expect(skiff.getShipOpacity()).toBeLessThan(1.0);
		expect(skiff.getShipOpacity()).toBeGreaterThan(0.65);

		// Step delta-time to completion (0.5s total)
		skiff.updateDockedOpacity(0.5);
		expect(skiff.getShipOpacity()).toBeCloseTo(0.65, 2);

		// Undock ship: target opacity returns to 1.0
		skiff.setDocked(false);
		skiff.updateDockedOpacity(0.5);
		expect(skiff.getShipOpacity()).toBeCloseTo(1.0, 2);
	});

	it('disposes all geometries and materials cleanly', () => {
		const skiff = new SkiffMesh(true);
		expect(() => skiff.dispose()).not.toThrow();
	});

	it('switches to GLTF model when applyGLTFModel is called matching skiff.glb node names', () => {
		const skiff = new SkiffMesh(true);
		expect(skiff.isUsingGLTF()).toBe(false);
		expect(skiff.proceduralGroup.visible).toBe(true);

		// Create mock GLTF model hierarchy matching skiff.glb
		const mockModel = new THREE.Group();
		const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(6, 1.8, 0.2));
		deckMesh.name = 'Deck';
		const hullMesh = new THREE.Mesh(new THREE.BoxGeometry(6.6, 2, 0.9));
		hullMesh.name = 'Hull';
		const mastMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 5));
		mastMesh.name = 'Mast';
		const rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 1.2));
		rudderMesh.name = 'Ruder';
		const sailMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 3));
		sailMesh.name = 'Sail';

		mockModel.add(deckMesh, hullMesh, mastMesh, rudderMesh, sailMesh);

		skiff.applyGLTFModel(mockModel);

		expect(skiff.isUsingGLTF()).toBe(true);
		expect(skiff.proceduralGroup.visible).toBe(false);
		expect(skiff.gltfGroup.visible).toBe(true);
		expect(skiff.gltfGroup.children.length).toBe(1);

		// If sail texture is present, verify it is rotated 180 degrees (Math.PI)
		const appliedSail = mockModel.getObjectByName('Sail') as THREE.Mesh;
		const sailMat = appliedSail.material as THREE.MeshStandardMaterial;
		if (sailMat.map) {
			expect(sailMat.map.rotation).toBeCloseTo(Math.PI);
			expect(sailMat.map.center.x).toBeCloseTo(0.5);
			expect(sailMat.map.center.y).toBeCloseTo(0.5);
		}
	});

	it('verifies the 3-tier vessel scale hierarchy: Skiff < Sloop < Galleon', () => {
		const skiff = new SkiffMesh(false);
		const sloop = new SloopMesh(false);
		const galleon = new GalleonMesh(false);

		const skiffBeam = skiff.getGunwaleWorldPos('port').distanceTo(skiff.getGunwaleWorldPos('starboard'));
		const sloopBeam = sloop.getGunwaleWorldPos('port').distanceTo(sloop.getGunwaleWorldPos('starboard'));
		const galleonBeam = galleon.getGunwaleWorldPos('port').distanceTo(galleon.getGunwaleWorldPos('starboard'));

		expect(skiffBeam).toBeLessThan(sloopBeam);
		expect(sloopBeam).toBeLessThan(galleonBeam);
	});
});
