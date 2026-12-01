import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let gltfWoodenCrateTemplate: THREE.Group | null = null;
let gltfWoodenCratePromise: Promise<THREE.Group | null> | null = null;

let gltfGoldenCrateTemplate: THREE.Group | null = null;
let gltfGoldenCratePromise: Promise<THREE.Group | null> | null = null;

export function getCachedWoodenCrateModel(): THREE.Group | null {
	return gltfWoodenCrateTemplate;
}

export function setCachedWoodenCrateModel(template: THREE.Group | null): void {
	gltfWoodenCrateTemplate = template;
	if (!template) {
		gltfWoodenCratePromise = null;
	}
}

export function getCachedGoldenCrateModel(): THREE.Group | null {
	return gltfGoldenCrateTemplate;
}

export function setCachedGoldenCrateModel(template: THREE.Group | null): void {
	gltfGoldenCrateTemplate = template;
	if (!template) {
		gltfGoldenCratePromise = null;
	}
}

function configureCrateGLTFTemplate(root: THREE.Group, isGolden: boolean): THREE.Group {
	root.traverse((child) => {
		if (child instanceof THREE.Mesh) {
			child.castShadow = true;
			child.receiveShadow = true;
			child.userData.sharedAsset = true;

			const materials = Array.isArray(child.material) ? child.material : [child.material];
			for (const mat of materials) {
				if (mat instanceof THREE.MeshStandardMaterial) {
					mat.metalness = isGolden ? 0.58 : 0.48;
					mat.envMapIntensity = 1.15;
				}
			}
		}
	});
	return root;
}

function loadCrateModelTemplate(
	url: string,
	isGolden: boolean,
	onLoaded: (template: THREE.Group) => void
): Promise<THREE.Group | null> {
	return new Promise((resolve) => {
		const loader = new GLTFLoader();
		loader.load(
			url,
			(gltf) => {
				const configured = configureCrateGLTFTemplate(gltf.scene, isGolden);
				onLoaded(configured);
				resolve(configured);
			},
			undefined,
			(err) => {
				console.warn(`Failed to load ${url}, falling back to procedural mesh:`, err);
				resolve(null);
			}
		);
	});
}

export async function preloadWoodenCrateModel(): Promise<THREE.Group | null> {
	if (gltfWoodenCrateTemplate) return gltfWoodenCrateTemplate;
	if (gltfWoodenCratePromise) return gltfWoodenCratePromise;
	if (typeof window === 'undefined') return null;

	gltfWoodenCratePromise = loadCrateModelTemplate('/models/crate.glb', false, (template) => {
		gltfWoodenCrateTemplate = template;
	});
	return gltfWoodenCratePromise;
}

export async function preloadGoldenCrateModel(): Promise<THREE.Group | null> {
	if (gltfGoldenCrateTemplate) return gltfGoldenCrateTemplate;
	if (gltfGoldenCratePromise) return gltfGoldenCratePromise;
	if (typeof window === 'undefined') return null;

	gltfGoldenCratePromise = loadCrateModelTemplate(
		'/models/treasure_chest.glb',
		true,
		(template) => {
			gltfGoldenCrateTemplate = template;
		}
	);
	return gltfGoldenCratePromise;
}

export function preloadCrateModels(): Promise<[THREE.Group | null, THREE.Group | null]> {
	return Promise.all([preloadWoodenCrateModel(), preloadGoldenCrateModel()]);
}

function disposeMeshResources(child: THREE.Object3D): void {
	if (!(child instanceof THREE.Mesh) || child.userData.sharedAsset) return;
	child.geometry?.dispose();
	if (Array.isArray(child.material)) {
		child.material.forEach((m) => m.dispose());
	} else if (child.material) {
		child.material.dispose();
	}
}

/**
 * Safely disposes crate visual resources while preserving shared cached GLTF assets.
 */
export function disposeCrateMesh(obj: THREE.Object3D): void {
	obj.userData.disposed = true;
	obj.traverse(disposeMeshResources);
}

/**
 * Replaces procedural fallback geometry in a crate group with a cloned cached GLTF asset.
 */
export function applyCrateGLTFModel(
	group: THREE.Group,
	template: THREE.Group,
	isGolden: boolean
): void {
	if (group.userData.disposed === true) return;

	while (group.children.length > 0) {
		const child = group.children[0];
		group.remove(child);
		child.traverse(disposeMeshResources);
	}

	group.scale.set(1, 1, 1);

	const clone = template.clone(true);
	clone.name = isGolden ? 'GLTFGoldenCrate' : 'GLTFWoodenCrate';
	clone.traverse((child) => {
		if (child instanceof THREE.Mesh) {
			child.castShadow = true;
			child.receiveShadow = true;
			child.userData.sharedAsset = true;
		}
	});

	if (isGolden) {
		clone.scale.setScalar(5.5);
		clone.position.set(0, -0.65, 0);
	} else {
		clone.scale.setScalar(5.2);
		clone.position.set(0, -1.55, 0);
	}

	group.add(clone);
	group.userData.useGLTF = true;
}

