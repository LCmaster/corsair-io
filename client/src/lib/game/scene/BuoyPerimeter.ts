import * as THREE from 'three';
import { sampleWaveHeight } from './Ocean';

export interface BuoyPerimeterOptions {
	worldSize: number;
	spacing?: number;
}

export class BuoyPerimeter {
	public readonly group: THREE.Group;
	private readonly worldSize: number;
	private readonly spacing: number;
	private readonly buoyPositions: { x: number; z: number }[] = [];

	private buoyMesh: THREE.InstancedMesh;
	private lanternMesh: THREE.InstancedMesh;
	private ropeMesh: THREE.LineSegments;

	private dummy = new THREE.Object3D();

	constructor(options: BuoyPerimeterOptions) {
		this.worldSize = options.worldSize;
		this.spacing = options.spacing ?? 80;
		this.group = new THREE.Group();

		// 1. Calculate buoy positions along 4 perimeter edges
		const steps = Math.ceil(this.worldSize / this.spacing);
		const stepSize = this.worldSize / steps;

		// South (Z = 0) and North (Z = worldSize)
		for (let i = 0; i <= steps; i++) {
			const x = i * stepSize;
			this.buoyPositions.push({ x, z: 0 });
			this.buoyPositions.push({ x, z: this.worldSize });
		}

		// West (X = 0) and East (X = worldSize) (omit corners already placed)
		for (let i = 1; i < steps; i++) {
			const z = i * stepSize;
			this.buoyPositions.push({ x: 0, z });
			this.buoyPositions.push({ x: this.worldSize, z });
		}

		const totalBuoys = this.buoyPositions.length;

		// 2. Buoy body geometry (conical marine hazard floater)
		const buoyGeo = new THREE.CylinderGeometry(0.8, 1.4, 2.8, 8);
		const buoyMat = new THREE.MeshStandardMaterial({
			color: 0xcc2222, // Marine warning red
			roughness: 0.4,
			metalness: 0.3
		});
		this.buoyMesh = new THREE.InstancedMesh(buoyGeo, buoyMat, totalBuoys);
		this.buoyMesh.castShadow = true;
		this.group.add(this.buoyMesh);

		// 3. Lantern globe geometry (amber emissive glow)
		const lanternGeo = new THREE.SphereGeometry(0.45, 8, 8);
		const lanternMat = new THREE.MeshStandardMaterial({
			color: 0xff9900,
			emissive: 0xff6600,
			emissiveIntensity: 2.0,
			roughness: 0.2
		});
		this.lanternMesh = new THREE.InstancedMesh(lanternGeo, lanternMat, totalBuoys);
		this.group.add(this.lanternMesh);

		// 4. Hazard rope connecting line segments along border
		const ropePoints: number[] = [];
		// South edge
		for (let i = 0; i < steps; i++) {
			ropePoints.push(i * stepSize, 0.4, 0, (i + 1) * stepSize, 0.4, 0);
		}
		// North edge
		for (let i = 0; i < steps; i++) {
			ropePoints.push(i * stepSize, 0.4, this.worldSize, (i + 1) * stepSize, 0.4, this.worldSize);
		}
		// West edge
		for (let i = 0; i < steps; i++) {
			ropePoints.push(0, 0.4, i * stepSize, 0, 0.4, (i + 1) * stepSize);
		}
		// East edge
		for (let i = 0; i < steps; i++) {
			ropePoints.push(this.worldSize, 0.4, i * stepSize, this.worldSize, 0.4, (i + 1) * stepSize);
		}

		const ropeGeo = new THREE.BufferGeometry();
		ropeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ropePoints, 3));
		const ropeMat = new THREE.LineBasicMaterial({
			color: 0xffcc00,
			linewidth: 2,
			transparent: true,
			opacity: 0.8
		});
		this.ropeMesh = new THREE.LineSegments(ropeGeo, ropeMat);
		this.group.add(this.ropeMesh);

		// Initialize default transforms
		this.update(0, this.worldSize / 2, this.worldSize / 2);
	}

	update(waveTime: number, playerX: number, playerZ: number): void {
		const maxDistSq = 900 * 900; // only dynamic bob within active camera distance

		for (let i = 0; i < this.buoyPositions.length; i++) {
			const pos = this.buoyPositions[i];
			const dx = pos.x - playerX;
			const dz = pos.z - playerZ;
			const distSq = dx * dx + dz * dz;

			let y = 0.5;
			if (distSq < maxDistSq) {
				const wave = sampleWaveHeight(pos.x, pos.z, waveTime);
				y = wave.y + 0.3;
			}

			// Buoy Body
			this.dummy.position.set(pos.x, y, pos.z);
			this.dummy.rotation.set(0, 0, 0);
			this.dummy.updateMatrix();
			this.buoyMesh.setMatrixAt(i, this.dummy.matrix);

			// Lantern on top
			this.dummy.position.set(pos.x, y + 1.8, pos.z);
			this.dummy.updateMatrix();
			this.lanternMesh.setMatrixAt(i, this.dummy.matrix);
		}

		this.buoyMesh.instanceMatrix.needsUpdate = true;
		this.lanternMesh.instanceMatrix.needsUpdate = true;
	}

	dispose(): void {
		this.buoyMesh.geometry.dispose();
		if (Array.isArray(this.buoyMesh.material)) {
			this.buoyMesh.material.forEach((m) => m.dispose());
		} else {
			this.buoyMesh.material.dispose();
		}

		this.lanternMesh.geometry.dispose();
		if (Array.isArray(this.lanternMesh.material)) {
			this.lanternMesh.material.forEach((m) => m.dispose());
		} else {
			this.lanternMesh.material.dispose();
		}

		this.ropeMesh.geometry.dispose();
		if (Array.isArray(this.ropeMesh.material)) {
			this.ropeMesh.material.forEach((m) => m.dispose());
		} else {
			this.ropeMesh.material.dispose();
		}
	}
}
