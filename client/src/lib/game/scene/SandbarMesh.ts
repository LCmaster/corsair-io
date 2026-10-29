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
		const seed = config.id * 1.618;

		// 1. Organic Crescent Submerged Shoal (rests at Y = -0.6m beneath water surface)
		const segmentsR = 16;
		const segmentsTheta = 48;
		const vertices: number[] = [];
		const indices: number[] = [];

		// Generate organic deformed radial grid
		for (let i = 0; i <= segmentsR; i++) {
			const normR = i / segmentsR; // 0 to 1
			for (let j = 0; j <= segmentsTheta; j++) {
				const theta = (j / segmentsTheta) * Math.PI * 2;

				// Crescent organic perturbation: wider on one side, tapered on flanks
				const crescent = 0.85 + 0.22 * Math.cos(theta + seed) + 0.08 * Math.sin(2 * theta + seed);
				const currentR = normR * r * crescent;

				const x = Math.cos(theta) * currentR;
				const z = Math.sin(theta) * currentR;

				// Smooth parabolic mound: peak at center (y = -0.55m), slopes to -2.8m at edges
				const y = -0.55 - Math.pow(normR, 1.8) * 2.25;

				vertices.push(x, y, z);
			}
		}

		for (let i = 0; i < segmentsR; i++) {
			for (let j = 0; j < segmentsTheta; j++) {
				const a = i * (segmentsTheta + 1) + j;
				const b = (i + 1) * (segmentsTheta + 1) + j;
				const c = (i + 1) * (segmentsTheta + 1) + (j + 1);
				const d = i * (segmentsTheta + 1) + (j + 1);

				if (i === 0) {
					// Apex center cap (single CCW triangle)
					indices.push(a, c, b);
				} else {
					// CCW winding order for upward-facing front normals
					indices.push(a, d, b);
					indices.push(d, c, b);
				}
			}
		}

		const shoalGeo = new THREE.BufferGeometry();
		shoalGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
		shoalGeo.setIndex(indices);
		shoalGeo.computeVertexNormals();

		const shoalMat = new THREE.MeshStandardMaterial({
			color: 0xdec68b, // Warm golden Caribbean shoal sand
			roughness: 0.88,
			metalness: 0.05,
			flatShading: true
		});
		const shoalMesh = new THREE.Mesh(shoalGeo, shoalMat);
		shoalMesh.receiveShadow = true;
		this.group.add(shoalMesh);

		// 2. Translucent Turquoise Shoal Surf Foam Rim along the crest
		const surfGeo = new THREE.RingGeometry(r * 0.45, r * 0.95, 48);
		surfGeo.rotateX(-Math.PI / 2);
		const surfMat = new THREE.MeshStandardMaterial({
			color: 0xa7ffeb, // Luminous aqua turquoise surf foam
			transparent: true,
			opacity: 0.5,
			roughness: 0.3
		});
		const surf = new THREE.Mesh(surfGeo, surfMat);
		surf.position.y = 0.1; // Floats right at surface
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
