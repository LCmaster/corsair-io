import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { GalleonMesh } from './GalleonMesh';
import { SloopMesh } from './SloopMesh';

describe('GalleonMesh', () => {
	it('creates galleon mesh hierarchy with three-masted nautical detailing and invulnerability shield', () => {
		const galleon = new GalleonMesh(true);
		expect(galleon.group).toBeDefined();
		expect(galleon.wake).toBeDefined();
		expect(galleon.bowSpray).toBeDefined();
		expect(galleon.billboard).toBeDefined();

		// Check for presence of procedural galleon hull fallback
		let foundHull = false;
		galleon.group.traverse((child) => {
			if (child.name === 'ProceduralGalleonHull') foundHull = true;
		});

		expect(foundHull).toBe(true);
	});

	it('updates pose and bow spray without throwing', () => {
		const galleon = new GalleonMesh(false);
		expect(() => {
			galleon.updatePose(100, -50, Math.PI / 4, 2.5, 0.5, 18.0, 1.0);
		}).not.toThrow();
	});

	it('adjusts dynamic sail opacity and clamps values between 0.1 and 1.0', () => {
		const galleon = new GalleonMesh(true);
		expect(galleon.getSailOpacity()).toBeCloseTo(1.0);

		galleon.setSailOpacity(0.25);
		expect(galleon.getSailOpacity()).toBeCloseTo(0.25);

		galleon.setSailOpacity(0.0); // clamped to 0.1
		expect(galleon.getSailOpacity()).toBeCloseTo(0.1);

		galleon.setSailOpacity(1.5); // clamped to 1.0
		expect(galleon.getSailOpacity()).toBeCloseTo(1.0);
	});

	it('smoothly interpolates ship opacity when docked in safe harbor', () => {
		const galleon = new GalleonMesh(true);
		expect(galleon.getShipOpacity()).toBeCloseTo(1.0);
		expect(galleon.isShipDocked()).toBe(false);

		// Dock ship: target opacity becomes 0.65
		galleon.setDocked(true);
		expect(galleon.isShipDocked()).toBe(true);

		// Step delta-time by 0.1s: opacity decreases towards 0.65
		galleon.updateDockedOpacity(0.1);
		expect(galleon.getShipOpacity()).toBeLessThan(1.0);
		expect(galleon.getShipOpacity()).toBeGreaterThan(0.65);

		// Step delta-time to completion (0.5s total)
		galleon.updateDockedOpacity(0.5);
		expect(galleon.getShipOpacity()).toBeCloseTo(0.65, 2);

		// Undock ship: target opacity returns to 1.0
		galleon.setDocked(false);
		galleon.updateDockedOpacity(0.5);
		expect(galleon.getShipOpacity()).toBeCloseTo(1.0, 2);
	});

	it('disposes all geometries and materials cleanly', () => {
		const galleon = new GalleonMesh(true);
		expect(() => galleon.dispose()).not.toThrow();
	});

	it('switches to GLTF model when applyGLTFModel is called while preserving procedural group', () => {
		const galleon = new GalleonMesh(true);
		expect(galleon.isUsingGLTF()).toBe(false);
		expect(galleon.proceduralGroup.visible).toBe(true);

		// Create mock GLTF model hierarchy matching galleon.glb
		const mockModel = new THREE.Group();
		const shipMesh = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 30));
		shipMesh.name = 'Ship';
		mockModel.add(shipMesh);

		galleon.applyGLTFModel(mockModel);

		expect(galleon.isUsingGLTF()).toBe(true);
		expect(galleon.proceduralGroup.visible).toBe(false);
		expect(galleon.gltfGroup.visible).toBe(true);
		expect(galleon.gltfGroup.children.length).toBe(1);
	});

	it('scales the galleon to be noticeably larger than the sloop', () => {
		const sloop = new SloopMesh(false);
		const galleon = new GalleonMesh(false);

		// Compare gunwale broadside width
		const sloopPort = sloop.getGunwaleWorldPos('port');
		const sloopStbd = sloop.getGunwaleWorldPos('starboard');
		const sloopBeam = sloopPort.distanceTo(sloopStbd);

		const galleonPort = galleon.getGunwaleWorldPos('port');
		const galleonStbd = galleon.getGunwaleWorldPos('starboard');
		const galleonBeam = galleonPort.distanceTo(galleonStbd);

		// Galleon beam must be significantly wider than Sloop beam
		expect(galleonBeam).toBeGreaterThan(sloopBeam * 1.5);
	});
});

