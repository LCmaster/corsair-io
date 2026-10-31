import * as THREE from 'three';
import type { EntityStore } from '../entity_store';
import { worldToScene } from './coords';

export class CollisionDebugView {
	public readonly group: THREE.Group;
	private enabled = false;
	private readonly entityStore: EntityStore;

	constructor(entityStore: EntityStore) {
		this.entityStore = entityStore;
		this.group = new THREE.Group();
		this.group.name = 'CollisionDebugOverlay';
		this.group.visible = false;
	}

	public toggle(): boolean {
		this.enabled = !this.enabled;
		this.group.visible = this.enabled;
		if (this.enabled) {
			this.rebuild();
		}
		return this.enabled;
	}

	public isEnabled(): boolean {
		return this.enabled;
	}

	public rebuild(): void {
		// Clear existing debug geometry
		while (this.group.children.length > 0) {
			const child = this.group.children[0];
			this.group.remove(child);
			if (child instanceof THREE.Line || child instanceof THREE.Mesh) {
				child.geometry?.dispose();
				if (Array.isArray(child.material)) {
					child.material.forEach((m) => m.dispose());
				} else {
					child.material?.dispose();
				}
			}
		}

		const islands = this.entityStore.getIslands();
		const sandbars = this.entityStore.getSandbars();

		// Island Collision Polygons (Red #ef4444) & Docking Boundaries (Amber #f59e0b)
		const coastMat = new THREE.LineBasicMaterial({ color: 0xef4444, linewidth: 2 });
		const boundMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, linewidth: 2 });

		for (const isle of islands) {
			const sceneCenter = worldToScene(isle.x, isle.z);

			if (isle.coastline && isle.coastline.length >= 3) {
				const pts: THREE.Vector3[] = [];
				for (const [lx, lz] of isle.coastline) {
					pts.push(new THREE.Vector3(sceneCenter.x + lx, 0.6, sceneCenter.z + lz));
				}
				pts.push(pts[0].clone());
				const geo = new THREE.BufferGeometry().setFromPoints(pts);
				this.group.add(new THREE.Line(geo, coastMat));
			}

			if (isle.boundary && isle.boundary.length >= 3) {
				const bPts: THREE.Vector3[] = [];
				for (const [bx, bz] of isle.boundary) {
					bPts.push(new THREE.Vector3(sceneCenter.x + bx, 0.45, sceneCenter.z + bz));
				}
				bPts.push(bPts[0].clone());
				const bGeo = new THREE.BufferGeometry().setFromPoints(bPts);
				this.group.add(new THREE.Line(bGeo, boundMat));
			}
		}

		// Sandbar Footprint Polygons (Cyan #06b6d4)
		const sandbarMat = new THREE.LineBasicMaterial({ color: 0x06b6d4, linewidth: 2 });
		for (const sb of sandbars) {
			const sceneCenter = worldToScene(sb.x, sb.z);
			if (sb.polygon && sb.polygon.length >= 3) {
				const sPts: THREE.Vector3[] = [];
				for (const [lx, lz] of sb.polygon) {
					sPts.push(new THREE.Vector3(sceneCenter.x + lx, 0.35, sceneCenter.z + lz));
				}
				sPts.push(sPts[0].clone());
				const sGeo = new THREE.BufferGeometry().setFromPoints(sPts);
				this.group.add(new THREE.Line(sGeo, sandbarMat));
			}
		}
	}

	public dispose(): void {
		while (this.group.children.length > 0) {
			const child = this.group.children[0];
			this.group.remove(child);
			if (child instanceof THREE.Line || child instanceof THREE.Mesh) {
				child.geometry?.dispose();
				if (Array.isArray(child.material)) {
					child.material.forEach((m) => m.dispose());
				} else {
					child.material?.dispose();
				}
			}
		}
	}
}

