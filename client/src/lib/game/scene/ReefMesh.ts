import * as THREE from 'three';
import { worldToScene } from './coords';

export interface ReefConfig {
	id: number;
	x: number;
	z: number;
	radius: number;
}

export class ReefMesh {
	public readonly group: THREE.Group;
	public readonly config: ReefConfig;

	constructor(config: ReefConfig) {
		this.config = config;
		this.group = new THREE.Group();

		const scenePos = worldToScene(config.x, config.z);
		this.group.position.set(scenePos.x, 0, scenePos.z);

		const r = config.radius;
		const seed = config.id * 2.314;

		// 1. Jagged Submerged Granite Crags (peaking at Y = -0.5m)
		const rockMat = new THREE.MeshStandardMaterial({
			color: 0x3d3a37, // Weathered dark sea-washed volcanic rock
			roughness: 0.9,
			metalness: 0.2,
			flatShading: true
		});

		// Cluster of low-poly rocky crags
		const cragCount = Math.max(6, Math.min(16, Math.floor(r * 0.12)));
		for (let i = 0; i < cragCount; i++) {
			const angle = i * 2.399963 + seed; // Golden ratio spiral
			const dist = r * (0.2 + 0.65 * Math.abs(Math.sin(i * 7 + seed)));

			const cragRadius = Math.max(4.0, (r * 0.25) * (0.6 + 0.5 * Math.abs(Math.cos(i * 11 + seed))));
			const cragHeight = cragRadius * 1.8;

			// Dodecahedron / cone crag
			const cragGeo = new THREE.DodecahedronGeometry(cragRadius, 0);
			const crag = new THREE.Mesh(cragGeo, rockMat);

			// Scale non-uniformly to form jagged teeth
			crag.scale.set(
				0.8 + 0.4 * Math.sin(i * 3),
				1.2 + 0.5 * Math.cos(i * 5),
				0.8 + 0.4 * Math.cos(i * 3)
			);

			// Top of crag sits right below water surface (y = -0.45m to -0.9m)
			const topY = -0.45 - 0.45 * Math.abs(Math.sin(i * 13));
			crag.position.set(Math.cos(angle) * dist, topY - cragHeight * 0.4, Math.sin(angle) * dist);
			crag.rotation.set(angle * 0.3, angle, (i * Math.PI) / 4);
			crag.receiveShadow = true;
			this.group.add(crag);
		}

		// 2. Breaking Surf Waterline Ring (Warning foam around rocky hazards)
		const surfGeo = new THREE.RingGeometry(r * 0.4, r * 1.05, 36);
		surfGeo.rotateX(-Math.PI / 2);
		const surfMat = new THREE.MeshStandardMaterial({
			color: 0xdff9fb, // Crisp white frothy breaker foam
			transparent: true,
			opacity: 0.65,
			roughness: 0.4
		});
		const surf = new THREE.Mesh(surfGeo, surfMat);
		surf.position.y = 0.12;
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

