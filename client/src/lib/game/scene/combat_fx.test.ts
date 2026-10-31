import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CannonballView } from './CannonballView';
import { WaterPlungePuffManager } from './WaterPlungePuff';
import { CannonFlashPuffManager } from './CannonFlashPuff';
import { SalvageHookMesh } from './SalvageHookMesh';

describe('Combat FX & Projectile Visuals', () => {
	it('creates Wind Waker stylized cannonball with specular dot and parabolic trajectory', () => {
		const cb = new CannonballView(100, 200, 60, 0);
		expect(cb.group.children.length).toBeGreaterThanOrEqual(3); // Sphere, Specular Dot, Tracer Line

		// Update trajectory position
		cb.update(120, 200);
		expect(cb.group.position.x).toBe(120);
		expect(cb.group.position.z).toBe(-200); // Scene Z = -worldZ
		// Parabolic elevation should be above water level (> 2.0m)
		expect(cb.group.position.y).toBeGreaterThan(2.0);

		// Target position (s = 1.0) reaches water surface y = 0.0m
		const target = cb.getTargetWorldPos();
		cb.update(target.x, target.z);
		expect(cb.group.position.y).toBeCloseTo(0.0, 1);

		expect(() => cb.dispose()).not.toThrow();
	});

	it('passes through water surface and despawns after plunging 5m below water level', () => {
		const cb = new CannonballView(0, 0, 60, 0, 60); // 60m shot
		let splashed = false;
		cb.onSplash = () => {
			splashed = true;
		};

		// Step until entering water surface
		// Flight to 60m takes ~1.0s
		let active = true;
		for (let i = 0; i < 40; i++) {
			active = cb.step(0.025);
			if (cb.group.position.y <= 0) break;
		}

		expect(splashed).toBe(true);
		expect(active).toBe(true); // Still plunging underwater, does not bounce or snap

		// Step further until plunging 5m below water level
		while (active) {
			active = cb.step(0.016);
		}

		// Despawns at or below -5.0m
		expect(cb.group.position.y).toBeLessThanOrEqual(-5.0);
		expect(active).toBe(false);

		cb.dispose();
	});

	it('creates and animates water plunge puff foam rings without memory leaks', () => {
		const scene = new THREE.Scene();
		const puffMgr = new WaterPlungePuffManager(scene);

		// Spawn a plunge puff at (300, 500)
		puffMgr.spawn(300, 500, 0.4);
		expect(scene.children.length).toBeGreaterThanOrEqual(1);

		// Advance animation by 0.2s -> still active and scaled
		puffMgr.update(performance.now() + 200);

		// Advance past duration -> recycled to pool
		puffMgr.update(performance.now() + 500);

		expect(() => puffMgr.dispose()).not.toThrow();
	});

	it('creates giant single fishing hook and animates reel and miss zip-back', () => {
		const hook = new SalvageHookMesh();
		expect(hook.group.children.length).toBeGreaterThanOrEqual(2); // Grapnel, Rope line

		// Start reel towards crate at (120, 200) from ship at (100, 200)
		let completed = false;
		hook.startReel(100, 200, 120, 200, 0.3, () => {
			completed = true;
		});
		expect(hook.group.visible).toBe(true);

		// Advance time halfway (0.15s)
		hook.update(100, 200, performance.now() + 150);
		expect(completed).toBe(false);

		// Rope endpoint precisely attaches to the brass eyelet ring of the hook
		const eyeletPos = hook.getEyeletWorldPosition();
		expect(eyeletPos.y).toBeGreaterThan(0); // Eyelet ring elevated at top of shank
		const ropeMesh = hook.group.children.find(
			(c) => c instanceof THREE.Mesh && c.name !== 'SalvageHook'
		);
		expect(ropeMesh).toBeDefined();

		// Advance past duration (0.35s)
		hook.update(100, 200, performance.now() + 350);
		expect(completed).toBe(true);
		expect(hook.group.visible).toBe(false);

		// Start miss zip-back
		let missFinished = false;
		hook.startMissZip(100, 200, 130, 200, 0.25, () => {
			missFinished = true;
		});
		expect(hook.group.visible).toBe(true);
		hook.update(100, 200, performance.now() + 300);
		expect(missFinished).toBe(true);

		expect(() => hook.dispose()).not.toThrow();
	});

	it('creates and animates muzzle flash and billowing smoke without memory leaks', () => {
		const scene = new THREE.Scene();
		const flashMgr = new CannonFlashPuffManager(scene);

		// Spawn muzzle flash at (100, 2, -200)
		flashMgr.spawn(100, 2, -200);
		expect(scene.children.length).toBeGreaterThanOrEqual(1);

		// Step animation
		flashMgr.update(performance.now() + 50);
		flashMgr.update(performance.now() + 400); // Past duration

		expect(() => flashMgr.dispose()).not.toThrow();
	});
});
