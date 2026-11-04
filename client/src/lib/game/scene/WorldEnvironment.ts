import * as THREE from 'three';
import { SkyDome } from './SkyDome';
import { SeabedMesh } from './SeabedMesh';
import { CoralReefs } from './CoralReefs';
import { Ocean, type TerrainItem } from './Ocean';
import { BuoyPerimeter } from './BuoyPerimeter';
import { IslandMesh } from './IslandMesh';
import { SandbarMesh } from './SandbarMesh';
import { worldToScene } from './coords';
import type { EntityStore } from '$lib/game/entity_store';
import type { StrataKit } from '../terrain/strata/strata-kit';
import { loadStrataKit } from '../terrain/strata/strata-kit';
import type { ScatterKit } from '../terrain/scatter/scatter-kit';
import { loadScatterKit } from '../terrain/scatter/scatter-kit';

export class WorldEnvironment {
	public readonly skyDome: SkyDome;
	public readonly seabed: SeabedMesh;
	public readonly coralReefs: CoralReefs;
	public readonly ocean: Ocean;
	public buoyPerimeter: BuoyPerimeter;
	public readonly directionalLight: THREE.DirectionalLight;
	public readonly ambientLight: THREE.AmbientLight;

	public readonly islandMeshes = new Map<number, IslandMesh>();
	public readonly sandbarMeshes = new Map<number, SandbarMesh>();

	private cachedStrataKit: StrataKit | null = null;
	private cachedScatterKit: ScatterKit | null = null;

	constructor(private readonly scene: THREE.Scene) {
		// 1. Atmospheric Fog & Sky Clear Color (Tropical sea haze, linear fade 380m - 800m)
		this.scene.fog = new THREE.Fog(0xb2ebf2, 380, 800);
		this.scene.background = new THREE.Color(0xb2ebf2);

		// 2. Ambient & Directional Lighting
		this.ambientLight = new THREE.AmbientLight(0xfff5e6, 0.7);
		this.scene.add(this.ambientLight);

		this.directionalLight = new THREE.DirectionalLight(0xfff1cf, 1.4);
		this.directionalLight.position.set(200, 300, 150);
		this.directionalLight.castShadow = false;
		this.scene.add(this.directionalLight);

		// 3. Celestial Sky Dome
		this.skyDome = new SkyDome();
		this.scene.add(this.skyDome.group);

		// 4. Sandy Seabed
		this.seabed = new SeabedMesh();
		this.scene.add(this.seabed.mesh);

		// 5. Stylized Coral Reefs
		this.coralReefs = new CoralReefs();
		this.scene.add(this.coralReefs.group);

		// 6. Gerstner Ocean Surface
		this.ocean = new Ocean();
		this.scene.add(this.ocean.mesh);

		// 7. World Boundary Buoy Perimeter (Default 8000, dynamically resized in initTerrain)
		this.buoyPerimeter = new BuoyPerimeter({ worldSize: 8000 });
		this.scene.add(this.buoyPerimeter.group);

		// 8. Preload procedural island strata and scatter kits in browser
		if (typeof window !== 'undefined') {
			Promise.all([
				loadStrataKit('/models/geological_pack_02_core.glb'),
				loadScatterKit('/models/scatter_pack_01.glb')
			])
				.then(([strataKit, scatterKit]) => {
					this.cachedStrataKit = strataKit;
					this.cachedScatterKit = scatterKit;
					// Rebuild any already-instantiated islands
					for (const mesh of this.islandMeshes.values()) {
						mesh.buildProceduralIsland(strataKit, scatterKit);
					}
				})
				.catch((err) => {
					console.warn('[WorldEnvironment] Procedural island kit load failed:', err);
				});
		}
	}

	public initTerrain(entityStore: EntityStore): void {
		// 0. Update world boundary buoy perimeter with authoritative world size
		const worldSize = entityStore.getWorldSize();
		if (this.buoyPerimeter) {
			this.scene.remove(this.buoyPerimeter.group);
			this.buoyPerimeter.dispose();
		}
		this.buoyPerimeter = new BuoyPerimeter({ worldSize });
		this.scene.add(this.buoyPerimeter.group);

		// Clean existing meshes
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

		const terrainList: TerrainItem[] = [];

		// Instantiate Island meshes
		for (const island of entityStore.getIslands().values()) {
			const mesh = new IslandMesh(island, {
				strataKit: this.cachedStrataKit,
				scatterKit: this.cachedScatterKit
			});
			this.scene.add(mesh.group);
			this.islandMeshes.set(island.id, mesh);
			terrainList.push({
				x: island.x,
				z: island.z,
				radius: island.radius,
				coastline: island.coastline
			});
		}

		// Instantiate Sandbar meshes
		for (const sandbar of entityStore.getSandbars().values()) {
			const mesh = new SandbarMesh(sandbar);
			this.scene.add(mesh.group);
			this.sandbarMeshes.set(sandbar.id, mesh);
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

	public update(
		elapsed: number,
		targetX: number,
		targetZ: number,
		camX: number,
		camY: number,
		camZ: number
	): void {
		// Update world boundary buoy perimeter
		this.buoyPerimeter.update(elapsed, targetX, targetZ);

		// Update sky dome, infinite ocean and seabed around camera position
		this.skyDome.update(camX, camY, camZ, elapsed);
		this.ocean.update(elapsed, camX, camZ);
		this.seabed.update(camX, camZ, elapsed);

		// Atmospheric Horizon Visibility & Distance Culling (380m - 800m)
		// Islands and sandbars beyond 800m + radius are culled completely to eliminate silhouettes
		const MAX_HORIZON_VISIBILITY = 800;
		const targetScene = worldToScene(targetX, targetZ);
		for (const mesh of this.islandMeshes.values()) {
			const island = mesh.config;
			const scenePos = worldToScene(island.x, island.z);
			const dx = scenePos.x - targetScene.x;
			const dz = scenePos.z - targetScene.z;
			const dist = Math.hypot(dx, dz);
			mesh.group.visible = dist - island.radius <= MAX_HORIZON_VISIBILITY;
		}

		for (const mesh of this.sandbarMeshes.values()) {
			const sb = mesh.config;
			const scenePos = worldToScene(sb.x, sb.z);
			const dx = scenePos.x - targetScene.x;
			const dz = scenePos.z - targetScene.z;
			const dist = Math.hypot(dx, dz);
			mesh.group.visible = dist - sb.radius <= MAX_HORIZON_VISIBILITY;
		}
	}

	public dispose(): void {
		this.skyDome.dispose();
		this.seabed.dispose();
		this.coralReefs.dispose();
		this.ocean.dispose();
		this.buoyPerimeter.dispose();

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
	}
}
