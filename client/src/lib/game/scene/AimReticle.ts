import * as THREE from 'three';
import { worldToScene } from './coords';

export class AimReticle {
	public readonly mesh: THREE.Group;
	private readonly reticleGroup: THREE.Group;
	private readonly ringMesh: THREE.Mesh;
	private readonly coreMesh: THREE.Mesh;
	private readonly ringMat: THREE.MeshBasicMaterial;
	private readonly coreMat: THREE.MeshBasicMaterial;

	// 35m Salvage Hook Range Perimeter Ring
	private readonly hookRangeMesh: THREE.Mesh;
	private readonly hookRangeMat: THREE.MeshBasicMaterial;

	private mode: 'cannon' | 'hook' = 'cannon';

	constructor() {
		this.mesh = new THREE.Group();

		// Subgroup for the mobile cursor reticle
		this.reticleGroup = new THREE.Group();
		this.mesh.add(this.reticleGroup);

		// 1. Outer Aim Ring
		const ringGeo = new THREE.RingGeometry(3.5, 4.5, 32);
		ringGeo.rotateX(-Math.PI / 2);
		this.ringMat = new THREE.MeshBasicMaterial({
			color: 0x00e5ff, // Bright glowing nautical cyan
			transparent: true,
			opacity: 0.85,
			side: THREE.DoubleSide,
			depthWrite: false
		});
		this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
		this.reticleGroup.add(this.ringMesh);

		// 2. Inner Reticle Target Disc
		const coreGeo = new THREE.RingGeometry(0.8, 1.4, 16);
		coreGeo.rotateX(-Math.PI / 2);
		this.coreMat = new THREE.MeshBasicMaterial({
			color: 0x00e5ff,
			transparent: true,
			opacity: 0.9,
			side: THREE.DoubleSide,
			depthWrite: false
		});
		this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
		this.reticleGroup.add(this.coreMesh);

		// 3. Salvage Hook 35m Range Perimeter Ring (Centered on ship in Hook mode)
		const rangeGeo = new THREE.RingGeometry(34.6, 35.0, 64);
		rangeGeo.rotateX(-Math.PI / 2);
		this.hookRangeMat = new THREE.MeshBasicMaterial({
			color: 0x00e5ff,
			transparent: true,
			opacity: 0.4,
			side: THREE.DoubleSide,
			depthWrite: false
		});
		this.hookRangeMesh = new THREE.Mesh(rangeGeo, this.hookRangeMat);
		this.hookRangeMesh.visible = false;
		this.mesh.add(this.hookRangeMesh);

		this.mesh.position.y = 0.2; // Hover slightly above water plane
		this.mesh.visible = false;
	}

	setMode(mode: 'cannon' | 'hook'): void {
		this.mode = mode;
		this.hookRangeMesh.visible = mode === 'hook';
	}

	getMode(): 'cannon' | 'hook' {
		return this.mode;
	}

	update(
		worldX: number,
		worldZ: number,
		isValidArc: boolean,
		shipWorldX = worldX,
		shipWorldZ = worldZ,
		isCrateLocked = false
	): void {
		const scenePos = worldToScene(worldX, worldZ);
		this.mesh.position.x = scenePos.x;
		this.mesh.position.z = scenePos.z;

		if (this.mode === 'hook') {
			// Center the 35m perimeter ring on the player ship in world space
			const shipScenePos = worldToScene(shipWorldX, shipWorldZ);
			this.hookRangeMesh.position.x = shipScenePos.x - scenePos.x;
			this.hookRangeMesh.position.z = shipScenePos.z - scenePos.z;
			this.hookRangeMesh.visible = true;

			if (isCrateLocked) {
				// Vibrant golden lock-on when hovering over a valid salvage crate
				this.ringMat.color.setHex(0xffd700);
				this.coreMat.color.setHex(0xffd700);
				this.ringMat.opacity = 1.0;
				this.reticleGroup.scale.set(1.3, 1.3, 1.3);
			} else {
				this.ringMat.color.setHex(0x00e5ff);
				this.coreMat.color.setHex(0x00e5ff);
				this.ringMat.opacity = 0.8;
				this.reticleGroup.scale.set(0.9, 0.9, 0.9);
			}
		} else {
			this.hookRangeMesh.visible = false;
			this.reticleGroup.scale.set(1.0, 1.0, 1.0);
			const targetColor = isValidArc ? 0x00e5ff : 0xff3d00;
			this.ringMat.color.setHex(targetColor);
			this.coreMat.color.setHex(targetColor);
			this.ringMat.opacity = isValidArc ? 0.9 : 0.5;
		}

		this.mesh.visible = true;
	}

	hide(): void {
		this.mesh.visible = false;
	}

	dispose(): void {
		this.ringMesh.geometry.dispose();
		this.ringMat.dispose();
		this.coreMesh.geometry.dispose();
		this.coreMat.dispose();
		this.hookRangeMesh.geometry.dispose();
		this.hookRangeMat.dispose();
	}
}