/**
 * Creates a stylized wooden flotsam crate with iron-reinforced corners and cross-braces.
 */
export function createWoodenCrateMesh(): THREE.Group {
	const group = new THREE.Group();

	if (gltfWoodenCrateTemplate) {
		applyCrateGLTFModel(group, gltfWoodenCrateTemplate, false);
		return group;
	}

	// Main weathered wooden crate body (procedural fallback)
	const bodyGeo = new THREE.BoxGeometry(2.4, 2.4, 2.4);
	const bodyMat = new THREE.MeshStandardMaterial({
		color: 0x825431, // Warm weathered oak
		roughness: 0.85,
		metalness: 0.1
	});
	const body = new THREE.Mesh(bodyGeo, bodyMat);
	body.castShadow = true;
	body.receiveShadow = true;
	group.add(body);

	// Dark iron trim/corner edge bands
	const trimGeo = new THREE.BoxGeometry(2.48, 2.48, 0.2);
	const trimMat = new THREE.MeshStandardMaterial({
		color: 0x2e3440, // Cast iron dark metal
		roughness: 0.5,
		metalness: 0.7
	});

	// Iron strapping around Z-axis and X-axis
	const strap1 = new THREE.Mesh(trimGeo, trimMat);
	group.add(strap1);

	const strap2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.48, 2.48), trimMat);
	group.add(strap2);

	// Top iron eyelet ring for grappling hook snagging
	const ringGeo = new THREE.TorusGeometry(0.3, 0.08, 8, 16);
	const ringMat = new THREE.MeshStandardMaterial({
		color: 0xd4af37, // Burnished brass ring
		roughness: 0.4,
		metalness: 0.8
	});
	const ring = new THREE.Mesh(ringGeo, ringMat);
	ring.position.set(0, 1.25, 0);
	ring.rotation.x = Math.PI / 2;
	group.add(ring);

	// Scale up by 1.8x for distinct visibility from ship deck
	group.scale.set(1.8, 1.8, 1.8);

	if (typeof window !== 'undefined') {
		preloadWoodenCrateModel().then((template) => {
			if (template && group.userData.useGLTF !== true) {
				applyCrateGLTFModel(group, template, false);
			}
		});
	}

	return group;
}

/**
 * Creates an ornate, gleaming royal gilded treasure chest with gold filigree and lock.
 */
export function createGoldenCrateMesh(): THREE.Group {
	const group = new THREE.Group();

	if (gltfGoldenCrateTemplate) {
		applyCrateGLTFModel(group, gltfGoldenCrateTemplate, true);
		return group;
	}

	// Ornate ebony/mahogany chest base (procedural fallback)
	const baseGeo = new THREE.BoxGeometry(3.2, 1.6, 2.0);
	const woodMat = new THREE.MeshStandardMaterial({
		color: 0x241208, // Royal polished ebony mahogany
		roughness: 0.35,
		metalness: 0.15
	});
	const base = new THREE.Mesh(baseGeo, woodMat);
	base.position.set(0, 0.8, 0);
	base.castShadow = true;
	group.add(base);

	// Arched / rounded gilded chest lid
	const lidGeo = new THREE.CylinderGeometry(1.0, 1.0, 3.2, 16, 1, false, 0, Math.PI);
	const goldMat = new THREE.MeshStandardMaterial({
		color: 0xffd700, // Vibrant 24K Royal Gold
		roughness: 0.25,
		metalness: 0.9,
		emissive: 0x443000,
		emissiveIntensity: 0.4
	});
	const lid = new THREE.Mesh(lidGeo, goldMat);
	lid.rotation.z = Math.PI / 2;
	lid.position.set(0, 1.6, 0);
	group.add(lid);

	// Heavy golden corner reinforcements and bands
	const bandMat = new THREE.MeshStandardMaterial({
		color: 0xffc107, // Burnished golden banding
		roughness: 0.3,
		metalness: 0.85
	});

	// Left and Right Gold Straps
	const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.68, 2.08), bandMat);
	strapL.position.set(-1.0, 0.8, 0);
	group.add(strapL);

	const strapR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.68, 2.08), bandMat);
	strapR.position.set(1.0, 0.8, 0);
	group.add(strapR);

	// Golden Keyhole Padlock on front
	const lockGeo = new THREE.BoxGeometry(0.4, 0.5, 0.2);
	const lock = new THREE.Mesh(lockGeo, goldMat);
	lock.position.set(0, 1.3, 1.05);
	group.add(lock);

	// Top Golden Hoist Ring
	const ringGeo = new THREE.TorusGeometry(0.35, 0.09, 8, 16);
	const ring = new THREE.Mesh(ringGeo, bandMat);
	ring.position.set(0, 2.65, 0);
	ring.rotation.x = Math.PI / 2;
	group.add(ring);

	// Scale up by 1.8x for distinct visibility from ship deck
	group.scale.set(1.8, 1.8, 1.8);

	if (typeof window !== 'undefined') {
		preloadGoldenCrateModel().then((template) => {
			if (template && group.userData.useGLTF !== true) {
				applyCrateGLTFModel(group, template, true);
			}
		});
	}

	return group;
}
