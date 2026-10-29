import * as THREE from 'three';

interface FlashPuff {
	mesh: THREE.Group;
	flashMesh: THREE.Mesh;
	smokeMesh: THREE.Mesh;
	flashMat: THREE.MeshBasicMaterial;
	smokeMat: THREE.MeshBasicMaterial;
	startTime: number;
	duration: number;
	active: boolean;
}

export class CannonFlashPuffManager {
	private readonly pool: FlashPuff[] = [];
	private readonly scene: THREE.Scene;

	constructor(scene: THREE.Scene, initialPoolSize = 6) {
		this.scene = scene;
		for (let i = 0; i < initialPoolSize; i++) {
			this.pool.push(this.createPuff());
		}
	}

	private createPuff(): FlashPuff {
		const group = new THREE.Group();
		group.visible = false;

		// 1. Muzzle Flash Star / Disc (Bright Golden Orange)
		const flashGeo = new THREE.CircleGeometry(1.2, 8);
		const flashMat = new THREE.MeshBasicMaterial({
			color: 0xffaa00,
			transparent: true,
			opacity: 1.0,
			side: THREE.DoubleSide,
			depthWrite: false
		});
		const flashMesh = new THREE.Mesh(flashGeo, flashMat);
		group.add(flashMesh);

		// 2. Cartoon Billowing White Smoke Cloud
		const smokeGeo = new THREE.DodecahedronGeometry(1.0, 1);
		const smokeMat = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: 0.8,
			depthWrite: false
		});
		const smokeMesh = new THREE.Mesh(smokeGeo, smokeMat);
		group.add(smokeMesh);

		this.scene.add(group);

		return {
			mesh: group,
			flashMesh,
			smokeMesh,
			flashMat,
			smokeMat,
			startTime: 0,
			duration: 350,
			active: false
		};
	}

	spawn(sceneX: number, sceneY: number, sceneZ: number): void {
		let puff = this.pool.find((p) => !p.active);
		if (!puff) {
			puff = this.createPuff();
			this.pool.push(puff);
		}

		puff.active = true;
		puff.startTime = performance.now();
		puff.mesh.position.set(sceneX, sceneY, sceneZ);
		puff.mesh.visible = true;

		puff.flashMesh.scale.set(1.0, 1.0, 1.0);
		puff.flashMat.opacity = 1.0;

		puff.smokeMesh.scale.set(0.6, 0.6, 0.6);
		puff.smokeMat.opacity = 0.75;
	}

	update(now: number): void {
		for (const puff of this.pool) {
			if (!puff.active) continue;

			const elapsed = now - puff.startTime;
			const progress = elapsed / puff.duration;

			if (progress >= 1.0) {
				puff.active = false;
				puff.mesh.visible = false;
				continue;
			}

			// Flash dissolves quickly in first 100ms
			const flashP = Math.min(1.0, elapsed / 100);
			puff.flashMat.opacity = 1.0 - flashP;
			const flashScale = 1.0 + flashP * 1.5;
			puff.flashMesh.scale.set(flashScale, flashScale, flashScale);

			// Smoke puffs outward and rises slightly
			const smokeScale = 0.8 + progress * 2.2;
			puff.smokeMesh.scale.set(smokeScale, smokeScale, smokeScale);
			puff.smokeMat.opacity = Math.max(0, 0.75 * (1.0 - progress));
			puff.smokeMesh.position.y = progress * 0.8;
		}
	}

	dispose(): void {
		for (const puff of this.pool) {
			this.scene.remove(puff.mesh);
			puff.flashMesh.geometry.dispose();
			puff.flashMat.dispose();
			puff.smokeMesh.geometry.dispose();
			puff.smokeMat.dispose();
		}
		this.pool.length = 0;
	}
}

