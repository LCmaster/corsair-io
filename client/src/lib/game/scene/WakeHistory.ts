import * as THREE from 'three';
import type { WakeConfig } from './wake_config';

export interface WakeSample {
	position: THREE.Vector3; // scene coordinates (X, Y, Z)
	tangent: THREE.Vector3; // normalized movement direction
	normal: THREE.Vector3; // horizontal right perpendicular: (-tangent.z, 0, tangent.x)
	speed: number;
	timestamp: number;
}

export class WakeHistory {
	private readonly samples: WakeSample[] = [];
	private readonly maxCapacity: number;
	private lastSampleTime = 0;
	private readonly lastSamplePos = new THREE.Vector3(Infinity, Infinity, Infinity);

	constructor(maxCapacity = 75) {
		this.maxCapacity = maxCapacity;
	}

	/**
	 * Records a historical movement sample along the vessel's true path.
	 * Returns true if a new sample was appended.
	 */
	public addSample(
		pos: THREE.Vector3,
		headingRad: number, // Scene yaw in radians
		speed: number,
		elapsed: number,
		config: WakeConfig
	): boolean {
		// Detect teleportation / respawn: distance jump > threshold clears history
		if (this.samples.length > 0) {
			const dist = pos.distanceTo(this.lastSamplePos);
			if (dist > config.teleportDistanceThreshold) {
				this.clear();
			}
		}

		// Stationary vessel produces no new wake
		if (speed < config.minSpeed) {
			return false;
		}

		// Throttle by sample interval
		if (elapsed - this.lastSampleTime < config.sampleInterval) {
			return false;
		}

		// Throttle by distance moved
		if (this.samples.length > 0 && pos.distanceTo(this.lastSamplePos) < config.sampleDistance) {
			return false;
		}

		// Calculate true tangent from movement vector or fallback to scene heading
		// In Three.js coordinates, heading 0 (North) points to -Z and Starboard (Right) is +X
		let tangent = new THREE.Vector3(Math.sin(headingRad), 0, -Math.cos(headingRad));
		if (this.samples.length > 0) {
			const delta = new THREE.Vector3().subVectors(pos, this.lastSamplePos);
			delta.y = 0;
			if (delta.lengthSq() > 0.0001) {
				tangent = delta.normalize();
			}
		}

		// Perpendicular horizontal right vector: (-tangent.z, 0, tangent.x)
		const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

		this.samples.push({
			position: pos.clone(),
			tangent,
			normal,
			speed,
			timestamp: elapsed
		});

		this.lastSampleTime = elapsed;
		this.lastSamplePos.copy(pos);

		if (this.samples.length > this.maxCapacity) {
			this.samples.shift();
		}

		return true;
	}

	/**
	 * Prunes expired samples older than configured lifetime.
	 */
	public prune(elapsed: number, lifetime: number): void {
		while (this.samples.length > 0 && elapsed - this.samples[0].timestamp > lifetime) {
			this.samples.shift();
		}
	}

	public getSamples(): readonly WakeSample[] {
		return this.samples;
	}

	public getCount(): number {
		return this.samples.length;
	}

	public clear(): void {
		this.samples.length = 0;
		this.lastSamplePos.set(Infinity, Infinity, Infinity);
		this.lastSampleTime = 0;
	}
}
