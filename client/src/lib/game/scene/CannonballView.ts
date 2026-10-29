import * as THREE from 'three';
import { worldToScene } from './coords';

export class CannonballView {
	public readonly group: THREE.Group;
	private readonly sphere: THREE.Mesh;
	private readonly specularDot: THREE.Mesh;
	private readonly tracerLine: THREE.Line;
	private readonly tracerGeo: THREE.BufferGeometry;
	private readonly tracerPositions: Float32Array;

	private startWorldX: number;
	private startWorldZ: number;
	private targetWorldX: number;
	private targetWorldZ: number;
	private totalDistance: number;
	private peakHeight: number;

	constructor(startX: number, startZ: number, vx: number, vz: number) {
		this.group = new THREE.Group();
		this.startWorldX = startX;
		this.startWorldZ = startZ;

		// Estimate trajectory from velocity
		const speed = Math.sqrt(vx * vx + vz * vz) || 60;
		// Default flight distance estimate ~60m to 120m
		this.totalDistance = Math.max(30, Math.min(150, speed * 1.5));
		this.targetWorldX = startX + (vx / speed) * this.totalDistance;
		this.targetWorldZ = startZ + (vz / speed) * this.totalDistance;
		// Distance-scaled parabolic arc: 4m on close shots up to 20m on long lobs
		this.peakHeight = Math.max(4.0, Math.min(20.0, this.totalDistance * 0.15));

		// 1. Stylized Wind Waker Matte Charcoal Cast-Iron Sphere
		const sphereGeo = new THREE.SphereGeometry(0.5, 12, 10);
		const sphereMat = new THREE.MeshStandardMaterial({
			color: 0x181818, // Matte dark charcoal iron
			roughness: 0.85,
			metalness: 0.5
		});
		this.sphere = new THREE.Mesh(sphereGeo, sphereMat);
		this.sphere.castShadow = true;
		this.group.add(this.sphere);

		// 2. Crisp Stylized White Specular Dot (Upper-Left Graphic Highlight)
		const dotGeo = new THREE.CircleGeometry(0.16, 12);
		const dotMat = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			side: THREE.DoubleSide,
			depthWrite: false
		});
		this.specularDot = new THREE.Mesh(dotGeo, dotMat);
		// Position at upper-left facet of sphere
		this.specularDot.position.set(-0.22, 0.35, 0.28);
		this.specularDot.rotation.set(-0.35, -0.4, 0);
		this.group.add(this.specularDot);

		// 3. Subtle White Air-Streak Tracer Ribbon
		this.tracerPositions = new Float32Array(6); // 2 vertices (current & trail)
		this.tracerGeo = new THREE.BufferGeometry();
		this.tracerGeo.setAttribute('position', new THREE.BufferAttribute(this.tracerPositions, 3));
		const tracerMat = new THREE.LineBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: 0.45,
			depthWrite: false
		});
		this.tracerLine = new THREE.Line(this.tracerGeo, tracerMat);
		this.group.add(this.tracerLine);
	}

	update(currentWorldX: number, currentWorldZ: number): void {
		const scenePos = worldToScene(currentWorldX, currentWorldZ);

		// Parabolic trajectory height
		const dx = currentWorldX - this.startWorldX;
		const dz = currentWorldZ - this.startWorldZ;
		const traveled = Math.sqrt(dx * dx + dz * dz);
		const s = Math.max(0, Math.min(1.0, traveled / this.totalDistance));
		// Parabolic curve: 4 * h * s * (1 - s)
		const elevation = 1.8 + 4.0 * this.peakHeight * s * (1.0 - s);

		// Update previous trail position for tracer line
		const prevX = this.group.position.x;
		const prevY = this.group.position.y;
		const prevZ = this.group.position.z;

		this.group.position.set(scenePos.x, elevation, scenePos.z);

		// Always keep specular dot facing the camera
		this.specularDot.quaternion.copy(this.group.quaternion).invert();

		// Update tracer line relative to cannonball center
		if (prevX !== 0 || prevZ !== 0) {
			const posAttr = this.tracerGeo.getAttribute('position') as THREE.BufferAttribute;
			// Vertex 0: center of ball
			posAttr.setXYZ(0, 0, 0, 0);
			// Vertex 1: trail position
			const trailDx = prevX - scenePos.x;
			const trailDy = prevY - elevation;
			const trailDz = prevZ - scenePos.z;
			posAttr.setXYZ(1, trailDx, trailDy, trailDz);
			posAttr.needsUpdate = true;
		}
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

