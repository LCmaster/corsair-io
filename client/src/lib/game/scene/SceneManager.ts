import * as THREE from 'three';
import { Ocean } from './Ocean';
import { SloopMesh } from './SloopMesh';
import { BuoyPerimeter } from './BuoyPerimeter';
import { IslandMesh } from './IslandMesh';
import { SandbarMesh } from './SandbarMesh';
import { AimReticle } from './AimReticle';
import { worldToScene, sceneToWorld } from './coords';
import type { EntityStore } from '../entity_store';
import type { Ray3D, Vec2D } from '../aim';

export type CameraMode = 'chase' | 'tactical';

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

	private readonly ocean: Ocean;
	private readonly buoyPerimeter: BuoyPerimeter;
	private readonly selfShipMesh: SloopMesh;
	private readonly aimReticle: AimReticle;
	private readonly remoteShipMeshes = new Map<number, SloopMesh>();
	private readonly islandMeshes = new Map<number, IslandMesh>();
	private readonly sandbarMeshes = new Map<number, SandbarMesh>();
	private readonly crateMeshes = new Map<number, THREE.Mesh>();
	private readonly projectileMeshes = new Map<number, THREE.Mesh>();

	private animFrameId: number | null = null;
	private clock = new THREE.Clock();
	private isDisposed = false;

	// Camera follow parameters & Dual Mode
	private cameraMode: CameraMode = 'tactical'; // Reference high tactical view by default
	private cameraDistance = 90;
	private cameraHeight = 70;
	private targetCameraDistance = 90;
	private targetCameraHeight = 70;
	private cameraYawOffset = 0; // mouse orbit offset

	// Self ship active control inputs for dynamic visual heeling
	private selfRudder = 0;
	private selfThrottle = 0;

	constructor(options: SceneManagerOptions) {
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
		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

		// 2. Scene & Fog
		this.scene = new THREE.Scene();
		this.scene.background = new THREE.Color(0x87ceeb); // Caribbean sky
		this.scene.fog = new THREE.FogExp2(0x87ceeb, 0.00085);

		// 3. Camera
		this.camera = new THREE.PerspectiveCamera(55, width / height, 0.5, 3500);

		// 4. Lighting
		const ambient = new THREE.AmbientLight(0xffffff, 0.65);
		this.scene.add(ambient);

		const sun = new THREE.DirectionalLight(0xfff8e7, 1.2);
		sun.position.set(200, 400, 150);
		sun.castShadow = true;
		this.scene.add(sun);

		// 5. Ocean & Perimeter Buoys
		this.ocean = new Ocean(6000, 150);
		this.scene.add(this.ocean.mesh);

		this.buoyPerimeter = new BuoyPerimeter({
			worldSize: this.entityStore.getWorldSize()
		});
		this.scene.add(this.buoyPerimeter.group);

		// 6. Self Sloop & Wake Ribbon
		this.selfShipMesh = new SloopMesh(true);
		this.scene.add(this.selfShipMesh.group);
		this.scene.add(this.selfShipMesh.wake.mesh);

		// 7. Water-Surface Aim Reticle
		this.aimReticle = new AimReticle();
		this.scene.add(this.aimReticle.mesh);

		// 8. Static Terrain (Islands & Sandbars)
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
		}

		// Instantiate 3D sandbars from entity store
		for (const sandbar of this.entityStore.getSandbars().values()) {
			const mesh = new SandbarMesh(sandbar);
			this.scene.add(mesh.group);
			this.sandbarMeshes.set(sandbar.id, mesh);
		}

		// Pass terrain to ocean shader for tropical shallows and caustics
		const terrainList: { x: number; z: number; radius: number }[] = [];
		for (const island of this.entityStore.getIslands().values()) {
			terrainList.push({ x: island.x, z: island.z, radius: island.radius });
		}
		for (const sandbar of this.entityStore.getSandbars().values()) {
			terrainList.push({ x: sandbar.x, z: sandbar.z, radius: sandbar.radius });
		}
		this.ocean.setTerrain(terrainList);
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
		this.cameraYawOffset += deltaYaw;
	}

	setSelfControls(rudder: number, throttle: number): void {
		this.selfRudder = rudder;
		this.selfThrottle = throttle;
	}

	toggleCameraMode(): CameraMode {
		if (this.cameraMode === 'tactical') {
			this.cameraMode = 'chase';
			this.targetCameraDistance = 45;
			this.targetCameraHeight = 22;
		} else {
			this.cameraMode = 'tactical';
			this.targetCameraDistance = 90;
			this.targetCameraHeight = 70;
		}
		return this.cameraMode;
	}

	getCameraMode(): CameraMode {
		return this.cameraMode;
	}

	zoomCamera(delta: number): void {
		const minD = this.cameraMode === 'chase' ? 25 : 50;
		const maxD = this.cameraMode === 'chase' ? 70 : 140;
		this.targetCameraDistance = THREE.MathUtils.clamp(
			this.targetCameraDistance + delta,
			minD,
			maxD
		);
		const ratio = this.cameraMode === 'chase' ? 0.48 : 0.77;
		this.targetCameraHeight = this.targetCameraDistance * ratio;
	}

	updateAimReticle(worldX: number, worldZ: number, isValidArc: boolean): void {
		this.aimReticle.update(worldX, worldZ, isValidArc);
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
		const elapsed = this.clock.getElapsedTime();
		const dt = Math.min(0.05, this.clock.getDelta());

		// Smooth camera mode transition & zoom interpolation
		this.cameraDistance = THREE.MathUtils.lerp(
			this.cameraDistance,
			this.targetCameraDistance,
			dt * 6.0
		);
		this.cameraHeight = THREE.MathUtils.lerp(this.cameraHeight, this.targetCameraHeight, dt * 6.0);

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
		const camAngle = -targetHeading + this.cameraYawOffset;
		const camX = targetScene.x + Math.sin(camAngle) * this.cameraDistance;
		const camZ = targetScene.z + Math.cos(camAngle) * this.cameraDistance;
		const camY = targetZ !== 0 ? this.selfShipMesh.group.position.y + this.cameraHeight : 30;

		this.camera.position.set(camX, camY, camZ);
		this.camera.lookAt(targetScene.x, this.selfShipMesh.group.position.y + 4, targetScene.z);

		// Update infinite ocean mesh center around camera with grid-snapped alignment
		this.ocean.update(elapsed, camX, camZ);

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
				mesh.billboard.update(`Ship #${shipPose.id}`, 200, 200, 1);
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

		// 5. Update Crates
		const activeCrates = this.entityStore.getCrates();
		for (const crate of activeCrates.values()) {
			let cMesh = this.crateMeshes.get(crate.id);
			if (!cMesh) {
				const cGeo = new THREE.BoxGeometry(2.5, 2.5, 2.5);
				const cMat = new THREE.MeshStandardMaterial({ color: 0x8d6e63 });
				cMesh = new THREE.Mesh(cGeo, cMat);
				this.scene.add(cMesh);
				this.crateMeshes.set(crate.id, cMesh);
			}
			const crateScene = worldToScene(crate.x, crate.z);
			cMesh.position.set(crateScene.x, 0.5, crateScene.z);
		}
		for (const [id, cMesh] of this.crateMeshes.entries()) {
			if (!activeCrates.has(id)) {
				this.scene.remove(cMesh);
				cMesh.geometry.dispose();
				this.crateMeshes.delete(id);
			}
		}

		// 6. Update Cannonball Projectiles
		const activeProjs = this.entityStore.getProjectiles();
		const activeProjIds = new Set<number>();
		for (const proj of activeProjs.values()) {
			activeProjIds.add(proj.id);
			let pMesh = this.projectileMeshes.get(proj.id);
			if (!pMesh) {
				const pGeo = new THREE.SphereGeometry(0.55, 8, 8);
				const pMat = new THREE.MeshStandardMaterial({
					color: 0x212121,
					roughness: 0.4,
					metalness: 0.8
				});
				pMesh = new THREE.Mesh(pGeo, pMat);
				pMesh.castShadow = true;
				this.scene.add(pMesh);
				this.projectileMeshes.set(proj.id, pMesh);
			}
			const pScene = worldToScene(proj.x, proj.z);
			pMesh.position.set(pScene.x, 3.5, pScene.z);
		}
		for (const [id, pMesh] of this.projectileMeshes.entries()) {
			if (!activeProjIds.has(id)) {
				this.scene.remove(pMesh);
				pMesh.geometry.dispose();
				this.projectileMeshes.delete(id);
			}
		}

		this.renderer.render(this.scene, this.camera);
	}

	dispose(): void {
		this.isDisposed = true;
		if (this.animFrameId !== null) {
			cancelAnimationFrame(this.animFrameId);
		}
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
		for (const pMesh of this.projectileMeshes.values()) {
			pMesh.geometry.dispose();
		}
		this.projectileMeshes.clear();
		this.renderer.dispose();
	}
}
