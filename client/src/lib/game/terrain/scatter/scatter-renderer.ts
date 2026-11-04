import * as THREE from 'three';
import type { ScatterInstance } from './scatter-types';
import type { ScatterKit } from './scatter-kit';

export interface ScatterRendererResult {
	group: THREE.Group;
	drawCalls: number;
	totalInstances: number;
	meshMap: Map<string, THREE.InstancedMesh>;
}

/**
 * Builds an efficient instanced rendering group from planned scatter instances.
 * Each distinct asset is rendered in a single draw call via THREE.InstancedMesh.
 */
export function renderIslandScatter(
	instances: ScatterInstance[],
	kit: ScatterKit
): ScatterRendererResult {
	const group = new THREE.Group();
	group.name = 'Island_Scatter_Root';

	// Group instances by clean asset name
	const byAsset = new Map<string, ScatterInstance[]>();
	for (const inst of instances) {
		const list = byAsset.get(inst.assetName) ?? [];
		list.push(inst);
		byAsset.set(inst.assetName, list);
	}

	const dummy = new THREE.Object3D();
	const meshMap = new Map<string, THREE.InstancedMesh>();
	let drawCalls = 0;
	let totalPlaced = 0;

	for (const [assetName, items] of byAsset.entries()) {
		const geo = kit.get(assetName);
		if (!geo) {
			console.warn(`[ScatterRenderer] Asset not found in kit: ${assetName}`);
			continue;
		}

		const count = items.length;
		const instMesh = new THREE.InstancedMesh(geo, kit.material, count);
		instMesh.name = `Instanced_${assetName}`;
		instMesh.castShadow = true;
		instMesh.receiveShadow = true;

		for (let i = 0; i < count; i++) {
			const item = items[i];

			// Three.js scene coordinates: [x, y, -z]
			dummy.position.set(item.x, item.y, -item.z);

			// Rotation: Yaw around Y, pitch around X, roll around Z
			dummy.rotation.set(item.pitchRad, item.yawRad, item.rollRad, 'YXZ');

			// Uniform scale
			dummy.scale.set(item.scale, item.scale, item.scale);

			dummy.updateMatrix();
			instMesh.setMatrixAt(i, dummy.matrix);
		}

		instMesh.instanceMatrix.needsUpdate = true;
		instMesh.computeBoundingBox();
		instMesh.computeBoundingSphere();

		group.add(instMesh);
		meshMap.set(assetName, instMesh);
		drawCalls++;
		totalPlaced += count;
	}

	return {
		group,
		drawCalls,
		totalInstances: totalPlaced,
		meshMap
	};
}

