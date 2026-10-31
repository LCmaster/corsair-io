import * as THREE from 'three';
import type { WakeConfig } from './wake_config';

export interface WakeSample {
	position: THREE.Vector3; // scene coordinates (X, Y, Z)
	tangent: THREE.Vector3; // forward movement direction
	normal: THREE.Vector3; // horizontal right perpendicular (Starboard)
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
	 * Records a historical movement sample along the vessel's path.
	 * Evaluates strictly orthogonal forward tangent and starboard normal from vessel orientation.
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

		// In Three.js coordinates, heading 0 (North) points to -Z, Starboard is +X (+pi/2)
		// Analytically orthogonal orientation vectors ensure zero wobbling, twisting, or rudder lever arm artifacts
		const tangent = new THREE.Vector3(Math.sin(headingRad), 0, -Math.cos(headingRad)).normalize();
		const normal = new THREE.Vector3(Math.cos(headingRad), 0, Math.sin(headingRad)).normalize();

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
