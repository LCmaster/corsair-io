import * as THREE from 'three';
import { Ocean, sampleWaveHeight } from './Ocean';
import { createWoodenCrateMesh, createGoldenCrateMesh } from './CrateMesh';
import { SloopMesh, preloadShipModel } from './SloopMesh';
import { BuoyPerimeter } from './BuoyPerimeter';
import { IslandMesh } from './IslandMesh';
import { SandbarMesh } from './SandbarMesh';
import { AimReticle } from './AimReticle';
import { SkyDome } from './SkyDome';
import { SeabedMesh } from './SeabedMesh';
import { CoralReefs } from './CoralReefs';
import { CannonballView } from './CannonballView';
import { WaterPlungePuffManager } from './WaterPlungePuff';
import { CannonFlashPuffManager } from './CannonFlashPuff';
import { SalvageHookMesh } from './SalvageHookMesh';
import { DamageBillboardManager } from './DamageBillboard';
import { SinkingWreckManager } from './SinkingWreck';
import { CameraController, type CameraMode } from './CameraController';
import { worldToScene, sceneToWorld } from './coords';
import { normalizeAngle } from '../math';
import type { EntityStore } from '../entity_store';
import type { Ray3D, Vec2D } from '../aim';

export type { CameraMode };

export interface SceneManagerOptions {
	canvas: HTMLCanvasElement;
	entityStore: EntityStore;
}

export class SceneManager {
	private readonly canvas: HTMLCanvasElement;
	private readonly entityStore: EntityStore;

	private readonly renderer: THREE.WebGLRenderer;
	private readonly scene: THREE.Scene;
	private readonly camera: THREE.PerspectiveCamera;
	private readonly cameraController: CameraController;
	private readonly skyDome: SkyDome;
	private readonly seabed: SeabedMesh;
	private readonly coralReefs: CoralReefs;

	private readonly ocean: Ocean;
	private readonly buoyPerimeter: BuoyPerimeter;
	private readonly selfShipMesh: SloopMesh;
	private readonly aimReticle: AimReticle;
	private readonly remoteShipMeshes = new Map<number, SloopMesh>();
	private readonly islandMeshes = new Map<number, IslandMesh>();
	private readonly sandbarMeshes = new Map<number, SandbarMesh>();
	private readonly crateMeshes = new Map<number, THREE.Object3D>();
	private readonly cannonballViews = new Map<number, CannonballView>();
	private readonly localPredictedCannonballs: CannonballView[] = [];
	private readonly plungePuffs: WaterPlungePuffManager;
	private readonly flashPuffs: CannonFlashPuffManager;
	private readonly salvageHook: SalvageHookMesh;
	private readonly damageBillboardManager: DamageBillboardManager;
	private readonly sinkingWreckManager: SinkingWreckManager;
	private readonly crateEmergenceTimes = new Map<number, number>();
	private onSelfSunkDone?: () => void;
	private isSelfSinking = false;
	private activeReelCrateId: number | null = null;
	private activeReelCrateMesh: THREE.Object3D | null = null;

	private animFrameId: number | null = null;
	private lastFrameTime = performance.now();
	private readonly startTime = performance.now();
	private isDisposed = false;

	// Self ship active control inputs for dynamic visual heeling
	private selfRudder = 0;
	private selfThrottle = 0;

