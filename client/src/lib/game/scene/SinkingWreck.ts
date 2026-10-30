import * as THREE from 'three';

interface ActiveSinkingWreck {
	group: THREE.Group;
	startX: number;
	startZ: number;
	heading: number;
	elapsed: number;
	duration: number;
	isSelf: boolean;
	foamPlates: THREE.Mesh[];
}

/**
 * Manages dramatic 2.0-second nose-dive sinking sequences for destroyed vessels.
 * Tilts the ship bow-down to ~90 degrees, plunging beneath the waves with bubble and foam FX.
 */
export class SinkingWreckManager {
	private readonly scene: THREE.Scene;
	private activeWrecks: ActiveSinkingWreck[] = [];

	constructor(scene: THREE.Scene) {
		this.scene = scene;
	}

	/**
	 * Spawns a sinking wreck using a cloned ship model.
	 */
	spawnWreck(
		shipMeshSource: THREE.Group,
		x: number,
		z: number,
		heading: number,
		isSelf: boolean = false
	): void {
		// Deep clone ship hierarchy so removal of active ship doesn't affect the wreck
		const wreckGroup = shipMeshSource.clone(true);
		wreckGroup.position.set(x, 0, z);
		wreckGroup.rotation.y = heading;

		// Waterline plunge foam ring
		const foamGeo = new THREE.RingGeometry(3.0, 14.0, 32);
		const foamMat = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: 0.85,
			side: THREE.DoubleSide,
			depthWrite: false
		});
		const foamPlate = new THREE.Mesh(foamGeo, foamMat);
		foamPlate.rotation.x = -Math.PI / 2;
		foamPlate.position.set(x, 0.1, z);

		this.scene.add(wreckGroup);
		this.scene.add(foamPlate);

		this.activeWrecks.push({
			group: wreckGroup,
			startX: x,
			startZ: z,
			heading,
			elapsed: 0,
			duration: 2.0, // exactly 2.0s dramatic dive
			isSelf,
			foamPlates: [foamPlate]
		});
	}

	/**
	 * Advances sinking animations: progressive ~90 deg bow-down pitch, vertical plunge, and foam dissipation.
	 */
	update(dt: number, onSelfSunkDone?: () => void): void {
		if (this.activeWrecks.length === 0) return;

		const remaining: ActiveSinkingWreck[] = [];

		for (const wreck of this.activeWrecks) {
			wreck.elapsed += dt;
			const t = Math.min(1.0, wreck.elapsed / wreck.duration);

			// Accelerating bow-down pitch from 0 to 90 degrees (Math.PI / 2 radians)
			const pitchAngle = Math.pow(t, 1.25) * (Math.PI / 2);

			// Plunge downwards to -18 meters under sea level
			const plungeDepth = -Math.pow(t, 1.4) * 18.0;

			// Apply rotation: heading on Y, then nose-dive pitch on local X
			wreck.group.rotation.y = wreck.heading;
			wreck.group.rotation.x = pitchAngle;
			wreck.group.position.y = plungeDepth;

			// Expand waterline foam ring and fade opacity
			for (const foam of wreck.foamPlates) {
				const foamScale = 1.0 + t * 1.5;
				foam.scale.set(foamScale, foamScale, 1.0);
				(foam.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 * (1.0 - t));
			}

			if (t >= 1.0) {
				// Sinking dive complete
				this.disposeWreck(wreck);
				if (wreck.isSelf && onSelfSunkDone) {
					onSelfSunkDone();
				}
				continue;
			}

			remaining.push(wreck);
		}

		this.activeWrecks = remaining;
	}

	private disposeWreck(wreck: ActiveSinkingWreck): void {
		this.scene.remove(wreck.group);
		for (const foam of wreck.foamPlates) {
			this.scene.remove(foam);
			(foam.material as THREE.Material).dispose();
			foam.geometry.dispose();
		}
	}

	/**
	 * Cleans up all live sinking wrecks.
	 */
	dispose(): void {
		for (const wreck of this.activeWrecks) {
			this.disposeWreck(wreck);
		}
		this.activeWrecks = [];
	}
}

