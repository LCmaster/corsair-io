import * as THREE from 'three';
import { CannonballView } from './CannonballView';
import { WaterPlungePuffManager } from './WaterPlungePuff';
import { CannonFlashPuffManager } from './CannonFlashPuff';
import { DamageBillboardManager } from './DamageBillboard';
import { sceneToWorld, worldToScene } from './coords';
import { sampleWaveHeight } from './Ocean';
import type { ProjectileSnapshot } from '$lib/network/decoders';

export class ProjectileManager {
	public readonly cannonballViews = new Map<number, CannonballView>();
	public readonly localPredictedCannonballs: CannonballView[] = [];
	public readonly plungePuffs: WaterPlungePuffManager;
	public readonly flashPuffs: CannonFlashPuffManager;
	public readonly damageBillboardManager: DamageBillboardManager;
	public onSplashCallback?: (x: number, z: number) => void;

	constructor(private readonly scene: THREE.Scene) {
		this.plungePuffs = new WaterPlungePuffManager(scene);
		this.flashPuffs = new CannonFlashPuffManager(scene);
		this.damageBillboardManager = new DamageBillboardManager(scene);
	}

	public triggerPlayerFire(
		gunwaleWorld: THREE.Vector3,
		aimYaw: number,
		aimPitchDist: number
	): void {
		// 1. Gunwale muzzle flash & smoke
		this.flashPuffs.spawn(gunwaleWorld.x, gunwaleWorld.y, gunwaleWorld.z);

		// 2. Canonical world coordinates
		const worldPos = sceneToWorld(gunwaleWorld.x, gunwaleWorld.z);

		// 3. Launch velocity towards aimYaw at 60 m/s
		const speed = 60.0;
		const vx = Math.sin(aimYaw) * speed;
		const vz = Math.cos(aimYaw) * speed;

		// 4. Instant local predicted visual cannonball
		const cView = new CannonballView(worldPos.x, worldPos.z, vx, vz, aimPitchDist);
		cView.onSplash = (splashX, splashZ) => {
			this.plungePuffs.spawn(splashX, splashZ);
			this.onSplashCallback?.(splashX, splashZ);
		};
		this.scene.add(cView.group);
		this.localPredictedCannonballs.push(cView);
	}

	public onCannonHit(x: number, z: number, damage: number, elapsed: number): void {
		const scenePos = worldToScene(x, z);
		const { y: waveY } = sampleWaveHeight(x, z, elapsed);
		this.damageBillboardManager.spawn(scenePos.x, waveY, scenePos.z, damage);
	}

	public onShipRepair(x: number, z: number, heal: number, elapsed: number): void {
		const scenePos = worldToScene(x, z);
		const { y: waveY } = sampleWaveHeight(x, z, elapsed);
		this.damageBillboardManager.spawnRepair(scenePos.x, waveY, scenePos.z, heal);
	}

	public update(
		now: number,
		dt: number,
		activeProjectiles: Map<number, ProjectileSnapshot>,
		selfShipId: number | null
	): void {
		// 1. Advance local predicted visual cannonballs
		for (let i = this.localPredictedCannonballs.length - 1; i >= 0; i--) {
			const cView = this.localPredictedCannonballs[i];
			const active = cView.step(dt);
			if (!active) {
				this.scene.remove(cView.group);
				cView.dispose();
				this.localPredictedCannonballs.splice(i, 1);
			}
		}

		// 2. Sync authoritative remote / verified cannonballs
		const activeProjIds = new Set<number>();
		for (const proj of activeProjectiles.values()) {
			// Suppress remote clone if our local predicted cannonball is already actively rendering it
			if (
				selfShipId !== null &&
				proj.ownerId === selfShipId &&
				this.localPredictedCannonballs.length > 0
			) {
				continue;
			}

			activeProjIds.add(proj.id);
			let cView = this.cannonballViews.get(proj.id);
			if (!cView) {
				cView = new CannonballView(proj.x, proj.z, proj.vx, proj.vz);
				cView.onSplash = (splashX, splashZ) => {
					this.plungePuffs.spawn(splashX, splashZ);
				};
				this.scene.add(cView.group);
				this.cannonballViews.set(proj.id, cView);
			}
			cView.update(proj.x, proj.z);
		}

		// 3. Advance active views & prune expired
		for (const [id, cView] of this.cannonballViews.entries()) {
			if (!activeProjIds.has(id)) {
				const active = cView.step(dt);
				if (!active) {
					this.scene.remove(cView.group);
					cView.dispose();
					this.cannonballViews.delete(id);
				}
			}
		}

		// 4. Update splash particles, muzzle flashes, and floating damage numbers
		this.plungePuffs.update(now);
		this.flashPuffs.update(now);
		this.damageBillboardManager.update(dt);
	}

	public dispose(): void {
		this.damageBillboardManager.dispose();
		this.plungePuffs.dispose();
		this.flashPuffs.dispose();

		for (const cView of this.cannonballViews.values()) {
			this.scene.remove(cView.group);
			cView.dispose();
		}
		this.cannonballViews.clear();

		for (const cView of this.localPredictedCannonballs) {
			this.scene.remove(cView.group);
			cView.dispose();
		}
		this.localPredictedCannonballs.length = 0;
	}
}