	constructor(options: SceneManagerOptions) {
		preloadShipModel();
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
		this.renderer.setSize(width, height, false);
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		this.renderer.shadowMap.enabled = true;
		this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
		this.renderer.toneMappingExposure = 1.15;

		// 2. Scene & Fog (Atmospheric tropical sea haze, linear fade 380m - 800m)
		this.scene = new THREE.Scene();
		this.scene.fog = new THREE.Fog(0xb2ebf2, 380, 800);

		// 3. Camera & Controller
		this.cameraController = new CameraController('tactical');
		this.camera = new THREE.PerspectiveCamera(
			this.cameraController.getCurrentFov(),
			width / height,
			0.5,
			3500
		);

		// 4. SkyDome
		this.skyDome = new SkyDome(1800);
		this.scene.add(this.skyDome.group);

		// 5. Lighting
		const ambient = new THREE.AmbientLight(0xb3e5fc, 0.55); // Ocean-bounce blue ambient
		this.scene.add(ambient);

		const sun = new THREE.DirectionalLight(0xfff8e7, 1.5); // Warm golden Caribbean sun
		sun.position.set(250, 400, 200);
		sun.castShadow = true;
		sun.shadow.mapSize.width = 2048;
		sun.shadow.mapSize.height = 2048;
		sun.shadow.camera.near = 10;
		sun.shadow.camera.far = 1200;
		sun.shadow.camera.left = -150;
		sun.shadow.camera.right = 150;
		sun.shadow.camera.top = 150;
		sun.shadow.camera.bottom = -150;
		sun.shadow.bias = -0.0005;
		this.scene.add(sun);

		// 6. Ocean, Seabed, Corals & Perimeter Buoys
		this.seabed = new SeabedMesh(6000, 100);
		this.scene.add(this.seabed.mesh);

		this.coralReefs = new CoralReefs();
		this.scene.add(this.coralReefs.group);

		this.ocean = new Ocean(6000, 150);
		this.scene.add(this.ocean.mesh);

		this.buoyPerimeter = new BuoyPerimeter({
			worldSize: this.entityStore.getWorldSize()
		});
		this.scene.add(this.buoyPerimeter.group);

		// 7. Self Sloop & Wake Ribbon
		this.selfShipMesh = new SloopMesh(true);
		this.scene.add(this.selfShipMesh.group);
		this.scene.add(this.selfShipMesh.wake.mesh);

		// 8. Water-Surface Aim Reticle
		this.aimReticle = new AimReticle();
		this.scene.add(this.aimReticle.mesh);

		// 9. Water Plunge Puffs, Muzzle Flashes & Salvage Hook System
		this.plungePuffs = new WaterPlungePuffManager(this.scene);
		this.flashPuffs = new CannonFlashPuffManager(this.scene);
		this.salvageHook = new SalvageHookMesh();
		this.scene.add(this.salvageHook.group);
		this.damageBillboardManager = new DamageBillboardManager(this.scene);
		this.sinkingWreckManager = new SinkingWreckManager(this.scene);

		// 10. Static Terrain (Islands & Sandbars)
		this.initTerrain();

		this.startRenderLoop();
	}

	initTerrain(): void {
		// Clear existing terrain
		for (const mesh of this.islandMeshes.values()) {
			this.scene.remove(mesh.group);
			mesh.dispose();
		}
		this.islandMeshes.clear();

		for (const mesh of this.sandbarMeshes.values()) {
			this.scene.remove(mesh.group);
			mesh.dispose();
		}
		this.sandbarMeshes.clear();

		// Instantiate 3D islands from entity store
		for (const island of this.entityStore.getIslands().values()) {
			const mesh = new IslandMesh(island);
			this.scene.add(mesh.group);
			this.islandMeshes.set(island.id, mesh);

			// Asynchronously stream authoritative organic heightmap from server
			if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
				fetch(`/api/islands/${island.id}/heightmap?format=raw`)
					.then((res) => (res.ok ? res.arrayBuffer() : null))
					.then((buf) => {
						if (buf) {
							mesh.applyRawHeightmap(new Float32Array(buf));
						}
					})
					.catch(() => {
						// Graceful fallback to procedural FBM mesh
					});
			}
		}

		// Instantiate 3D sandbars from entity store
		for (const sandbar of this.entityStore.getSandbars().values()) {
			const mesh = new SandbarMesh(sandbar);
			this.scene.add(mesh.group);
			this.sandbarMeshes.set(sandbar.id, mesh);

			// Asynchronously stream authoritative organic polygon if not already cached
			if (!sandbar.polygon && typeof window !== 'undefined' && typeof fetch !== 'undefined') {
				fetch(`/api/sandbars/${sandbar.id}/geometry`)
					.then((res) => (res.ok ? res.json() : null))
					.then((geo) => {
						if (geo?.polygon) {
							sandbar.polygon = geo.polygon;
							mesh.applyPolygon(geo.polygon);
						}
					})
					.catch(() => {});
			}
		}

