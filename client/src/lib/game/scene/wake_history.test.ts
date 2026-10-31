import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { WakeHistory } from './WakeHistory';
import { DefaultWakeConfig } from './wake_config';

describe('WakeHistory Trajectory Buffer', () => {
	it('records movement samples and limits capacity', () => {
		const history = new WakeHistory(10);
		const config = { ...DefaultWakeConfig, sampleInterval: 0.01, sampleDistance: 0.1 };

		// Stationary: should not record
		expect(history.addSample(new THREE.Vector3(0, 0, 0), 0, 0, 1.0, config)).toBe(false);
		expect(history.getCount()).toBe(0);

		// Moving forward: records
		expect(history.addSample(new THREE.Vector3(0, 0, 0), 0, 10.0, 1.0, config)).toBe(true);
		expect(history.addSample(new THREE.Vector3(0, 0, 2), 0, 10.0, 1.05, config)).toBe(true);
		expect(history.getCount()).toBe(2);

		// Capacity constraint
		for (let i = 3; i < 20; i++) {
			history.addSample(new THREE.Vector3(0, 0, i * 2), 0, 10.0, 1.0 + i * 0.05, config);
		}
		expect(history.getCount()).toBe(10);
	});

	it('computes perpendicular normals for ribbon divergence', () => {
		const history = new WakeHistory(10);
		const config = { ...DefaultWakeConfig, sampleInterval: 0.01, sampleDistance: 0.1 };

		// Heading 0 rad (North, pointing towards -Z in Three.js)
		history.addSample(new THREE.Vector3(0, 0, 0), 0, 15.0, 1.0, config);

		const samples = history.getSamples();
		const latest = samples[samples.length - 1];

		// Forward tangent should be (0, 0, -1) pointing North
		expect(latest.tangent.x).toBeCloseTo(0.0, 2);
		expect(latest.tangent.z).toBeCloseTo(-1.0, 2);

		// Starboard right normal should be (+1, 0, 0) pointing East
		expect(latest.normal.x).toBeCloseTo(1.0, 2);
		expect(latest.normal.z).toBeCloseTo(0.0, 2);
	});

	it('clears history on teleportation distance jump', () => {
		const history = new WakeHistory(10);
		const config = { ...DefaultWakeConfig, sampleInterval: 0.01, sampleDistance: 0.1 };

		history.addSample(new THREE.Vector3(0, 0, 0), 0, 10.0, 1.0, config);
		history.addSample(new THREE.Vector3(0, 0, 5), 0, 10.0, 1.1, config);
		expect(history.getCount()).toBe(2);

		// Teleport: 500m jump
		history.addSample(new THREE.Vector3(500, 0, 500), 0, 10.0, 1.2, config);
		expect(history.getCount()).toBe(1); // Cleared and added new position as first point
	});

	it('prunes expired samples beyond lifetime', () => {
		const history = new WakeHistory(10);
		const config = { ...DefaultWakeConfig, sampleInterval: 0.01, sampleDistance: 0.1 };

		history.addSample(new THREE.Vector3(0, 0, 0), 0, 10.0, 1.0, config);
		history.addSample(new THREE.Vector3(0, 0, 5), 0, 10.0, 2.0, config);

		history.prune(5.0, 3.5); // 5.0 - 1.0 = 4.0 > 3.5 (first point expired)
		expect(history.getCount()).toBe(1);
	});
});

