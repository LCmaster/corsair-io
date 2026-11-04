import { describe, it, expect } from 'vitest';
import { planContourSplinePieces } from './curve-aligned-planner';
import type { StrataContour, ContourPoint } from './contours';

describe('Curve-Aligned Planner', () => {
	it('plans straight pieces along a straight contour line', () => {
		const points: ContourPoint[] = [];
		for (let i = 0; i <= 64; i += 8) {
			points.push({ x: i, z: 0, nx: 0, nz: -1, angle: 0 });
		}
		const contour: StrataContour = {
			tierIndex: 0,
			rawElevation: 10,
			points,
			totalLength: 64,
			isClosed: false
		};

		const plan = planContourSplinePieces(contour, 2.5, 12.5, 42);
		expect(plan.pieces.length).toBeGreaterThan(0);
		// With 64m length, should fit straight pieces (16m each)
		expect(plan.pieces.some((p) => p.kind === 'side')).toBe(true);
	});

	it('selects curvature pieces along a circular contour arc', () => {
		const points: ContourPoint[] = [];
		const n = 36;
		const r = 50.0;
		for (let i = 0; i < n; i++) {
			const theta = (i / n) * Math.PI * 2;
			const x = Math.cos(theta) * r;
			const z = Math.sin(theta) * r;
			points.push({
				x,
				z,
				nx: Math.cos(theta),
				nz: Math.sin(theta),
				angle: (Math.PI * 2) / n
			});
		}
		const contour: StrataContour = {
			tierIndex: 1,
			rawElevation: 15,
			points,
			totalLength: 2 * Math.PI * r,
			isClosed: true
		};

		const plan = planContourSplinePieces(contour, 12.5, 22.5, 99);
		expect(plan.pieces.length).toBeGreaterThan(5);
		// Should select outer curve pieces
		const hasCurve = plan.pieces.some(
			(p) => p.kind === 'cornerOuter' || p.assetName.includes('Curve_Outer')
		);
		expect(hasCurve).toBe(true);
	});
});
