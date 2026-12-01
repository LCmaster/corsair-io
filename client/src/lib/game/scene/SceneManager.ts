import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { EntityStore } from '$lib/game/entity_store';
import { CameraController, type CameraMode } from './CameraController';
import { RaftMesh, preloadRaftModel } from './RaftMesh';
import { SkiffMesh, preloadSkiffModel } from './SkiffMesh';
import { SloopMesh, preloadShipModel } from './SloopMesh';
import { GalleonMesh, preloadGalleonModel } from './GalleonMesh';
import { AimReticle } from './AimReticle';
import { CollisionDebugView } from './CollisionDebugView';
import { SinkingWreckManager } from './SinkingWreck';
import { worldToScene, sceneToWorld } from './coords';
import { normalizeAngle } from '../math';
import { WorldEnvironment } from './WorldEnvironment';
import { ProjectileManager } from './ProjectileManager';
import { CrateManager } from './CrateManager';
import { preloadCrateModels } from './CrateMesh';
import { soundEngine } from '$lib/game/audio/AudioController';

export type ShipType = 'raft' | 'skiff' | 'sloop' | 'galleon';
export type ShipMeshInstance = RaftMesh | SkiffMesh | SloopMesh | GalleonMesh;

export function isGalleonVariant(maxHealth: number): boolean {
	// War Galleon BaseHP = 450, Trade Galleon BaseHP = 400
	return maxHealth >= 380;
}

export function getShipVariantType(maxHealth: number): ShipType {
	if (maxHealth >= 380) return 'galleon';
	if (maxHealth > 100) return 'sloop';
	return 'raft';
}

export function createShipMesh(type: ShipType | boolean, isSelf: boolean): ShipMeshInstance {
	if (typeof type === 'boolean') {
		return type ? new GalleonMesh(isSelf) : new SloopMesh(isSelf);
	}
	switch (type) {
		case 'galleon':
			return new GalleonMesh(isSelf);
		case 'sloop':
			return new SloopMesh(isSelf);
		case 'skiff':
			return new SkiffMesh(isSelf);
		case 'raft':
		default:
			return new RaftMesh(isSelf);
	}
}

export interface SceneManagerOptions {
	canvas: HTMLCanvasElement;
	entityStore: EntityStore;
}

export interface Vec2D {
	x: number;
	z: number;
}

export interface Ray3D {
	origin: THREE.Vector3;
	direction: THREE.Vector3;
}

export class SceneManager {
	private readonly canvas: HTMLCanvasElement;
	private readonly entityStore: EntityStore;

	private readonly renderer: THREE.WebGLRenderer;
	private readonly scene: THREE.Scene;
	private readonly envRenderTarget: THREE.WebGLRenderTarget | null = null;
	private readonly camera: THREE.PerspectiveCamera;
	private readonly cameraController: CameraController;

	// Subsystem Managers
	private readonly environment: WorldEnvironment;
	private readonly projectileManager: ProjectileManager;
	private readonly crateManager: CrateManager;

	// Ships & Aim
	private selfShipMesh: ShipMeshInstance;
	private readonly remoteShipMeshes = new Map<number, ShipMeshInstance>();
	private readonly sinkingWreckManager: SinkingWreckManager;
	private readonly aimReticle: AimReticle;
	private readonly collisionDebug: CollisionDebugView;

	// State
	private onSelfSunkDone?: () => void;
	private isSelfSinking = false;
	private animFrameId: number | null = null;
	private lastFrameTime = performance.now();
	private readonly startTime = performance.now();
	private isDisposed = false;

	// Self ship active control inputs for visual heeling
	private selfRudder = 0;
	private selfThrottle = 0;

	constructor(options: SceneManagerOptions) {
		preloadRaftModel();
		preloadSkiffModel();
		preloadShipModel();
		preloadGalleonModel();
		preloadCrateModels();
		this.canvas = options.canvas;
		this.entityStore = options.entityStore;

		const width =
			this.canvas.clientWidth > 300
				? this.canvas.clientWidth
				: window.innerWidth || this.canvas.clientWidth || 800;
		const height =
			this.canvas.clientHeight > 150
				? this.canvas.clientHeight
				: window.innerHeight || this.canvas.clientHeight || 600;

		// 1. Renderer setup
		this.renderer = new THREE.WebGLRenderer({
			canvas: this.canvas,
			antialias: true,
			powerPreference: 'high-performance'
		});
		this.renderer.setSize(width, height);
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
		this.renderer.toneMappingExposure = 1.05;

		// 2. Scene & Camera setup
		this.scene = new THREE.Scene();
		const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
		const envRoom = new RoomEnvironment();
		this.envRenderTarget = pmremGenerator.fromScene(envRoom, 0.04);
		this.scene.environment = this.envRenderTarget.texture;
		this.scene.environmentIntensity = 0.55;
		envRoom.dispose();
		pmremGenerator.dispose();
		this.camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 3000);
		this.cameraController = new CameraController();

