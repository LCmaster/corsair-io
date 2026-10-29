import * as THREE from 'three';
import { worldToScene } from './coords';

interface ActivePuff {
	mesh: THREE.Mesh;
	startTime: number;
	duration: number;
}

export class WaterPlungePuffManager {
	private readonly group: THREE.Group;
	private readonly pool: THREE.Mesh[] = [];
	private readonly activePuffs: ActivePuff[] = [];
	private readonly ringGeo: THREE.RingGeometry;
	private readonly matTemplate: THREE.MeshBasicMaterial;

	constructor(scene: THREE.Scene) {
		this.group = new THREE.Group();
		this.group.name = 'PlungePuffs';
		scene.add(this.group);

		// Flat water-surface foam ring
		this.ringGeo = new THREE.RingGeometry(0.8, 1.4, 24);
		this.ringGeo.rotateX(-Math.PI / 2);

		this.matTemplate = new THREE.MeshBasicMaterial({
			color: 0xebf9ff, // Crisp white-aqua foam froth
			transparent: true,
			opacity: 0.85,
			side: THREE.DoubleSide,
			depthWrite: false
		});
	}

	spawn(worldX: number, worldZ: number, durationSec = 0.45): void {
		let mesh = this.pool.pop();
		if (!mesh) {
			mesh = new THREE.Mesh(this.ringGeo, this.matTemplate.clone());
		}

		const scenePos = worldToScene(worldX, worldZ);
		mesh.position.set(scenePos.x, 0.15, scenePos.z);
		mesh.scale.set(0.6, 0.6, 0.6);
		(mesh.material as THREE.MeshBasicMaterial).opacity = 0.85;
		mesh.visible = true;

		this.group.add(mesh);
		this.activePuffs.push({
			mesh,
			startTime: performance.now(),
			duration: durationSec * 1000
		});
	}

	update(now = performance.now()): void {
		for (let i = this.activePuffs.length - 1; i >= 0; i--) {
			const puff = this.activePuffs[i];
			const elapsed = now - puff.startTime;
			const progress = elapsed / puff.duration;

			if (progress >= 1.0) {
				// Recycle to pool
				puff.mesh.visible = false;
				this.group.remove(puff.mesh);
				this.pool.push(puff.mesh);
				this.activePuffs.splice(i, 1);
			} else {
				// Expand from 0.6x to 2.8x scale and fade out
				const scale = 0.6 + progress * 2.2;
				puff.mesh.scale.set(scale, 1.0, scale);
				(puff.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1.0 - progress);
			}
		}
	}

	dispose(): void {
		this.ringGeo.dispose();
		this.matTemplate.dispose();
		for (const mesh of this.pool) {
			(mesh.material as THREE.Material).dispose();
		}
		for (const puff of this.activePuffs) {
			(puff.mesh.material as THREE.Material).dispose();
		}
		this.activePuffs.length = 0;
		this.pool.length = 0;
		if (this.group.parent) {
			this.group.parent.remove(this.group);
		}
	}
}

