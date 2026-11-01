import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { DamageBillboardManager } from './DamageBillboard';

describe('DamageBillboardManager', () => {
	let scene: THREE.Scene;
	let manager: DamageBillboardManager;

	beforeEach(() => {
		scene = new THREE.Scene();
		manager = new DamageBillboardManager(scene);
	});

	it('spawns a floating damage number sprite in scene', () => {
		manager.spawn(100, 0, 200, 25);
		expect(scene.children.length).toBe(1);
		const sprite = scene.children[0] as THREE.Sprite;
		expect(sprite).toBeInstanceOf(THREE.Sprite);
		expect(sprite.position.x).toBe(100);
		expect(sprite.position.y).toBe(4.0); // 4m above deck
		expect(sprite.position.z).toBe(200);
	});

	it('updates billboard position upward and decays over duration', () => {
		manager.spawn(0, 0, 0, 50);
		const sprite = scene.children[0] as THREE.Sprite;
		const initialY = sprite.position.y;

		// Advance 0.5s
		manager.update(0.5);
		expect(sprite.position.y).toBeGreaterThan(initialY);

		// Advance past 1.2s total duration -> should be removed
		manager.update(0.8);
		expect(scene.children.length).toBe(0);
	});

	it('spawns a floating healing repair sprite in scene', () => {
		manager.spawnRepair(150, 0, 250, 10);
		expect(scene.children.length).toBe(1);
		const sprite = scene.children[0] as THREE.Sprite;
		expect(sprite).toBeInstanceOf(THREE.Sprite);
		expect(sprite.position.x).toBe(150);
		expect(sprite.position.y).toBe(4.0);
		expect(sprite.position.z).toBe(250);
	});

	it('disposes all active billboards properly', () => {
		manager.spawn(10, 0, 10, 25);
		manager.spawn(20, 0, 20, 50);
		expect(scene.children.length).toBe(2);

		manager.dispose();
		expect(scene.children.length).toBe(0);
	});
});
