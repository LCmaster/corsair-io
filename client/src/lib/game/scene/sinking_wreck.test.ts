import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as THREE from 'three';
import { SinkingWreckManager } from './SinkingWreck';

describe('SinkingWreckManager', () => {
	let scene: THREE.Scene;
	let manager: SinkingWreckManager;

	beforeEach(() => {
		scene = new THREE.Scene();
		manager = new SinkingWreckManager(scene);
	});

	it('spawns a cloned ship wreck and waterline foam plate in scene', () => {
		const sourceGroup = new THREE.Group();
		const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
		sourceGroup.add(cube);

		manager.spawnWreck(sourceGroup, 50, 60, Math.PI / 4, false);
		// Should add wreck group and foam plate
		expect(scene.children.length).toBe(2);
	});

	it('pitches bow-down and descends over 2.0s', () => {
		const sourceGroup = new THREE.Group();
		manager.spawnWreck(sourceGroup, 0, 0, 0, false);

		const wreckGroup = scene.children[0] as THREE.Group;
		expect(wreckGroup.position.y).toBe(0);
		expect(Math.abs(wreckGroup.rotation.x)).toBe(0);

		// Advance 1.0s (mid-dive)
		manager.update(1.0);
		expect(wreckGroup.position.y).toBeLessThan(0);
		expect(wreckGroup.rotation.x).toBeGreaterThan(0);
	});

	it('completes plunge after 2.0s and invokes onSelfDone callback for player ship', () => {
		const sourceGroup = new THREE.Group();
		const onSelfDone = vi.fn();

		manager.spawnWreck(sourceGroup, 0, 0, 0, true);
		expect(scene.children.length).toBe(2);

		// Advance past 2.0s duration
		manager.update(2.1, onSelfDone);
		expect(scene.children.length).toBe(0);
		expect(onSelfDone).toHaveBeenCalledTimes(1);
	});

	it('disposes clean up on dispose call', () => {
		const sourceGroup = new THREE.Group();
		manager.spawnWreck(sourceGroup, 10, 10, 0, false);
		expect(scene.children.length).toBe(2);

		manager.dispose();
		expect(scene.children.length).toBe(0);
	});
});