		// 3. Subsystem Controllers
		this.environment = new WorldEnvironment(this.scene);
		this.projectileManager = new ProjectileManager(this.scene);
		this.projectileManager.onSplashCallback = (x, z) => {
			const self = this.entityStore.getSelfState();
			soundEngine.playWaterSplash(x, z, self?.x ?? 0, self?.z ?? 0, self?.yaw ?? 0);
		};
		this.crateManager = new CrateManager(this.scene);

		// 4. Local Self Ship (Starter Raft)
		this.selfShipMesh = new RaftMesh(true);
		this.scene.add(this.selfShipMesh.group);
		this.scene.add(this.selfShipMesh.wake.mesh);

		// 5. Aim Reticle & Sinking Wrecks
		this.aimReticle = new AimReticle();
		this.scene.add(this.aimReticle.mesh);
		this.sinkingWreckManager = new SinkingWreckManager(this.scene);

		// 6. Collision Debug View
		this.collisionDebug = new CollisionDebugView(this.entityStore);
		this.scene.add(this.collisionDebug.group);

		// 7. Initialize Static World Terrain
		this.initTerrain();

		// 8. Start Rendering Loop
		this.startRenderLoop();
	}

	public toggleCollisionDebug(): boolean {
		const isNowEnabled = this.collisionDebug.toggle();
		return isNowEnabled;
	}

	public initTerrain(): void {
		this.environment.initTerrain(this.entityStore);
		if (this.collisionDebug.isEnabled()) {
			this.collisionDebug.rebuild();
		}
	}

	public getCameraRay(normalizedX: number, normalizedY: number): Ray3D {
		const raycaster = new THREE.Raycaster();
		raycaster.setFromCamera(new THREE.Vector2(normalizedX, normalizedY), this.camera);
		return {
			origin: new THREE.Vector3(
				raycaster.ray.origin.x,
				raycaster.ray.origin.y,
				-raycaster.ray.origin.z
			),
			direction: new THREE.Vector3(
				raycaster.ray.direction.x,
				raycaster.ray.direction.y,
				-raycaster.ray.direction.z
			)
		};
	}

	public getSelfPosition(): Vec2D {
		const pos = this.selfShipMesh.group.position;
		return sceneToWorld(pos.x, pos.z);
	}

	public setSelfShipType(type: ShipType): void {
		let currentType: ShipType = 'raft';
		if (this.selfShipMesh instanceof GalleonMesh) {
			currentType = 'galleon';
		} else if (this.selfShipMesh instanceof SloopMesh) {
			currentType = 'sloop';
		} else if (this.selfShipMesh instanceof SkiffMesh) {
			currentType = 'skiff';
		}
		if (type === currentType) return;

		this.scene.remove(this.selfShipMesh.group);
		this.scene.remove(this.selfShipMesh.wake.mesh);
		this.selfShipMesh.dispose();

		this.selfShipMesh = createShipMesh(type, true);
		this.scene.add(this.selfShipMesh.group);
		this.scene.add(this.selfShipMesh.wake.mesh);
	}

	public handleResize(width: number, height: number): void {
		if (height === 0) return;
		this.camera.aspect = width / height;
		this.camera.updateProjectionMatrix();
		this.renderer.setSize(width, height);
	}

	public setCameraOrbit(deltaYaw: number): void {
		this.cameraController.addOrbitYaw(deltaYaw);
	}

	public setPointerScreenPosition(normX: number, normY: number): void {
		this.cameraController.setPointerScreenPosition(normX, normY);
	}

	public resetCameraOrbit(): void {
		this.cameraController.resetOrbit();
	}

	public setSelfControls(rudder: number, throttle: number): void {
		this.selfRudder = rudder;
		this.selfThrottle = throttle;
	}

	public toggleCameraMode(): CameraMode {
		const mode = this.cameraController.toggleMode();
		if (mode === 'chase') {
			this.resetCameraOrbit();
		}
		return mode;
	}

	public setCameraMode(mode: CameraMode): void {
		this.cameraController.setMode(mode);
		if (mode === 'chase') {
			this.resetCameraOrbit();
		}
	}

	public getCameraMode(): CameraMode {
		return this.cameraController.getMode();
	}

	public zoomCamera(delta: number): void {
		this.cameraController.zoom(delta);
	}

	public setAimMode(mode: 'cannon' | 'hook'): void {
		this.aimReticle.setMode(mode);
	}

	public updateAimReticle(
		worldX: number,
		worldZ: number,
		isValidArc: boolean,
		shipWorldX?: number,
		shipWorldZ?: number,
		isCrateLocked = false
	): void {
		const selfPos = this.getSelfPosition();
		const sx = shipWorldX ?? selfPos.x;
		const sz = shipWorldZ ?? selfPos.z;
		this.aimReticle.update(worldX, worldZ, isValidArc, sx, sz, isCrateLocked);
	}

	public triggerPlayerFire(aimYaw: number, aimPitchDist: number, side: 'port' | 'starboard'): void {
		const gunwaleWorld = this.selfShipMesh.getGunwaleWorldPos(side);
		this.projectileManager.triggerPlayerFire(gunwaleWorld, aimYaw, aimPitchDist);

		const self = this.entityStore.getSelfState();
		const worldPos = sceneToWorld(gunwaleWorld.x, gunwaleWorld.z);
		soundEngine.playCannonBlast(worldPos.x, worldPos.z, self?.x ?? 0, self?.z ?? 0, self?.yaw ?? 0);
	}

	public triggerSalvageReel(crateId: number, crateX: number, crateZ: number): void {
		const selfPos = this.getSelfPosition();
		this.crateManager.triggerSalvageReel(crateId, crateX, crateZ, selfPos);
	}

	public triggerSalvageMiss(targetX: number, targetZ: number): void {
		const selfPos = this.getSelfPosition();
		this.crateManager.triggerSalvageMiss(targetX, targetZ, selfPos, (splashX, splashZ) => {
			this.projectileManager.plungePuffs.spawn(splashX, splashZ);
		});
	}

	private startRenderLoop(): void {
		const animate = () => {
			if (this.isDisposed) return;
			this.animFrameId = requestAnimationFrame(animate);
			this.render();
		};
		animate();
	}

	private render(): void {
		const now = performance.now();
		const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
		this.lastFrameTime = now;
		const elapsed = (now - this.startTime) / 1000;

		// 1. Sample interpolated poses for remote ships (~100ms in past)
		const sampled = this.entityStore.getBuffer().sample(now - 100);

		// 2. Update Self ship pose
		const selfState = this.entityStore.getSelfState();
		let targetX = 0;
		let targetZ = 0;
		let targetHeading = 0;

		if (selfState) {
			const targetType = getShipVariantType(selfState.maxHealth);
			let currentType: ShipType = 'raft';
			if (this.selfShipMesh instanceof GalleonMesh) {
				currentType = 'galleon';
			} else if (this.selfShipMesh instanceof SloopMesh) {
				currentType = 'sloop';
			} else if (this.selfShipMesh instanceof SkiffMesh) {
				currentType = 'skiff';
			}
			if (targetType !== currentType) {
				this.setSelfShipType(targetType);
			}

			const selfPose = sampled?.ships.find((s) => s.id === selfState.shipId);
			if (selfPose) {
				targetX = selfPose.x;
				targetZ = selfPose.z;
				targetHeading = selfPose.heading;
			} else {
				targetX = selfState.x;
				targetZ = selfState.z;
				targetHeading = selfState.yaw;
			}

			this.selfShipMesh.setHealth(selfState.health, selfState.maxHealth);
			this.selfShipMesh.billboard.update('You', selfState.health, selfState.maxHealth, 1);
		}

		const speed = selfState?.speed ?? 0;
		this.selfShipMesh.updatePose(
			targetX,
			targetZ,
			targetHeading,
			elapsed,
			this.selfRudder,
			speed,
			this.selfThrottle
		);

		// 3. Update Camera follow
		const targetScene = worldToScene(targetX, targetZ);
		const shipY = this.selfShipMesh.group.position.y;

		if (this.cameraController.getMode() === 'chase') {
			const pivotX = targetScene.x;
			const pivotY = shipY + 2.5;
			const pivotZ = targetScene.z;

			const targetYaw = -targetHeading + this.cameraController.getPointerOffsetYaw();
			this.cameraController.setTargetOrbitYaw(targetYaw);
			this.cameraController.update(dt);

			const offset = this.cameraController.getSphericalOffset();
			const camX = pivotX + offset.x;
			const camY = pivotY + offset.y;
			const camZ = pivotZ + offset.z;

			this.camera.position.set(camX, camY, camZ);
			this.camera.lookAt(pivotX, pivotY, pivotZ);

			const relAngle = Math.abs(
				normalizeAngle(this.cameraController.getCurrentOrbitYaw() - -targetHeading)
			);
			const fadeThreshold = (40 * Math.PI) / 180;
			let targetSailOpacity = 1.0;
			if (relAngle < fadeThreshold) {
				const factor = relAngle / fadeThreshold;
				targetSailOpacity = 0.25 + 0.75 * factor;
			}
			this.selfShipMesh.setSailOpacity(targetSailOpacity);
		} else {
			this.selfShipMesh.setSailOpacity(1.0);
			this.cameraController.update(dt);

			const camAngle = -targetHeading + this.cameraController.getYawOffset();
			const camDistance = this.cameraController.getCurrentDistance();
			const camHeight = this.cameraController.getCurrentHeight();

			const camX = targetScene.x + Math.sin(camAngle) * camDistance;
			const camZ = targetScene.z + Math.cos(camAngle) * camDistance;
			const camY = shipY + camHeight;

			this.camera.position.set(camX, camY, camZ);
			this.camera.lookAt(targetScene.x, shipY + 4, targetScene.z);
		}

		if (Math.abs(this.camera.fov - this.cameraController.getCurrentFov()) > 0.1) {
			this.camera.fov = this.cameraController.getCurrentFov();
			this.camera.updateProjectionMatrix();
		}

		// Update environment (sky dome, ocean, seabed, buoy perimeter, horizon culling)
		this.environment.update(
			elapsed,
			targetX,
			targetZ,
			this.camera.position.x,
			this.camera.position.y,
			this.camera.position.z
		);

		// Update self ship safe harbor docked opacity & invulnerability shield
		const selfFlags = selfState?.flags ?? 0;
		const isSelfDocked = (selfFlags & 0x01) !== 0;
		const isSelfInvulnerable = (selfFlags & 0x04) !== 0;
		this.selfShipMesh.setDocked(isSelfDocked);
		this.selfShipMesh.setInvulnerable(isSelfInvulnerable);
		this.selfShipMesh.updateDockedOpacity(dt);

		// 4. Update Remote Ships
		const activeRemoteIds = new Set<number>();
		if (sampled) {
			for (const shipPose of sampled.ships) {
				if (selfState && shipPose.id === selfState.shipId) {
					continue;
				}
				activeRemoteIds.add(shipPose.id);

				const remoteShipData = this.entityStore.getShips().get(shipPose.id);
				const targetType = getShipVariantType(remoteShipData?.maxHealth ?? 100);

				let mesh = this.remoteShipMeshes.get(shipPose.id);
				const meshMatches =
					mesh &&
					((targetType === 'galleon' && mesh instanceof GalleonMesh) ||
						(targetType === 'sloop' && mesh instanceof SloopMesh) ||
						(targetType === 'skiff' && mesh instanceof SkiffMesh) ||
						(targetType === 'raft' && mesh instanceof RaftMesh));

				if (!mesh || !meshMatches) {
					if (mesh) {
						this.scene.remove(mesh.group);
						this.scene.remove(mesh.wake.mesh);
						mesh.dispose();
					}
					mesh = createShipMesh(targetType, false);
					this.scene.add(mesh.group);
					this.scene.add(mesh.wake.mesh);
					this.remoteShipMeshes.set(shipPose.id, mesh);
				}

				mesh.updatePose(shipPose.x, shipPose.z, shipPose.heading, elapsed, 0, shipPose.speed, 1.0);
				const isRemoteDocked = ((remoteShipData?.flags ?? 0) & 0x01) !== 0;
				const isRemoteInvulnerable = ((remoteShipData?.flags ?? 0) & 0x04) !== 0;
				mesh.setDocked(isRemoteDocked);
				mesh.setInvulnerable(isRemoteInvulnerable);
				mesh.updateDockedOpacity(dt);
				mesh.setHealth(remoteShipData?.health ?? 200, remoteShipData?.maxHealth ?? 200);
				mesh.billboard.update(
					`Ship #${shipPose.id}`,
					remoteShipData?.health ?? 200,
					remoteShipData?.maxHealth ?? 200,
					1
				);
			}
		}

		for (const [id, mesh] of this.remoteShipMeshes.entries()) {
			if (!activeRemoteIds.has(id)) {
				this.scene.remove(mesh.group);
				this.scene.remove(mesh.wake.mesh);
				mesh.dispose();
				this.remoteShipMeshes.delete(id);
			}
		}

		// 5. Update Crates & Salvage Hook via CrateManager
		const selfWorldPos = this.getSelfPosition();
		this.crateManager.update(now, elapsed, this.entityStore.getCrates(), selfWorldPos);

		// 6. Update Projectiles, Splash VFX & Floating Damage via ProjectileManager
		this.projectileManager.update(
			now,
			dt,
			this.entityStore.getProjectiles(),
			selfState?.shipId ?? null
		);

		// 7. Update Sinking Wreck Animations
		this.sinkingWreckManager.update(dt, () => {
			if (this.onSelfSunkDone) {
				this.onSelfSunkDone();
				this.onSelfSunkDone = undefined;
			}
		});

		// 8. Render Scene
		this.renderer.render(this.scene, this.camera);
	}

	public onCannonHit(x: number, z: number, damage = 25): void {
		const elapsed = (performance.now() - this.startTime) / 1000;
		this.projectileManager.onCannonHit(x, z, damage, elapsed);

		const self = this.entityStore.getSelfState();
		soundEngine.playWoodImpact(x, z, self?.x ?? 0, self?.z ?? 0, self?.yaw ?? 0);
	}

	public onShipRepair(x: number, z: number, heal = 10): void {
		const elapsed = (performance.now() - this.startTime) / 1000;
		this.projectileManager.onShipRepair(x, z, heal, elapsed);
		soundEngine.playRepair();
	}

	public onShipSunk(
		shipId: number,
		x: number,
		z: number,
		isSelf: boolean,
		onSelfDone?: () => void
	): void {
		const self = this.entityStore.getSelfState();
		soundEngine.playShipSink(x, z, self?.x ?? 0, self?.z ?? 0, self?.yaw ?? 0);

		const scenePos = worldToScene(x, z);
		if (isSelf) {
			if (this.isSelfSinking) return;
			this.isSelfSinking = true;
			if (onSelfDone) {
				this.onSelfSunkDone = onSelfDone;
			}
			this.sinkingWreckManager.spawnWreck(
				this.selfShipMesh.group,
				scenePos.x,
				scenePos.z,
				this.selfShipMesh.group.rotation.y,
				true
			);
			this.selfShipMesh.group.visible = false;
			this.selfShipMesh.wake.mesh.visible = false;
		} else {
			const remote = this.remoteShipMeshes.get(shipId);
			if (remote) {
				this.sinkingWreckManager.spawnWreck(
					remote.group,
					scenePos.x,
					scenePos.z,
					remote.group.rotation.y,
					false
				);
				remote.group.visible = false;
				remote.wake.mesh.visible = false;
			}
		}
	}

	public restoreSelfShip(): void {
		this.isSelfSinking = false;
		this.selfShipMesh.group.visible = true;
		this.selfShipMesh.wake.mesh.visible = true;
		this.onSelfSunkDone = undefined;
	}

	public dispose(): void {
		this.isDisposed = true;
		if (this.animFrameId !== null) {
			cancelAnimationFrame(this.animFrameId);
		}
		this.environment.dispose();
		this.projectileManager.dispose();
		this.crateManager.dispose();
		this.sinkingWreckManager.dispose();
		this.aimReticle.dispose();
		this.collisionDebug.dispose();

		this.scene.remove(this.selfShipMesh.wake.mesh);
		this.selfShipMesh.dispose();

		for (const mesh of this.remoteShipMeshes.values()) {
			this.scene.remove(mesh.wake.mesh);
			mesh.dispose();
		}
		this.remoteShipMeshes.clear();
		this.envRenderTarget?.dispose();
		this.renderer.dispose();
	}
}
