import * as THREE from 'three';
import { SalvageHookMesh } from './SalvageHookMesh';
import { createWoodenCrateMesh, createGoldenCrateMesh } from './CrateMesh';
import { worldToScene } from './coords';
import { sampleWaveHeight } from './Ocean';
import type { CrateSnapshot } from '$lib/network/decoders';

export class CrateManager {
	public readonly crateMeshes = new Map<number, THREE.Object3D>();
	public readonly crateEmergenceTimes = new Map<number, number>();
	public readonly salvageHook: SalvageHookMesh;

	private activeReelCrateId: number | null = null;
	private activeReelCrateMesh: THREE.Object3D | null = null;
	private readonly upVec = new THREE.Vector3(0, 1, 0);

	constructor(private readonly scene: THREE.Scene) {
		this.salvageHook = new SalvageHookMesh();
		this.scene.add(this.salvageHook.group);
	}

	public isReeling(): boolean {
		return this.salvageHook.isReeling();
	}

	public triggerSalvageReel(
		crateId: number,
		crateX: number,
		crateZ: number,
		selfWorldPos: { x: number; z: number }
	): void {
		this.activeReelCrateId = crateId;
		const existingMesh = this.crateMeshes.get(crateId);
		if (existingMesh) {
			this.activeReelCrateMesh = existingMesh;
		}

		this.salvageHook.startReel(selfWorldPos.x, selfWorldPos.z, crateX, crateZ, 0.45, () => {
			this.activeReelCrateId = null;
			if (this.activeReelCrateMesh) {
				this.scene.remove(this.activeReelCrateMesh);
				this.activeReelCrateMesh.traverse((child) => {
					if (child instanceof THREE.Mesh) {
						child.geometry?.dispose();
						if (Array.isArray(child.material)) {
							child.material.forEach((m) => m.dispose());
						} else if (child.material) {
							child.material.dispose();
						}
					}
				});
				this.crateMeshes.delete(crateId);
				this.activeReelCrateMesh = null;
			}
		});
	}

	public triggerSalvageMiss(
		targetX: number,
		targetZ: number,
		selfWorldPos: { x: number; z: number },
		onSplash: (splashX: number, splashZ: number) => void
	): void {
		this.salvageHook.startMissZip(selfWorldPos.x, selfWorldPos.z, targetX, targetZ, 0.65, () => {
			onSplash(targetX, targetZ);
		});
	}

	public update(
		now: number,
		elapsed: number,
		activeCrates: Map<number, CrateSnapshot>,
		selfWorldPos: { x: number; z: number }
	): void {
		const shipScene = worldToScene(selfWorldPos.x, selfWorldPos.z);
		const isHookReeling = this.salvageHook.isReeling();

		// 1. Position and animate active floating crates
		for (const crate of activeCrates.values()) {
			let cMesh = this.crateMeshes.get(crate.id);
			const isGolden = !!crate.isGolden;

			if (!cMesh) {
				cMesh = isGolden ? createGoldenCrateMesh() : createWoodenCrateMesh();
				this.scene.add(cMesh);
				this.crateMeshes.set(crate.id, cMesh);
				this.crateEmergenceTimes.set(crate.id, elapsed);
			}

			// If crate is actively being reeled in by salvage hook, attach to grapnel position
			if (isHookReeling && crate.id === this.activeReelCrateId) {
				const hookPos = this.salvageHook.getGrapnelPosition();
				cMesh.position.set(hookPos.x, Math.max(0.2, hookPos.y - 0.4), hookPos.z);
				cMesh.lookAt(shipScene.x, hookPos.y, shipScene.z);
				continue;
			}

			const crateScene = worldToScene(crate.x, crate.z);
			const { y: waveY, normal } = sampleWaveHeight(crate.x, crate.z, elapsed);

			// Rest naturally on ocean wave surface with smooth subsurface emergence
			let emergenceOffsetY = 0;
			const spawnTime = this.crateEmergenceTimes.get(crate.id);
			if (spawnTime !== undefined) {
				const age = elapsed - spawnTime;
				if (age < 1.0) {
					emergenceOffsetY = -5.0 * (1.0 - age / 1.0);
				} else {
					this.crateEmergenceTimes.delete(crate.id);
				}
			}

			const yOffset = isGolden ? 0.2 : 0.35;
			cMesh.position.set(crateScene.x, waveY + yOffset + emergenceOffsetY, crateScene.z);

			// Tilt realistically with wave slope and gentle yaw rotation
			const tiltQ = new THREE.Quaternion().setFromUnitVectors(this.upVec, normal);
			const yawAngle = ((crate.id * 37) % 360) * (Math.PI / 180) + elapsed * 0.15;
			const yawQ = new THREE.Quaternion().setFromAxisAngle(this.upVec, yawAngle);
			cMesh.quaternion.multiplyQuaternions(tiltQ, yawQ);
		}

		// Handle active reeling crate if server snapshot removed it from activeCrates early
		if (isHookReeling && this.activeReelCrateId !== null && this.activeReelCrateMesh) {
			const hookPos = this.salvageHook.getGrapnelPosition();
			this.activeReelCrateMesh.position.set(hookPos.x, Math.max(0.2, hookPos.y - 0.4), hookPos.z);
			this.activeReelCrateMesh.lookAt(shipScene.x, hookPos.y, shipScene.z);
		}

		// 2. Remove despawned crates
		for (const [id, cMesh] of this.crateMeshes.entries()) {
			if (!activeCrates.has(id)) {
				if (isHookReeling && id === this.activeReelCrateId) {
					continue;
				}
				this.scene.remove(cMesh);
				cMesh.traverse((child) => {
					if (child instanceof THREE.Mesh) {
						child.geometry?.dispose();
						if (Array.isArray(child.material)) {
							child.material.forEach((m) => m.dispose());
						} else if (child.material) {
							child.material.dispose();
						}
					}
				});
				this.crateMeshes.delete(id);
				this.crateEmergenceTimes.delete(id);
			}
		}

		// 3. Update salvage hook cable and grapnel physics
		this.salvageHook.update(selfWorldPos.x, selfWorldPos.z, now);
	}

	public dispose(): void {
		this.salvageHook.dispose();
		for (const cMesh of this.crateMeshes.values()) {
			this.scene.remove(cMesh);
			cMesh.traverse((child) => {
				if (child instanceof THREE.Mesh) {
					child.geometry?.dispose();
					if (Array.isArray(child.material)) {
						child.material.forEach((m) => m.dispose());
					} else if (child.material) {
						child.material.dispose();
					}
				}
			});
		}
		this.crateMeshes.clear();
		this.crateEmergenceTimes.clear();
	}
}
