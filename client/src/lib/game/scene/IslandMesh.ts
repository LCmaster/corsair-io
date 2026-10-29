import * as THREE from 'three';
import { worldToScene } from './coords';

export interface IslandConfig {
	id: number;
	name: string;
	x: number;
	z: number;
	radius: number;
	dockRadius: number;
}

export class IslandMesh {
	public readonly group: THREE.Group;
	public readonly config: IslandConfig;

	constructor(config: IslandConfig) {
		this.config = config;
		this.group = new THREE.Group();

		const scenePos = worldToScene(config.x, config.z);
		this.group.position.set(scenePos.x, 0, scenePos.z);

		const r = config.radius;
		const dockR = config.dockRadius;

		// 1. Sandy Shore Base (beach gradient into water)
		const beachGeo = new THREE.CylinderGeometry(r * 0.92, r * 1.02, 4.0, 32);
		const beachMat = new THREE.MeshStandardMaterial({
			color: 0xdec68b, // Warm Caribbean sand
			roughness: 0.95,
			metalness: 0.05
		});
		const beach = new THREE.Mesh(beachGeo, beachMat);
		beach.position.y = 1.0;
		beach.receiveShadow = true;
		beach.castShadow = true;
		this.group.add(beach);

		// 2. Central Lush Tropical Highland Canopy
		const hillHeight = Math.min(45, Math.max(14, r * 0.16));
		const hillGeo = new THREE.CylinderGeometry(r * 0.55, r * 0.85, hillHeight, 24);
		const hillMat = new THREE.MeshStandardMaterial({
			color: 0x2e6b27, // Dense pirate jungle green
			roughness: 0.85,
			metalness: 0.1
		});
		const hill = new THREE.Mesh(hillGeo, hillMat);
		hill.position.y = 2.0 + hillHeight / 2;
		hill.receiveShadow = true;
		hill.castShadow = true;
		this.group.add(hill);

		// 3. Rocky Summit Peak
		const peakGeo = new THREE.ConeGeometry(r * 0.38, hillHeight * 0.75, 16);
		const peakMat = new THREE.MeshStandardMaterial({
			color: 0x5a534c, // Weathered volcanic stone
			roughness: 0.9,
			metalness: 0.15
		});
		const peak = new THREE.Mesh(peakGeo, peakMat);
		peak.position.y = 2.0 + hillHeight + (hillHeight * 0.75) / 2;
		peak.receiveShadow = true;
		peak.castShadow = true;
		this.group.add(peak);

		// 4. Low-Poly Palm Trees (deterministic scatter around the beach perimeter)
		const treeCount = Math.min(18, Math.max(8, Math.floor(r * 0.08)));
		const trunkGeo = new THREE.CylinderGeometry(0.3, 0.5, 6, 6);
		const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.9 });

		const frondGeo = new THREE.ConeGeometry(2.5, 2.5, 6);
		const frondMat = new THREE.MeshStandardMaterial({
			color: 0x388e3c,
			roughness: 0.7,
			flatShading: true
		});

		for (let i = 0; i < treeCount; i++) {
			// Deterministic pseudo-random angle and distance
			const angle = (i * 2.399963) + (config.id * 1.618); // Golden ratio spiral
			const dist = r * (0.68 + 0.18 * Math.abs(Math.sin(i * 13 + config.id)));

			const treeGroup = new THREE.Group();
			treeGroup.position.set(Math.cos(angle) * dist, 2.5, Math.sin(angle) * dist);

			// Slightly lean the tree outward
			treeGroup.rotation.y = angle;
			treeGroup.rotation.z = -0.15;

			const trunk = new THREE.Mesh(trunkGeo, trunkMat);
			trunk.position.y = 3;
			trunk.castShadow = true;
			treeGroup.add(trunk);

			const fronds = new THREE.Mesh(frondGeo, frondMat);
			fronds.position.y = 6.2;
			fronds.castShadow = true;
			treeGroup.add(fronds);

			this.group.add(treeGroup);
		}

		// 5. Docking Zone Perimeter Ring (Golden-brass dotted mooring line at dockRadius)
		const segments = 48;
		const dockPts: THREE.Vector3[] = [];
		for (let i = 0; i <= segments; i++) {
			const theta = (i / segments) * Math.PI * 2;
			dockPts.push(new THREE.Vector3(Math.cos(theta) * dockR, 0.4, Math.sin(theta) * dockR));
		}
		const dockGeo = new THREE.BufferGeometry().setFromPoints(dockPts);
		const dockMat = new THREE.LineDashedMaterial({
			color: 0xd4af37, // Burnished brass/gold
			linewidth: 2,
			scale: 1,
			dashSize: 15,
			gapSize: 8,
			transparent: true,
			opacity: 0.85
		});
		const dockLine = new THREE.Line(dockGeo, dockMat);
		dockLine.computeLineDistances();
		this.group.add(dockLine);

		// 6. Floating Mooring Barrels at Cardinal Ports of Docking Ring
		const barrelGeo = new THREE.CylinderGeometry(1.2, 1.2, 2.2, 8);
		const barrelMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.8 });
		for (let i = 0; i < 4; i++) {
			const bAngle = (i * Math.PI) / 2 + (config.id * 0.5);
			const barrel = new THREE.Mesh(barrelGeo, barrelMat);
			barrel.position.set(Math.cos(bAngle) * dockR, 0.5, Math.sin(bAngle) * dockR);
			barrel.castShadow = true;
			this.group.add(barrel);
		}
	}

	dispose(): void {
		this.group.traverse((obj) => {
			if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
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
