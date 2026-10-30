import * as THREE from 'three';
import { worldToScene } from './coords';

export class SalvageHookMesh {
	public readonly group: THREE.Group;
	private readonly grapnelGroup: THREE.Group;
	private readonly eyeletMesh: THREE.Mesh;
	private readonly ropeMesh: THREE.Mesh;
	private readonly ropeLine: THREE.Line;
	private readonly ropeGeo: THREE.BufferGeometry;
	private readonly ropePositions: Float32Array;
	private readonly hookRingPos = new THREE.Vector3();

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

		// 1. Giant Single Forged Iron Sea Fishing Hook
		this.grapnelGroup = new THREE.Group();

		// Materials: Dark Wrought Iron, Burnished Brass Eyelet, Polished Steel Point/Barb
		const ironMat = new THREE.MeshStandardMaterial({
			color: 0x34373d, // Weathered tempered naval iron
			roughness: 0.45,
			metalness: 0.75
		});
		const brassMat = new THREE.MeshStandardMaterial({
			color: 0xe5aa38, // Bright burnished nautical brass
			roughness: 0.3,
			metalness: 0.8
		});
		const steelMat = new THREE.MeshStandardMaterial({
			color: 0xe2e6ec, // Polished chrome-steel tip & barb
			roughness: 0.25,
			metalness: 0.9
		});

		// Top Brass Eyelet Ring (for thick hemp hawser attachment)
		const ringGeo = new THREE.TorusGeometry(0.32, 0.09, 12, 24);
		this.eyeletMesh = new THREE.Mesh(ringGeo, brassMat);
		this.eyeletMesh.position.set(0, 1.45, 0);
		this.eyeletMesh.castShadow = true;
		this.grapnelGroup.add(this.eyeletMesh);

		// Heavy Vertical Iron Shank
		const shankGeo = new THREE.CylinderGeometry(0.2, 0.22, 2.2, 12);
		const shank = new THREE.Mesh(shankGeo, ironMat);
		shank.position.set(0, 0.35, 0);
		shank.castShadow = true;
		this.grapnelGroup.add(shank);

		// Sweeping U-Bend / Throat (180° curved torus segment from shank to point)
		const bendGeo = new THREE.TorusGeometry(0.9, 0.2, 12, 24, Math.PI);
		const bend = new THREE.Mesh(bendGeo, ironMat);
		bend.rotation.z = Math.PI;
		bend.position.set(0.9, -0.75, 0);
		bend.castShadow = true;
		this.grapnelGroup.add(bend);

		// Rising Point Arm
		const armGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.8, 12);
		const arm = new THREE.Mesh(armGeo, ironMat);
		arm.position.set(1.74, -0.35, 0);
		arm.rotation.z = 0.16;
		arm.castShadow = true;
		this.grapnelGroup.add(arm);

		// Sharp Tapered Point / Tip
		const tipGeo = new THREE.ConeGeometry(0.18, 0.75, 12);
		const tip = new THREE.Mesh(tipGeo, steelMat);
		tip.position.set(1.64, 0.42, 0);
		tip.rotation.z = 0.22;
		tip.castShadow = true;
		this.grapnelGroup.add(tip);

		// Inward-Facing Triangular Barb
		const barbGeo = new THREE.ConeGeometry(0.12, 0.55, 8);
		const barb = new THREE.Mesh(barbGeo, steelMat);
		barb.position.set(1.46, 0.12, 0);
		barb.rotation.z = -1.15;
		barb.castShadow = true;
		this.grapnelGroup.add(barb);

		// Giant formidable fishing hook scale
		this.grapnelGroup.scale.set(1.3, 1.3, 1.3);
		this.group.add(this.grapnelGroup);

		// 2. Thick 3D Braided Golden Hemp Rope Cylinder (0.44m diameter)
		const ropeCylGeo = new THREE.CylinderGeometry(0.22, 0.22, 1.0, 8);
		const ropeMeshMat = new THREE.MeshStandardMaterial({
			color: 0xdfb470, // Natural bright golden braided hemp
			roughness: 0.8,
			metalness: 0.1
		});
		this.ropeMesh = new THREE.Mesh(ropeCylGeo, ropeMeshMat);
		this.ropeMesh.castShadow = true;
		this.group.add(this.ropeMesh);

		// 3. Fallback/Complementary Line
		this.ropePositions = new Float32Array(6);
		this.ropeGeo = new THREE.BufferGeometry();
		this.ropeGeo.setAttribute('position', new THREE.BufferAttribute(this.ropePositions, 3));
		const ropeLineMat = new THREE.LineBasicMaterial({
			color: 0xdfb470,
			depthWrite: false
		});
		this.ropeLine = new THREE.Line(this.ropeGeo, ropeLineMat);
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
				// High loft throw arc
				grapnelPos.y += 4.0 * outP * (1.0 - outP) * 4.5;
			} else {
				const backP = (progress - 0.5) * 2.0;
				grapnelPos = new THREE.Vector3().lerpVectors(this.targetPos, this.startPos, backP);
			}
		}

		this.grapnelGroup.position.copy(grapnelPos);
		// Orient grapnel towards motion
		this.grapnelGroup.lookAt(this.startPos);

		// Compute exact world position of the brass eyelet ring for rope attachment
		this.grapnelGroup.updateMatrixWorld(true);
		this.eyeletMesh.getWorldPosition(this.hookRingPos);

		// Update thick 3D solid hemp hawser cylinder between ship deck and the hook's brass eyelet ring
		const delta = new THREE.Vector3().subVectors(this.hookRingPos, this.startPos);
		const dist = delta.length();
		if (dist > 0.1) {
			this.ropeMesh.visible = true;
			this.ropeMesh.position.copy(this.startPos).addScaledVector(delta, 0.5);
			this.ropeMesh.scale.set(1.0, dist, 1.0);
			this.ropeMesh.quaternion.setFromUnitVectors(
				new THREE.Vector3(0, 1, 0),
				delta.clone().normalize()
			);
		} else {
			this.ropeMesh.visible = false;
		}

		// Also update fallback line buffer for test assertion compatibility
		const posAttr = this.ropeGeo.getAttribute('position') as THREE.BufferAttribute;
		posAttr.setXYZ(0, this.startPos.x, this.startPos.y, this.startPos.z);
		posAttr.setXYZ(1, this.hookRingPos.x, this.hookRingPos.y, this.hookRingPos.z);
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

	isReeling(): boolean {
		return this.isAnimating && this.isReelingCrate;
	}

	getGrapnelPosition(): THREE.Vector3 {
		return this.grapnelGroup.position.clone();
	}

	getReelProgress(): number {
		if (!this.isAnimating) return 1.0;
		const elapsed = performance.now() - this.animStartTime;
		return Math.min(1.0, elapsed / this.animDurationMs);
	}

	getEyeletWorldPosition(): THREE.Vector3 {
		this.grapnelGroup.updateMatrixWorld(true);
		const pos = new THREE.Vector3();
		this.eyeletMesh.getWorldPosition(pos);
		return pos;
	}

	dispose(): void {
		this.ropeMesh.geometry.dispose();
		(this.ropeMesh.material as THREE.Material).dispose();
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

