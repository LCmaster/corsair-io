import { describe, expect, it } from 'vitest';
import { WakeRibbon } from './WakeRibbon';

describe('Dynamic Ship Wake Ribbon System', () => {
	it('initializes wake ribbon mesh with dynamic buffer attributes', () => {
		const wake = new WakeRibbon();
		expect(wake.mesh).toBeDefined();
		expect(wake.mesh.geometry).toBeDefined();

		// Initially stationary - no points recorded
		wake.update(100, 200, 0, 0, 1.0);
		expect(wake.getPointCount()).toBe(0);

		// Moving forward - records trail points
		wake.update(100, 200, 0, 15.0, 1.0);
		wake.update(100, 220, 0, 15.0, 1.1);
		wake.update(100, 240, 0, 15.0, 1.2);

		expect(wake.getPointCount()).toBeGreaterThanOrEqual(2);

		// Verify dynamic shader uniforms
		const mat = wake.mesh.material as any;
		expect(mat.uniforms.uTime.value).toBe(1.2);
		expect(mat.uniforms.uColor).toBeDefined();
		expect(mat.uniforms.uSeafoamColor).toBeDefined();

		// Clean disposal
		expect(() => wake.dispose()).not.toThrow();
	});
});