		// Pass terrain to ocean shader for tropical shallows and caustics
		const terrainList: TerrainItem[] = [];
		for (const island of this.entityStore.getIslands().values()) {
			terrainList.push({
				x: island.x,
				z: island.z,
				radius: island.radius,
				isSandbar: false,
				coastline: island.coastline
			});
		}
		for (const sandbar of this.entityStore.getSandbars().values()) {
			terrainList.push({
				x: sandbar.x,
				z: sandbar.z,
				radius: sandbar.radius,
				isSandbar: true,
				coastline: sandbar.polygon
			});
		}
		this.ocean.setTerrain(terrainList);
		this.seabed.setTerrain(terrainList);
		this.coralReefs.setTerrain(terrainList);
	}

	getCameraRay(normalizedX: number, normalizedY: number): Ray3D {
		const raycaster = new THREE.Raycaster();
		raycaster.setFromCamera(new THREE.Vector2(normalizedX, normalizedY), this.camera);
		// Map Three.js scene ray back to canonical world ray (x, y, -z)
		return {
			origin: {
				x: raycaster.ray.origin.x,
				y: raycaster.ray.origin.y,
				z: -raycaster.ray.origin.z
			},
			direction: {
				x: raycaster.ray.direction.x,
				y: raycaster.ray.direction.y,
				z: -raycaster.ray.direction.z
			}
		};
	}

	getSelfPosition(): Vec2D {
		const world = sceneToWorld(
			this.selfShipMesh.group.position.x,
			this.selfShipMesh.group.position.z
		);
		return {
			x: world.x,
			z: world.z
		};
	}

	handleResize(width: number, height: number): void {
		if (height === 0) return;
		this.camera.aspect = width / height;
		this.camera.updateProjectionMatrix();
		this.renderer.setSize(width, height, false);
	}

	setCameraOrbit(deltaYaw: number): void {
		this.cameraController.addOrbitYaw(deltaYaw);
	}

	setPointerScreenPosition(normX: number, normY: number): void {
		this.cameraController.setPointerScreenPosition(normX, normY);
	}

	resetCameraOrbit(): void {
		this.cameraController.resetOrbit();
	}

	setSelfControls(rudder: number, throttle: number): void {
		this.selfRudder = rudder;
		this.selfThrottle = throttle;
	}

	toggleCameraMode(): CameraMode {
		const mode = this.cameraController.toggleMode();
		if (mode === 'chase') {
			const selfState = this.entityStore.getSelfState();
			const heading = selfState?.yaw ?? 0;
			const targetYaw = -heading + this.cameraController.getPointerOffsetYaw();
			this.cameraController.setTargetOrbitYaw(targetYaw);
			this.cameraController.snapOrbit();
		}
		return mode;
	}

	setCameraMode(mode: CameraMode): void {
		this.cameraController.setMode(mode);
		if (mode === 'chase') {
			const selfState = this.entityStore.getSelfState();
			const heading = selfState?.yaw ?? 0;
			const targetYaw = -heading + this.cameraController.getPointerOffsetYaw();
			this.cameraController.setTargetOrbitYaw(targetYaw);
			this.cameraController.snapOrbit();
		}
	}

	getCameraMode(): CameraMode {
		return this.cameraController.getMode();
	}

	zoomCamera(delta: number): void {
		this.cameraController.zoom(delta);
	}

	setAimMode(mode: 'cannon' | 'hook'): void {
		this.aimReticle.setMode(mode);
	}

	updateAimReticle(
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

	triggerPlayerFire(aimYaw: number, aimPitchDist: number, side: 'port' | 'starboard'): void {
		// 1. Muzzle flash & smoke at gunwale
		const gunwaleWorld = this.selfShipMesh.getGunwaleWorldPos(side);
		this.flashPuffs.spawn(gunwaleWorld.x, gunwaleWorld.y, gunwaleWorld.z);

		// 2. Canonical world coordinates of gunwale
		const worldPos = sceneToWorld(gunwaleWorld.x, gunwaleWorld.z);

		// 3. Launch velocity towards aimYaw at 60 m/s
		const speed = 60.0;
		const vx = Math.sin(aimYaw) * speed;
		const vz = Math.cos(aimYaw) * speed;

		// 4. Spawn instant visual cannonball
		const cView = new CannonballView(worldPos.x, worldPos.z, vx, vz, aimPitchDist);
		cView.onSplash = (splashX, splashZ) => {
			this.plungePuffs.spawn(splashX, splashZ);
		};
		this.scene.add(cView.group);
		this.localPredictedCannonballs.push(cView);
	}

	triggerSalvageReel(crateId: number, crateX: number, crateZ: number): void {
		const selfPos = this.getSelfPosition();
		this.activeReelCrateId = crateId;
		const existingMesh = this.crateMeshes.get(crateId);
		if (existingMesh) {
			this.activeReelCrateMesh = existingMesh;
		}
		this.salvageHook.startReel(selfPos.x, selfPos.z, crateX, crateZ, 0.45, () => {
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

	triggerSalvageMiss(targetX: number, targetZ: number): void {
		const selfPos = this.getSelfPosition();
		this.salvageHook.startMissZip(selfPos.x, selfPos.z, targetX, targetZ, 0.65, () => {
			this.plungePuffs.spawn(targetX, targetZ);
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
		const nowMs = performance.now();
		const sampled = this.entityStore.getBuffer().sample(nowMs - 100);

		// 2. Update Self ship pose
		const selfState = this.entityStore.getSelfState();
		let targetX = 0;
		let targetZ = 0;
		let targetHeading = 0;

		if (selfState) {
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

		this.buoyPerimeter.update(elapsed, targetX, targetZ);

		// 3. Update Camera follow
		const targetScene = worldToScene(targetX, targetZ);
		const shipY = this.selfShipMesh.group.position.y;
		let camX = 0;
		let camY = 0;
		let camZ = 0;

		if (this.cameraController.getMode() === 'chase') {
			// Orbital Third-Person Camera: ship deck is central pivot, camera revolves around it
			const pivotX = targetScene.x;
			const pivotY = shipY + 2.5;
			const pivotZ = targetScene.z;

			// Target yaw is ship heading + mouse horizontal offset
			const targetYaw = -targetHeading + this.cameraController.getPointerOffsetYaw();
			this.cameraController.setTargetOrbitYaw(targetYaw);
			this.cameraController.update(dt);

			const offset = this.cameraController.getSphericalOffset();
			camX = pivotX + offset.x;
			camY = pivotY + offset.y;
			camZ = pivotZ + offset.z;

			this.camera.position.set(camX, camY, camZ);
			this.camera.lookAt(pivotX, pivotY, pivotZ);

			// Angular Sail Fading: fade sails to ~25% when camera is directly behind stern looking ahead (+/- 40 deg)
			const relAngle = Math.abs(
				normalizeAngle(this.cameraController.getCurrentOrbitYaw() - -targetHeading)
			);
			const fadeThreshold = (40 * Math.PI) / 180; // 40 degrees
			let targetSailOpacity = 1.0;
			if (relAngle < fadeThreshold) {
				const factor = relAngle / fadeThreshold;
				targetSailOpacity = 0.25 + 0.75 * factor;
			}
			this.selfShipMesh.setSailOpacity(targetSailOpacity);
		} else {
			this.selfShipMesh.setSailOpacity(1.0);
			this.cameraController.update(dt);

			// Tactical Mode: high overhead aerial overview following ship heading
			const camAngle = -targetHeading + this.cameraController.getYawOffset();
			const camDistance = this.cameraController.getCurrentDistance();
			const camHeight = this.cameraController.getCurrentHeight();

			camX = targetScene.x + Math.sin(camAngle) * camDistance;
			camZ = targetScene.z + Math.cos(camAngle) * camDistance;
			camY = shipY + camHeight;

			this.camera.position.set(camX, camY, camZ);
			this.camera.lookAt(targetScene.x, shipY + 4, targetScene.z);
		}

		if (Math.abs(this.camera.fov - this.cameraController.getCurrentFov()) > 0.1) {
			this.camera.fov = this.cameraController.getCurrentFov();
			this.camera.updateProjectionMatrix();
		}

		// Update self ship safe harbor docked opacity & invulnerability shield
		const isSelfDocked = this.entityStore.isSelfDocked();
		this.selfShipMesh.setDocked(isSelfDocked);
		this.selfShipMesh.updateDockedOpacity(dt);
		const selfShipData = this.entityStore.getSelfState();
		const isSelfInvulnerable = ((selfShipData?.flags ?? 0) & 0x04) !== 0;
		this.selfShipMesh.setInvulnerable(isSelfInvulnerable);

		// Update sky dome, infinite ocean and seabed around camera position
		this.skyDome.update(camX, camY, camZ, elapsed);
		this.ocean.update(elapsed, camX, camZ);
		this.seabed.update(camX, camZ, elapsed);

		// Atmospheric Horizon Visibility & Distance Culling (380m - 800m)
		// Islands and sandbars beyond 800m + radius are culled completely to eliminate silhouettes
		const MAX_HORIZON_VISIBILITY = 800;
		for (const mesh of this.islandMeshes.values()) {
			const island = mesh.config;
			const scenePos = worldToScene(island.x, island.z);
			const dx = scenePos.x - targetScene.x;
			const dz = scenePos.z - targetScene.z;
			const dist = Math.hypot(dx, dz);
			mesh.group.visible = (dist - island.radius) <= MAX_HORIZON_VISIBILITY;
		}

		for (const mesh of this.sandbarMeshes.values()) {
			const sb = mesh.config;
			const scenePos = worldToScene(sb.x, sb.z);
			const dx = scenePos.x - targetScene.x;
			const dz = scenePos.z - targetScene.z;
			const dist = Math.hypot(dx, dz);
			mesh.group.visible = (dist - sb.radius) <= MAX_HORIZON_VISIBILITY;
		}

		// 4. Update Remote Ships
		const activeRemoteIds = new Set<number>();
		if (sampled) {
			for (const shipPose of sampled.ships) {
				if (selfState && shipPose.id === selfState.shipId) {
					continue;
				}

				activeRemoteIds.add(shipPose.id);
				let mesh = this.remoteShipMeshes.get(shipPose.id);
				if (!mesh) {
					mesh = new SloopMesh(false);
					this.scene.add(mesh.group);
					this.scene.add(mesh.wake.mesh);
					this.remoteShipMeshes.set(shipPose.id, mesh);
				}
				mesh.updatePose(shipPose.x, shipPose.z, shipPose.heading, elapsed);
				const remoteShipData = this.entityStore.getShips().get(shipPose.id);
				const isRemoteDocked = ((remoteShipData?.flags ?? 0) & 0x01) !== 0;
				const isRemoteInvulnerable = ((remoteShipData?.flags ?? 0) & 0x04) !== 0;
				mesh.setDocked(isRemoteDocked);
				mesh.setInvulnerable(isRemoteInvulnerable);
				mesh.updateDockedOpacity(dt);
				mesh.billboard.update(
					`Ship #${shipPose.id}`,
					remoteShipData?.health ?? 200,
					remoteShipData?.maxHealth ?? 200,
					1
				);
			}
		}

		// Remove despawned remote ships
		for (const [id, mesh] of this.remoteShipMeshes.entries()) {
			if (!activeRemoteIds.has(id)) {
				this.scene.remove(mesh.group);
				this.scene.remove(mesh.wake.mesh);
				mesh.dispose();
				this.remoteShipMeshes.delete(id);
			}
		}

		// 5. Update Crates with Gerstner wave riding and buoyancy
		const activeCrates = this.entityStore.getCrates();
		const upVec = new THREE.Vector3(0, 1, 0);
		const selfPos = this.getSelfPosition();
		const shipScene = worldToScene(selfPos.x, selfPos.z);
		const isHookReeling = this.salvageHook.isReeling();

		for (const crate of activeCrates.values()) {
			let cMesh = this.crateMeshes.get(crate.id);
			const isGolden = !!crate.isGolden;

			if (!cMesh) {
				cMesh = isGolden ? createGoldenCrateMesh() : createWoodenCrateMesh();
				this.scene.add(cMesh);
				this.crateMeshes.set(crate.id, cMesh);
				this.crateEmergenceTimes.set(crate.id, elapsed);
			}

			// If this crate is being actively reeled by our salvage hook, lock it to the hook's motion!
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
			const tiltQ = new THREE.Quaternion().setFromUnitVectors(upVec, normal);
			const yawAngle = ((crate.id * 37) % 360) * (Math.PI / 180) + elapsed * 0.15;
			const yawQ = new THREE.Quaternion().setFromAxisAngle(upVec, yawAngle);
			cMesh.quaternion.multiplyQuaternions(tiltQ, yawQ);
		}

		// Also handle the active reeling crate if the server snapshot already removed it from activeCrates!
		if (isHookReeling && this.activeReelCrateId !== null && this.activeReelCrateMesh) {
			const hookPos = this.salvageHook.getGrapnelPosition();
			this.activeReelCrateMesh.position.set(hookPos.x, Math.max(0.2, hookPos.y - 0.4), hookPos.z);
			this.activeReelCrateMesh.lookAt(shipScene.x, hookPos.y, shipScene.z);
		}

		for (const [id, cMesh] of this.crateMeshes.entries()) {
			if (!activeCrates.has(id)) {
				// Don't delete immediately if still being visibly reeled in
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
			}
		}

		// 6a. Step Local Predicted Cannonballs at 60 FPS
		for (let i = this.localPredictedCannonballs.length - 1; i >= 0; i--) {
			const cView = this.localPredictedCannonballs[i];
			const active = cView.step(dt);
			if (!active) {
				// Cleanly despawn after plunging 5 meters below water level
				this.scene.remove(cView.group);
				cView.dispose();
				this.localPredictedCannonballs.splice(i, 1);
			}
		}

		// 6b. Update Replicated Remote Cannonballs
		const activeProjs = this.entityStore.getProjectiles();
		const activeProjIds = new Set<number>();
		for (const proj of activeProjs.values()) {
			// Skip local player's own projectiles if predicted locally to avoid duplicates
			if (selfState && proj.ownerId === selfState.shipId && this.localPredictedCannonballs.length > 0) {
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
		for (const [id, cView] of this.cannonballViews.entries()) {
			if (!activeProjIds.has(id)) {
				// Step through water until 5m deep, then remove
				const active = cView.step(dt);
				if (!active) {
					this.scene.remove(cView.group);
					cView.dispose();
					this.cannonballViews.delete(id);
				}
			}
		}

		// 7. Update Water Plunge Puffs, Muzzle Flashes & Salvage Hook Animation
		this.plungePuffs.update(now);
		this.flashPuffs.update(now);
		this.salvageHook.update(selfPos.x, selfPos.z, now);

		// 8. Update Damage Billboards & Dramatic Sinking Wrecks
		this.damageBillboardManager.update(dt);
		this.sinkingWreckManager.update(dt, () => {
			if (this.onSelfSunkDone) {
				this.onSelfSunkDone();
				this.onSelfSunkDone = undefined;
			}
		});

		this.renderer.render(this.scene, this.camera);
	}

	public onCannonHit(x: number, z: number, damage = 25): void {
		const scenePos = worldToScene(x, z);
		const { y: waveY } = sampleWaveHeight(x, z, (performance.now() - this.startTime) / 1000);
		this.damageBillboardManager.spawn(scenePos.x, waveY, scenePos.z, damage);
	}

	public onShipSunk(shipId: number, x: number, z: number, isSelf: boolean, onSelfDone?: () => void): void {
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

	dispose(): void {
		this.isDisposed = true;
		if (this.animFrameId !== null) {
			cancelAnimationFrame(this.animFrameId);
		}
		this.damageBillboardManager.dispose();
		this.sinkingWreckManager.dispose();
		this.skyDome.dispose();
		this.seabed.dispose();
		this.coralReefs.dispose();
		this.aimReticle.dispose();
		this.ocean.dispose();
		this.buoyPerimeter.dispose();
		this.scene.remove(this.selfShipMesh.wake.mesh);
		this.selfShipMesh.dispose();
		for (const mesh of this.islandMeshes.values()) {
			mesh.dispose();
		}
		this.islandMeshes.clear();
		for (const mesh of this.sandbarMeshes.values()) {
			mesh.dispose();
		}
		this.sandbarMeshes.clear();
		for (const mesh of this.remoteShipMeshes.values()) {
			this.scene.remove(mesh.wake.mesh);
			mesh.dispose();
		}
		this.remoteShipMeshes.clear();
		for (const cView of this.cannonballViews.values()) {
			cView.dispose();
		}
		this.cannonballViews.clear();
		for (const cView of this.localPredictedCannonballs) {
			cView.dispose();
		}
		this.localPredictedCannonballs.length = 0;
		this.plungePuffs.dispose();
		this.flashPuffs.dispose();
		this.salvageHook.dispose();
		this.renderer.dispose();
	}
}
