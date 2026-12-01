import * as THREE from 'three';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
	createWoodenCrateMesh,
	createGoldenCrateMesh,
	setCachedWoodenCrateModel,
	setCachedGoldenCrateModel,
	applyCrateGLTFModel,
	disposeCrateMesh
} from './CrateMesh';

function makeMockGLTFTemplate(meshName: string): {
	template: THREE.Group;
	geometry: THREE.BoxGeometry;
	material: THREE.MeshStandardMaterial;
} {
	const template = new THREE.Group();
	const geometry = new THREE.BoxGeometry(1, 1, 1);
	const material = new THREE.MeshStandardMaterial({ color: 0xffffff });
	const mesh = new THREE.Mesh(geometry, material);
	mesh.name = meshName;
	mesh.userData.sharedAsset = true;
	template.add(mesh);
	return { template, geometry, material };
}

describe('CrateMesh Visual Generators', () => {
	beforeEach(() => {
		setCachedWoodenCrateModel(null);
		setCachedGoldenCrateModel(null);
	});

	afterEach(() => {
		setCachedWoodenCrateModel(null);
		setCachedGoldenCrateModel(null);
	});

	it('creates a stylized wooden crate mesh with child components', () => {
		const mesh = createWoodenCrateMesh();
		expect(mesh).toBeDefined();
		expect(mesh.children.length).toBeGreaterThanOrEqual(3); // body, iron straps, eyelet ring
	});

	it('creates an ornate royal golden crate mesh with gilded lid and padlock', () => {
		const mesh = createGoldenCrateMesh();
		expect(mesh).toBeDefined();
		expect(mesh.children.length).toBeGreaterThanOrEqual(4); // base, arched lid, gold straps, lock, ring
	});

	it('applies cached wooden GLTF model immediately with calibrated scale and offset', () => {
		const { template } = makeMockGLTFTemplate('Prop_Crate_Wooden_01');
		setCachedWoodenCrateModel(template);

		const crate = createWoodenCrateMesh();
		expect(crate.userData.useGLTF).toBe(true);
		expect(crate.scale.x).toBe(1);

		const model = crate.getObjectByName('GLTFWoodenCrate');
		expect(model).toBeDefined();
		expect(model?.scale.x).toBeCloseTo(5.2, 5);
		expect(model?.position.y).toBeCloseTo(-1.55, 5);

		const childMesh = model?.children[0] as THREE.Mesh;
		expect(childMesh.userData.sharedAsset).toBe(true);
		expect(childMesh.castShadow).toBe(true);
		expect(childMesh.receiveShadow).toBe(true);
	});

	it('applies cached golden chest GLTF model immediately with calibrated scale and offset', () => {
		const { template } = makeMockGLTFTemplate('Prop_Treasure_Chest_01');
		setCachedGoldenCrateModel(template);

		const chest = createGoldenCrateMesh();
		expect(chest.userData.useGLTF).toBe(true);
		expect(chest.scale.x).toBe(1);

		const model = chest.getObjectByName('GLTFGoldenCrate');
		expect(model).toBeDefined();
		expect(model?.scale.x).toBeCloseTo(5.5, 5);
		expect(model?.position.y).toBeCloseTo(-0.65, 5);

		const childMesh = model?.children[0] as THREE.Mesh;
		expect(childMesh.userData.sharedAsset).toBe(true);
		expect(childMesh.castShadow).toBe(true);
		expect(childMesh.receiveShadow).toBe(true);
	});

	it('disposeCrateMesh disposes procedural meshes, preserves shared GLTF assets, and blocks late swaps', () => {
		const procedural = createWoodenCrateMesh();
		const procMeshes: THREE.Mesh[] = [];
		procedural.traverse((c) => {
			if (c instanceof THREE.Mesh) procMeshes.push(c);
		});
		const procGeoSpy = vi.spyOn(procMeshes[0].geometry, 'dispose');
		const procMatSpy = vi.spyOn(procMeshes[0].material as THREE.Material, 'dispose');

		disposeCrateMesh(procedural);
		expect(procedural.userData.disposed).toBe(true);
		expect(procGeoSpy).toHaveBeenCalledTimes(1);
		expect(procMatSpy).toHaveBeenCalledTimes(1);

		const { template, geometry, material } = makeMockGLTFTemplate('Prop_Treasure_Chest_01');
		const sharedGeoSpy = vi.spyOn(geometry, 'dispose');
		const sharedMatSpy = vi.spyOn(material, 'dispose');

		// Late apply after dispose must be ignored
		applyCrateGLTFModel(procedural, template, false);
		expect(procedural.getObjectByName('GLTFWoodenCrate')).toBeUndefined();

		// Disposing a GLTF instance must NOT dispose shared cached geometry or material
		setCachedGoldenCrateModel(template);
		const chest = createGoldenCrateMesh();
		disposeCrateMesh(chest);
		expect(sharedGeoSpy).not.toHaveBeenCalled();
		expect(sharedMatSpy).not.toHaveBeenCalled();
	});
});
