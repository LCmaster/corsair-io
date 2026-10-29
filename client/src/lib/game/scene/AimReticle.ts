import * as THREE from 'three';
import { worldToScene } from './coords';

export class AimReticle {
	public readonly mesh: THREE.Group;
	private readonly ringMesh: THREE.Mesh;
	private readonly coreMesh: THREE.Mesh;
	private readonly ringMat: THREE.MeshBasicMaterial;
	private readonly coreMat: THREE.MeshBasicMaterial;

	constructor() {
		this.mesh = new THREE.Group();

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
		this.mesh.add(this.ringMesh);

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
		this.mesh.add(this.coreMesh);

		this.mesh.position.y = 0.2; // Hover slightly above water plane
		this.mesh.visible = false;
	}

	update(worldX: number, worldZ: number, isValidArc: boolean): void {
		const scenePos = worldToScene(worldX, worldZ);
		this.mesh.position.x = scenePos.x;
		this.mesh.position.z = scenePos.z;

		// Color coding: cyan when aiming in active broadside sector, warning red in deadzone
		const targetColor = isValidArc ? 0x00e5ff : 0xff3d00;
		this.ringMat.color.setHex(targetColor);
		this.coreMat.color.setHex(targetColor);
		this.ringMat.opacity = isValidArc ? 0.9 : 0.5;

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
	}
}

