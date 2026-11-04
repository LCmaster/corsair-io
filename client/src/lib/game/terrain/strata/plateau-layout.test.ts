import { describe, it, expect } from 'vitest';
import { planPlateauLayout } from './plateau-layout';
import type { PlateauFootprint } from './plateau-grid';
import { toCellKey } from './plateau-grid';

describe('PlateauLayout Planner', () => {
	it('plans pieces correctly for a 2x2 square single-tier plateau', () => {
		// 2x2 cells at (0,0), (1,0), (0,1), (1,1)
		const cells = new Set<string>([
			toCellKey(0, 0),
			toCellKey(1, 0),
			toCellKey(0, 1),
			toCellKey(1, 1)
		]);

		const footprint: PlateauFootprint = {
			tiers: [
				{
					tierIndex: 0,
					zBase: 1.5,
					zTop: 4.0,
					cells
				}
			],
			totalCells: 4,
			bounds: { minGx: 0, maxGx: 1, minGz: 0, maxGz: 1 }
		};

		const layout = planPlateauLayout(footprint, 42);

		// Expect 4 tops (one per cell)
		expect(layout.stats.tops).toBe(4);

		// For a 2x2 square:
		// Perimeter is 2x4 = 8 edges
		// 1 ramp + 7 sides = 8 total side pieces
		expect(layout.stats.ramps).toBe(1);
		expect(layout.stats.sides).toBe(7);

		// 4 convex outer corners, 0 inner corners
		expect(layout.stats.cornersOuter).toBe(4);
		expect(layout.stats.cornersInner).toBe(0);

		// All top pieces should be at zTop = 4.0
		const tops = layout.pieces.filter((p) => p.kind === 'top');
		expect(tops.length).toBe(4);
		for (const t of tops) {
			expect(t.y).toBe(4.0);
		}

		// All cliff pieces should be at zBase = 1.5
		const cliffs = layout.pieces.filter((p) => p.kind !== 'top');
		for (const c of cliffs) {
			expect(c.y).toBe(1.5);
		}
	});

	it('detects concave inner corners on an L-shaped cluster', () => {
		// 3 cells forming an L: (0,0), (1,0), (0,1)
		// Missing cell is (1,1)
		const cells = new Set<string>([toCellKey(0, 0), toCellKey(1, 0), toCellKey(0, 1)]);

		const footprint: PlateauFootprint = {
			tiers: [
				{
					tierIndex: 0,
					zBase: 1.5,
					zTop: 4.0,
					cells
				}
			],
			totalCells: 3,
			bounds: { minGx: 0, maxGx: 1, minGz: 0, maxGz: 1 }
		};

		const layout = planPlateauLayout(footprint, 123);

		expect(layout.stats.tops).toBe(3);
		// Convex outer corners for an L: 5 outer corners
		expect(layout.stats.cornersOuter).toBe(5);
		// Concave inner corner at vertex (1,1) where only (1,1) is empty and (0,0),(1,0),(0,1) are solid
		expect(layout.stats.cornersInner).toBe(1);
	});

	it('is deterministic for the same seed', () => {
		const cells = new Set<string>([toCellKey(0, 0), toCellKey(1, 0)]);

		const footprint: PlateauFootprint = {
			tiers: [
				{
					tierIndex: 0,
					zBase: 1.5,
					zTop: 4.0,
					cells
				}
			],
			totalCells: 2,
			bounds: { minGx: 0, maxGx: 1, minGz: 0, maxGz: 0 }
		};

		const layout1 = planPlateauLayout(footprint, 999);
		const layout2 = planPlateauLayout(footprint, 999);

		expect(layout1.pieces.length).toBe(layout2.pieces.length);
		for (let i = 0; i < layout1.pieces.length; i++) {
			expect(layout1.pieces[i].assetName).toBe(layout2.pieces[i].assetName);
			expect(layout1.pieces[i].x).toBe(layout2.pieces[i].x);
			expect(layout1.pieces[i].z).toBe(layout2.pieces[i].z);
			expect(layout1.pieces[i].yawDeg).toBe(layout2.pieces[i].yawDeg);
		}
	});
});
