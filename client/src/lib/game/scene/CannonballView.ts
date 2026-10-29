import * as THREE from 'three';
import { worldToScene } from './coords';

export class CannonballView {
	public readonly group: THREE.Group;
	private readonly sphere: THREE.Mesh;
	private readonly specularDot: THREE.Mesh;
	private readonly tracerLine: THREE.Line;
	private readonly tracerGeo: THREE.BufferGeometry;
	private readonly tracerPositions: Float32Array;
	private readonly trailHistory: THREE.Vector3[] = [];
	private readonly maxTrailPoints = 12;

	private startWorldX: number;
	private startWorldZ: number;
	private currentWorldX: number;
	private currentWorldZ: number;
	private targetWorldX: number;
	private targetWorldZ: number;
	private vx: number;
	private vz: number;
	private speed: number;
	private totalDistance: number;
	private peakHeight: number;
	private isLanded = false;
	private hasSplashed = false;
	public onSplash?: (splashWorldX: number, splashWorldZ: number) => void;

	constructor(startX: number, startZ: number, vx: number, vz: number, customDist?: number) {
		this.group = new THREE.Group();
		this.startWorldX = startX;
		this.startWorldZ = startZ;
		this.currentWorldX = startX;
		this.currentWorldZ = startZ;
		this.vx = vx;
		this.vz = vz;

		// Estimate trajectory from velocity
		this.speed = Math.sqrt(vx * vx + vz * vz) || 60;
		if (customDist !== undefined && customDist > 0) {
			this.totalDistance = customDist;
		} else {
			this.totalDistance = Math.max(30, Math.min(150, this.speed * 1.5));
		}
		this.targetWorldX = startX + (vx / this.speed) * this.totalDistance;
		this.targetWorldZ = startZ + (vz / this.speed) * this.totalDistance;
		// Distance-scaled parabolic arc: 4m on close shots up to 20m on long lobs
		this.peakHeight = Math.max(4.0, Math.min(20.0, this.totalDistance * 0.15));

		// 1. Stylized Wind Waker Matte Charcoal Cast-Iron Sphere (Chunky 0.85m radius)
		const sphereGeo = new THREE.SphereGeometry(0.85, 14, 12);
		const sphereMat = new THREE.MeshStandardMaterial({
			color: 0x1f1f1f, // Dark iron
			roughness: 0.7,
			metalness: 0.4
		});
		this.sphere = new THREE.Mesh(sphereGeo, sphereMat);
		this.sphere.castShadow = true;
		this.group.add(this.sphere);

		// 2. Crisp Stylized White Specular Dot (Upper-Left Graphic Highlight)
		const dotGeo = new THREE.CircleGeometry(0.28, 12);
		const dotMat = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			side: THREE.DoubleSide,
			depthWrite: false
		});
		this.specularDot = new THREE.Mesh(dotGeo, dotMat);
		// Position at upper-left facet of sphere
		this.specularDot.position.set(-0.35, 0.55, 0.5);
		this.specularDot.rotation.set(-0.35, -0.4, 0);
		this.group.add(this.specularDot);

		// 3. Multi-point Glowing White Air-Streak Tracer Ribbon
		this.tracerPositions = new Float32Array(this.maxTrailPoints * 3);
		this.tracerGeo = new THREE.BufferGeometry();
		this.tracerGeo.setAttribute('position', new THREE.BufferAttribute(this.tracerPositions, 3));
		const tracerMat = new THREE.LineBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: 0.65,
			depthWrite: false
		});
		this.tracerLine = new THREE.Line(this.tracerGeo, tracerMat);
		this.group.add(this.tracerLine);

		// Set initial position
		this.update(startX, startZ);
	}

	getTargetWorldPos(): { x: number; z: number } {
		return { x: this.targetWorldX, z: this.targetWorldZ };
	}

	step(dt: number): boolean {
		if (this.isLanded) return false;

		const stepDist = this.speed * dt;
		this.currentWorldX += (this.vx / this.speed) * stepDist;
		this.currentWorldZ += (this.vz / this.speed) * stepDist;

		this.update(this.currentWorldX, this.currentWorldZ);

		// Trigger water splash puff once when crossing the water surface
		if (this.group.position.y <= 0.0 && !this.hasSplashed) {
			this.hasSplashed = true;
			this.onSplash?.(this.currentWorldX, this.currentWorldZ);
		}

		// Despawn once 5 meters below water level
		if (this.group.position.y <= -5.0) {
			this.isLanded = true;
			return false; // Despawned
		}

		return true; // Still active (airborne or plunging through water)
	}

	update(currentWorldX: number, currentWorldZ: number): void {
		this.currentWorldX = currentWorldX;
		this.currentWorldZ = currentWorldZ;
		const scenePos = worldToScene(currentWorldX, currentWorldZ);

		// Parabolic trajectory height
		const dx = currentWorldX - this.startWorldX;
		const dz = currentWorldZ - this.startWorldZ;
		const traveled = Math.sqrt(dx * dx + dz * dz);
		const s = this.totalDistance > 0 ? traveled / this.totalDistance : 0;

		// Height curve:
		// Starts at muzzle height y0 = 1.8m at s = 0.
		// Arches up to apex peakHeight during flight.
		// Pierces water surface at y = 0.0m exactly at s = 1.0 (target).
		// Continues downwards through the water for s > 1.0 until despawn.
		const y0 = 1.8;
		let elevation: number;
		if (s <= 1.0) {
			elevation = y0 * (1.0 - s) + 4.0 * this.peakHeight * s * (1.0 - s);
		} else {
			// Continuous downward plunge slope through water
			const exitSlope = y0 + 4.0 * this.peakHeight;
			elevation = -exitSlope * (s - 1.0);
		}

		this.group.position.set(scenePos.x, elevation, scenePos.z);

		// Always keep specular dot facing the camera
		this.specularDot.quaternion.copy(this.group.quaternion).invert();

		// Record trail in world space and update relative buffer
		this.trailHistory.unshift(new THREE.Vector3(scenePos.x, elevation, scenePos.z));
		if (this.trailHistory.length > this.maxTrailPoints) {
			this.trailHistory.pop();
		}

		const posAttr = this.tracerGeo.getAttribute('position') as THREE.BufferAttribute;
		for (let i = 0; i < this.maxTrailPoints; i++) {
			const pt = this.trailHistory[Math.min(i, this.trailHistory.length - 1)];
			posAttr.setXYZ(i, pt.x - scenePos.x, pt.y - elevation, pt.z - scenePos.z);
		}
		posAttr.needsUpdate = true;
	}

	dispose(): void {
		this.sphere.geometry.dispose();
		(this.sphere.material as THREE.Material).dispose();
		this.specularDot.geometry.dispose();
		(this.specularDot.material as THREE.Material).dispose();
		this.tracerGeo.dispose();
		(this.tracerLine.material as THREE.Material).dispose();
		if (this.group.parent) {
			this.group.parent.remove(this.group);
		}
	}
}

