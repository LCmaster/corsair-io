import * as THREE from 'three';
import { sampleWaveHeight } from './Ocean';
import { worldToScene, headingToSceneYaw } from './coords';
import { WakeRibbon } from './WakeRibbon';
import { ShipBillboard } from './ShipBillboard';

export class SloopMesh {
	public readonly group: THREE.Group;
	public readonly wake: WakeRibbon;
	public readonly billboard: ShipBillboard;
	private readonly hull: THREE.Mesh;
	private readonly sail: THREE.Mesh;

	constructor(isSelf = false) {
		this.group = new THREE.Group();
		this.wake = new WakeRibbon();
		this.billboard = new ShipBillboard();
		this.group.add(this.billboard.sprite);

		// Hull geometry: tapered ship hull (width 6, height 3, length 16)
		const hullGeo = new THREE.BoxGeometry(6, 3, 16);
		const hullMat = new THREE.MeshStandardMaterial({
			color: isSelf ? 0x2e7d32 : 0x6d4c41, // Greenish trim for player, rich wood for others
			roughness: 0.8,
			metalness: 0.1
		});
		this.hull = new THREE.Mesh(hullGeo, hullMat);
		this.hull.position.y = 1.0;
		this.hull.castShadow = true;
		this.hull.receiveShadow = true;
		this.group.add(this.hull);

		// Deck cabin / helm station (Stern is toward +Z in Three.js right-handed frame)
		const cabinGeo = new THREE.BoxGeometry(4.5, 2, 4);
		const cabinMat = new THREE.MeshStandardMaterial({ color: 0x4e342e });
		const cabin = new THREE.Mesh(cabinGeo, cabinMat);
		cabin.position.set(0, 2.5, 4);
		this.group.add(cabin);

		// Mast
		const mastGeo = new THREE.CylinderGeometry(0.25, 0.35, 18, 8);
		const mastMat = new THREE.MeshStandardMaterial({ color: 0x3e2723 });
		const mast = new THREE.Mesh(mastGeo, mastMat);
		mast.position.set(0, 10, -1);
		this.group.add(mast);

		// Main Sail
		const sailGeo = new THREE.PlaneGeometry(8, 12);
		const sailMat = new THREE.MeshStandardMaterial({
			color: 0xf5f5f0,
			roughness: 0.9,
			side: THREE.DoubleSide
		});
		this.sail = new THREE.Mesh(sailGeo, sailMat);
		this.sail.position.set(0, 11, -1);
		this.sail.rotation.y = Math.PI / 12; // Slight aesthetic billow angle
		this.group.add(this.sail);

		// Bowsprit pointing toward -Z (Forward in Three.js right-handed frame)
		const bowspritGeo = new THREE.CylinderGeometry(0.15, 0.2, 6, 6);
		bowspritGeo.rotateX(-Math.PI / 4);
		const bowsprit = new THREE.Mesh(bowspritGeo, mastMat);
		bowsprit.position.set(0, 3, -9.5);
		this.group.add(bowsprit);
	}

	updatePose(
		worldX: number,
		worldZ: number,
		heading: number,
		waveTime: number,
		rudder = 0,
		speed = 0,
		throttle = 0
	): void {
		// Sample wave height and normal for pitch/roll bobbing in world space
		const wave = sampleWaveHeight(worldX, worldZ, waveTime);
		const scenePos = worldToScene(worldX, worldZ);

		this.group.position.set(scenePos.x, wave.y - 0.3, scenePos.z);

		// Set rotation around Y from canonical heading to Three.js scene yaw
		const sceneYaw = headingToSceneYaw(heading);
		this.group.rotation.set(0, sceneYaw, 0);

		// Calculate pitch and roll from wave normal relative to ship orientation
		const cosH = Math.cos(heading);
		const sinH = Math.sin(heading);

		// Forward vector: (sinH, cosH), Right vector: (cosH, -sinH)
		const wavePitch = (wave.normal.x * sinH + wave.normal.z * cosH) * 0.35;
		const waveRoll = (wave.normal.x * cosH - wave.normal.z * sinH) * 0.45;

		// Dynamic 3D Hull Heeling (roll outward based on turn rate and speed)
		const speedRatio = Math.max(0, Math.min(1.0, speed / 25.0));
		const rollHeel = rudder * speedRatio * 0.15;

		// Acceleration Squat (pitch bow up on forward throttle)
		const pitchSquat = throttle > 0 ? 0.04 : 0.0;

		this.group.rotateX(wavePitch + pitchSquat);
		this.group.rotateZ(waveRoll + rollHeel);

		// Update dynamic foaming wake ribbon
		this.wake.update(worldX, worldZ, heading, speed, waveTime);
	}

	dispose(): void {
		this.billboard.dispose();
		this.wake.dispose();
		this.group.traverse((obj) => {
			if (obj instanceof THREE.Mesh) {
				obj.geometry.dispose();
				if (Array.isArray(obj.material)) {
					obj.material.forEach((m) => m.dispose());
				} else {
					obj.material.dispose();
				}
			}
		});
	}
}
