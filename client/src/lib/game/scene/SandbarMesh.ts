import * as THREE from 'three';
import { worldToScene } from './coords';

export interface SandbarConfig {
	id: number;
	x: number;
	z: number;
	radius: number;
}

export class SandbarMesh {
	public readonly group: THREE.Group;
	public readonly config: SandbarConfig;

	constructor(config: SandbarConfig) {
		this.config = config;
		this.group = new THREE.Group();

		const scenePos = worldToScene(config.x, config.z);
		this.group.position.set(scenePos.x, 0, scenePos.z);

		const r = config.radius;

		// 1. Submerged Sandbank (disc sitting just below water surface)
		const sandGeo = new THREE.CylinderGeometry(r * 0.9, r, 2.0, 32);
		const sandMat = new THREE.MeshStandardMaterial({
			color: 0xdec68b, // Pale shoal sand
			roughness: 0.9,
			metalness: 0.05
		});
		const sand = new THREE.Mesh(sandGeo, sandMat);
		sand.position.y = -0.5; // Top surface at y = 0.5 (just touching/breaking waves)
		sand.receiveShadow = true;
		this.group.add(sand);

		// 2. Translucent Turquoise Shoal Surf Foam Rim
		const surfGeo = new THREE.RingGeometry(r * 0.75, r * 1.05, 32);
		surfGeo.rotateX(-Math.PI / 2);
		const surfMat = new THREE.MeshStandardMaterial({
			color: 0x80deea, // Light Caribbean turquoise
			transparent: true,
			opacity: 0.45,
			roughness: 0.2
		});
		const surf = new THREE.Mesh(surfGeo, surfMat);
		surf.position.y = 0.15; // Floats right at water surface
		this.group.add(surf);
	}

	dispose(): void {
		this.group.traverse((obj) => {
			if (obj instanceof THREE.Mesh) {
				obj.geometry.dispose();
				if (Array.isArray(obj.material)) {
					obj.material.forEach((m) => m.dispose());
				} else {
					obj.material.dispose();
				}
			}
		});
	}
}
