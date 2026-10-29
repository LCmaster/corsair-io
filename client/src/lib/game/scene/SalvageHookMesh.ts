import * as THREE from 'three';
import { worldToScene } from './coords';

export class SalvageHookMesh {
	public readonly group: THREE.Group;
	private readonly grapnelGroup: THREE.Group;
	private readonly ropeLine: THREE.Line;
	private readonly ropeGeo: THREE.BufferGeometry;
	private readonly ropePositions: Float32Array;

	private isAnimating = false;
	private animStartTime = 0;
	private animDurationMs = 300;
	private startPos = new THREE.Vector3();
	private targetPos = new THREE.Vector3();
	private isReelingCrate = false;
	private onFinishCallback: (() => void) | null = null;

	constructor() {
		this.group = new THREE.Group();
		this.group.name = 'SalvageHook';

		// 1. Three-Pronged Forged Iron Grapnel
		this.grapnelGroup = new THREE.Group();
		const ironMat = new THREE.MeshStandardMaterial({
			color: 0x26272b, // Dark weathered wrought iron
			roughness: 0.8,
			metalness: 0.6
		});

		// Central Shank
		const shankGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.85, 8);
		const shank = new THREE.Mesh(shankGeo, ironMat);
		shank.castShadow = true;
		this.grapnelGroup.add(shank);

		// Top Eyelet Ring (for hemp rope attachment)
		const ringGeo = new THREE.TorusGeometry(0.18, 0.045, 8, 16);
		const eyelet = new THREE.Mesh(ringGeo, ironMat);
		eyelet.position.y = 0.45;
		this.grapnelGroup.add(eyelet);

		// 3 Curved Barbed Flukes at 120-degree intervals
		const flukeArmGeo = new THREE.CylinderGeometry(0.06, 0.09, 0.45, 6);
		const barbGeo = new THREE.ConeGeometry(0.09, 0.28, 6);

		for (let i = 0; i < 3; i++) {
			const angle = (i * Math.PI * 2) / 3;
			const flukeGroup = new THREE.Group();
			flukeGroup.rotation.y = angle;

			// Outward arm
			const arm = new THREE.Mesh(flukeArmGeo, ironMat);
			arm.position.set(0.2, -0.35, 0);
			arm.rotation.z = Math.PI / 3.5;
			flukeGroup.add(arm);

			// Upward curved barb
			const barb = new THREE.Mesh(barbGeo, ironMat);
			barb.position.set(0.38, -0.18, 0);
			barb.rotation.z = -Math.PI / 6;
			flukeGroup.add(barb);

			this.grapnelGroup.add(flukeGroup);
		}

		this.grapnelGroup.scale.set(1.2, 1.2, 1.2);
		this.group.add(this.grapnelGroup);

		// 2. Taut Braided Hemp Rope
		this.ropePositions = new Float32Array(6);
		this.ropeGeo = new THREE.BufferGeometry();
		this.ropeGeo.setAttribute('position', new THREE.BufferAttribute(this.ropePositions, 3));
		const ropeMat = new THREE.LineBasicMaterial({
			color: 0xc89d68, // Natural golden hemp fiber
			linewidth: 2,
			depthWrite: false
		});
		this.ropeLine = new THREE.Line(this.ropeGeo, ropeMat);
		this.group.add(this.ropeLine);

		this.group.visible = false;
	}

	startReel(
		shipX: number,
		shipZ: number,
		crateX: number,
		crateZ: number,
		durationSec = 0.3,
		onComplete?: () => void
	): void {
		const shipScene = worldToScene(shipX, shipZ);
		const crateScene = worldToScene(crateX, crateZ);

		this.startPos.set(shipScene.x, 2.0, shipScene.z);
		this.targetPos.set(crateScene.x, 0.3, crateScene.z);

		this.isReelingCrate = true;
		this.animDurationMs = durationSec * 1000;
		this.animStartTime = performance.now();
		this.onFinishCallback = onComplete ?? null;
		this.isAnimating = true;
		this.group.visible = true;
	}

	startMissZip(
		shipX: number,
		shipZ: number,
		targetX: number,
		targetZ: number,
		durationSec = 0.25,
		onComplete?: () => void
	): void {
		const shipScene = worldToScene(shipX, shipZ);
		const targetScene = worldToScene(targetX, targetZ);

		this.startPos.set(shipScene.x, 2.0, shipScene.z);
		this.targetPos.set(targetScene.x, 0.1, targetScene.z);

		this.isReelingCrate = false;
		this.animDurationMs = durationSec * 1000;
		this.animStartTime = performance.now();
		this.onFinishCallback = onComplete ?? null;
		this.isAnimating = true;
		this.group.visible = true;
	}

	update(shipWorldX: number, shipWorldZ: number, now = performance.now()): void {
		if (!this.isAnimating) return;

		const shipScene = worldToScene(shipWorldX, shipWorldZ);
		this.startPos.set(shipScene.x, 2.0, shipScene.z);

		const elapsed = now - this.animStartTime;
		const progress = Math.min(1.0, elapsed / this.animDurationMs);

		let grapnelPos: THREE.Vector3;
		if (this.isReelingCrate) {
			// Crate is dragged from targetPos back to ship
			grapnelPos = new THREE.Vector3().lerpVectors(this.targetPos, this.startPos, progress);
		} else {
			// Miss: flies out to target (first half), then zips back (second half)
			if (progress <= 0.5) {
				const outP = progress * 2.0;
				grapnelPos = new THREE.Vector3().lerpVectors(this.startPos, this.targetPos, outP);
			} else {
				const backP = (progress - 0.5) * 2.0;
				grapnelPos = new THREE.Vector3().lerpVectors(this.targetPos, this.startPos, backP);
			}
		}

		this.grapnelGroup.position.copy(grapnelPos);
		// Orient grapnel towards motion
		this.grapnelGroup.lookAt(this.startPos);

		// Update 3D hemp rope between ship origin and grapnel
		const posAttr = this.ropeGeo.getAttribute('position') as THREE.BufferAttribute;
		posAttr.setXYZ(0, this.startPos.x, this.startPos.y, this.startPos.z);
		posAttr.setXYZ(1, grapnelPos.x, grapnelPos.y, grapnelPos.z);
		posAttr.needsUpdate = true;

		if (progress >= 1.0) {
			this.isAnimating = false;
			this.group.visible = false;
			if (this.onFinishCallback) {
				this.onFinishCallback();
				this.onFinishCallback = null;
			}
		}
	}

	dispose(): void {
		this.ropeGeo.dispose();
		(this.ropeLine.material as THREE.Material).dispose();
		this.grapnelGroup.traverse((child) => {
			if (child instanceof THREE.Mesh) {
				child.geometry.dispose();
				if (Array.isArray(child.material)) {
					child.material.forEach((m) => m.dispose());
				} else {
					child.material.dispose();
				}
			}
		});
		if (this.group.parent) {
			this.group.parent.remove(this.group);
		}
	}
}

