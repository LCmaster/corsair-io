import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { cleanScatterAssetName } from './scatter-assets';

export interface ScatterKit {
	geometries: Map<string, THREE.BufferGeometry>;
	material: THREE.Material;
	has(assetName: string): boolean;
	get(assetName: string): THREE.BufferGeometry | undefined;
}

export function extractScatterKitFromGLTF(
	gltfScene: THREE.Group,
	sharedMaterial?: THREE.Material
): ScatterKit {
	const geometries = new Map<string, THREE.BufferGeometry>();

	const material =
		sharedMaterial ??
		new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: 0.8,
			metalness: 0.05,
			flatShading: true,
			side: THREE.DoubleSide
		});

	gltfScene.traverse((child) => {
		if (child instanceof THREE.Mesh && child.geometry) {
			const clean = cleanScatterAssetName(child.name);
			if (clean.startsWith('Scatter_')) {
				geometries.set(clean, child.geometry.clone());
			}
		}
	});

	return {
		geometries,
		material,
		has(assetName: string): boolean {
			const clean = cleanScatterAssetName(assetName);
			return geometries.has(clean);
		},
		get(assetName: string): THREE.BufferGeometry | undefined {
			const clean = cleanScatterAssetName(assetName);
			return geometries.get(clean);
		}
	};
}

let cachedScatterKitPromise: Promise<ScatterKit> | null = null;

export async function loadScatterKit(
	url = '/models/scatter_pack_01.glb',
	loader?: GLTFLoader
): Promise<ScatterKit> {
	if (cachedScatterKitPromise) return cachedScatterKitPromise;

	cachedScatterKitPromise = new Promise<ScatterKit>((resolve, reject) => {
		const gltfLoader = loader ?? new GLTFLoader();
		gltfLoader.load(
			url,
			(gltf) => {
				try {
					const kit = extractScatterKitFromGLTF(gltf.scene);
					resolve(kit);
				} catch (err) {
					reject(err);
				}
			},
			undefined,
			(error) => reject(error)
		);
	});

	return cachedScatterKitPromise;
}

