import { describe, expect, it } from 'vitest';
import { WakeRibbon } from './WakeRibbon';

describe('Dynamic Ship Wake Ribbon System', () => {
	it('initializes dual wake ribbon meshes with dynamic buffer attributes', () => {
		const wake = new WakeRibbon();
		expect(wake.group).toBeDefined();
		expect(wake.mesh).toBeDefined();
		expect(wake.leftMesh).toBeDefined();
		expect(wake.rightMesh).toBeDefined();

		// Both trail meshes are distinct children of the wake group
		expect(wake.group.children.length).toBe(2);
		expect(wake.leftMesh.geometry).toBeDefined();
		expect(wake.rightMesh.geometry).toBeDefined();
		expect(wake.leftMesh.geometry).not.toBe(wake.rightMesh.geometry);

		// Initially stationary - no points recorded
		wake.update(100, 200, 0, 0, 1.0);
		expect(wake.getPointCount()).toBe(0);

		// Moving forward - records trail points
		wake.update(100, 200, 0, 15.0, 1.0);
		wake.update(100, 220, 0, 15.0, 1.1);
		wake.update(100, 240, 0, 15.0, 1.2);

		expect(wake.getPointCount()).toBeGreaterThanOrEqual(2);

		// Verify dual draw ranges are active
		expect(wake.leftMesh.geometry.drawRange.count).toBeGreaterThan(0);
		expect(wake.rightMesh.geometry.drawRange.count).toBeGreaterThan(0);

		// Verify dynamic shader uniforms
		const mat = wake.material;
		expect(mat.uniforms.uTime.value).toBe(1.2);
		expect(mat.uniforms.uColor).toBeDefined();
		expect(mat.uniforms.uSeafoamColor).toBeDefined();
		expect(mat.uniforms.uDissolvePower).toBeDefined();

		// Clean disposal
		expect(() => wake.dispose()).not.toThrow();
	});

	it('maintains visible lateral separation between left and right foam trails', () => {
		const wake = new WakeRibbon({ sternSeparation: 4.0, maxDivergence: 5.0, minWidth: 1.0 });

		// Move ship straight along +Z
		wake.update(0, 0, 0, 18.0, 1.0);
		wake.update(0, 20, 0, 18.0, 1.1);
		wake.update(0, 40, 0, 18.0, 1.2);

		const leftPos = wake.leftMesh.geometry.attributes.position;
		const rightPos = wake.rightMesh.geometry.attributes.position;

		// At the newest point (index 0, closest to stern):
		// Left inner vertex is at index 1 (X)
		// Right inner vertex is at index 0 (X)
		const leftInnerX = leftPos.getX(1);
		const rightInnerX = rightPos.getX(0);

		// At the newest point (closest to stern), trails originate with initial separation
		const separation = rightInnerX - leftInnerX;
		expect(separation).toBeGreaterThan(1.5); // Clear open sea at stern

		// At the oldest point (index n-1), divergence expands the separation significantly
		const n = wake.getPointCount();
		const oldestIdx = n - 1;
		const oldestLeftInX = leftPos.getX(oldestIdx * 2 + 1);
		const oldestRightInX = rightPos.getX(oldestIdx * 2);
		const oldestSeparation = oldestRightInX - oldestLeftInX;
		expect(oldestSeparation).toBeGreaterThan(separation); // Progressively diverges outward!
		wake.dispose();
	});
});
