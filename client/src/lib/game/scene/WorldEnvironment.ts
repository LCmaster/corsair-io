import * as THREE from 'three';
import { SkyDome } from './SkyDome';
import { SeabedMesh } from './SeabedMesh';
import { CoralReefs } from './CoralReefs';
import { Ocean } from './Ocean';
import { BuoyPerimeter } from './BuoyPerimeter';
import { IslandMesh } from './IslandMesh';
import { SandbarMesh } from './SandbarMesh';
import type { EntityStore } from '$lib/game/entity_store';

export class WorldEnvironment {
	public readonly skyDome: SkyDome;
	public readonly seabed: SeabedMesh;
	public readonly coralReefs: CoralReefs;
	public readonly ocean: Ocean;
	public readonly buoyPerimeter: BuoyPerimeter;
	public readonly directionalLight: THREE.DirectionalLight;
	public readonly ambientLight: THREE.AmbientLight;

	public readonly islandMeshes = new Map<number, IslandMesh>();
	public readonly sandbarMeshes = new Map<number, SandbarMesh>();

	constructor(private readonly scene: THREE.Scene) {
		// 1. Ambient & Directional Lighting
		this.ambientLight = new THREE.AmbientLight(0xfff5e6, 0.7);
		this.scene.add(this.ambientLight);

		this.directionalLight = new THREE.DirectionalLight(0xfff1cf, 1.4);
		this.directionalLight.position.set(200, 300, 150);
		this.directionalLight.castShadow = false;
		this.scene.add(this.directionalLight);

		// 2. Celestial Sky Dome
		this.skyDome = new SkyDome();
		this.scene.add(this.skyDome.group);

		// 3. Sandy Seabed
		this.seabed = new SeabedMesh();
		this.scene.add(this.seabed.mesh);

		// 4. Stylized Coral Reefs
		this.coralReefs = new CoralReefs();
		this.scene.add(this.coralReefs.group);

		// 5. Gerstner Ocean Surface
		this.ocean = new Ocean();
		this.scene.add(this.ocean.mesh);

		// 6. World Boundary Buoy Perimeter
		this.buoyPerimeter = new BuoyPerimeter({ worldSize: 4000 });
		this.scene.add(this.buoyPerimeter.group);
	}

	public initTerrain(entityStore: EntityStore): void {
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

		// Instantiate Island meshes
		for (const island of entityStore.getIslands().values()) {
			const mesh = new IslandMesh(island);
			this.scene.add(mesh.group);
			this.islandMeshes.set(island.id, mesh);
		}

		// Instantiate Sandbar meshes
		for (const sandbar of entityStore.getSandbars().values()) {
			const mesh = new SandbarMesh(sandbar);
			this.scene.add(mesh.group);
			this.sandbarMeshes.set(sandbar.id, mesh);
		}
	}

	public update(elapsed: number, targetX: number, targetZ: number): void {
		this.buoyPerimeter.update(elapsed, targetX, targetZ);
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
