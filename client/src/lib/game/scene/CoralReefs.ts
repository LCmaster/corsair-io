import * as THREE from 'three';
import { worldToScene } from './coords';
import type { TerrainItem } from './Ocean';

const CORAL_COLORS = [
	0xff8a80, // Coral pink
	0xce93d8, // Lilac purple
	0x80cbc4, // Seafoam green
	0xffab91, // Deep peach orange
	0xffd54f  // Golden sea fan
];

export class CoralReefs {
	public readonly group: THREE.Group;
	private readonly instancedMeshes: THREE.InstancedMesh[] = [];
	private readonly materials: THREE.MeshStandardMaterial[] = [];
	private readonly geometries: THREE.BufferGeometry[] = [];

	constructor(maxInstancesPerType = 120) {
		this.group = new THREE.Group();

		// 1. Brain coral (deformed icosahedron)
		const brainGeo = new THREE.IcosahedronGeometry(2.0, 1);
		this.geometries.push(brainGeo);

		// 2. Branching coral (tapered cylinder)
		const branchGeo = new THREE.CylinderGeometry(0.5, 1.2, 3.5, 6);
		this.geometries.push(branchGeo);

		// 3. Sea boulder
		const rockGeo = new THREE.DodecahedronGeometry(2.5, 1);
		this.geometries.push(rockGeo);

		// Create instanced meshes for each coral type and palette
		for (let i = 0; i < this.geometries.length; i++) {
			const color = CORAL_COLORS[i % CORAL_COLORS.length];
			const mat = new THREE.MeshStandardMaterial({
				color,
				roughness: 0.85,
				metalness: 0.1,
				flatShading: true
			});
			this.materials.push(mat);

			const imesh = new THREE.InstancedMesh(this.geometries[i], mat, maxInstancesPerType);
			imesh.count = 0;
			imesh.castShadow = false;
			imesh.receiveShadow = true;
			this.instancedMeshes.push(imesh);
			this.group.add(imesh);
		}
	}

	setTerrain(terrains: TerrainItem[]): void {
		const dummy = new THREE.Object3D();
		const maxPerMesh = 120;
		let instanceIndex = 0;

		for (const terrain of terrains) {
			const scenePos = worldToScene(terrain.x, terrain.z);
			const reefRadius = terrain.radius + 15;
			const clusterCount = 14;

			for (let c = 0; c < clusterCount; c++) {
				if (instanceIndex >= maxPerMesh) break;

				const angle = (c / clusterCount) * Math.PI * 2 + (c % 3) * 0.4;
				const dist = reefRadius + ((c * 17) % 35);
				const x = scenePos.x + Math.cos(angle) * dist;
				const z = scenePos.z + Math.sin(angle) * dist;
				const y = -4.5 + (c % 3) * 0.6; // Submerged beneath the water surface (-4.5 to -3.3)

				dummy.position.set(x, y, z);
				const scale = 0.8 + ((c * 7) % 10) * 0.12;
				dummy.scale.set(scale, scale * (0.8 + (c % 2) * 0.4), scale);
				dummy.rotation.set((c % 4) * 0.2, angle, (c % 3) * 0.15);
				dummy.updateMatrix();

				const meshIdx = c % this.instancedMeshes.length;
				this.instancedMeshes[meshIdx].setMatrixAt(instanceIndex, dummy.matrix);
				instanceIndex++;
			}
		}

		for (const imesh of this.instancedMeshes) {
			imesh.count = Math.min(instanceIndex, maxPerMesh);
			imesh.instanceMatrix.needsUpdate = true;
		}
	}

	dispose(): void {
		for (const g of this.geometries) g.dispose();
		for (const m of this.materials) m.dispose();
		for (const im of this.instancedMeshes) im.dispose();
	}
}
