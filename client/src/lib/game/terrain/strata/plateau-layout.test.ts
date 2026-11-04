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

	it('ensures all tiers are grassy for an island with 2 tiers or fewer', () => {
		const tier0Cells = new Set<string>([
			toCellKey(0, 0),
			toCellKey(1, 0),
			toCellKey(0, 1),
			toCellKey(1, 1)
		]);
		const tier1Cells = new Set<string>([toCellKey(0, 0)]);

		const footprint: PlateauFootprint = {
			tiers: [
				{ tierIndex: 0, zBase: 2.5, zTop: 12.5, cells: tier0Cells },
				{ tierIndex: 1, zBase: 12.5, zTop: 22.5, cells: tier1Cells }
			],
			totalCells: 5,
			bounds: { minGx: 0, maxGx: 1, minGz: 0, maxGz: 1 }
		};

		const layout = planPlateauLayout(footprint, 42);

		// Every piece in a 2-tier island MUST be grassy (no Rocky tops, sides, or corners)
		for (const piece of layout.pieces) {
			expect(piece.assetName).not.toContain('Rocky');
			expect(piece.assetName).not.toContain('Transition');
		}

		// Tier 0 covered cell (0,0) should NOT have a top piece because Tier 1 covers it
		const t0Tops = layout.pieces.filter((p) => p.kind === 'top' && p.tierIndex === 0);
		// 4 cells minus 1 covered cell = 3 tops
		expect(t0Tops.length).toBe(3);
		expect(t0Tops.some((p) => p.gx === 0 && p.gz === 0)).toBe(false);

		// Tier 1 has 1 top piece (which must be grassy)
		const t1Tops = layout.pieces.filter((p) => p.kind === 'top' && p.tierIndex === 1);
		expect(t1Tops.length).toBe(1);
		expect(t1Tops[0].assetName).toBe('Strata_Top_Grassy_01');
	});

	it('ensures tiers before the last one are grassy for islands with >2 tiers, and only the summit can be rocky', () => {
		const tier0Cells = new Set<string>([
			toCellKey(0, 0),
			toCellKey(1, 0),
			toCellKey(0, 1),
			toCellKey(1, 1),
			toCellKey(2, 0),
			toCellKey(2, 1)
		]);
		const tier1Cells = new Set<string>([
			toCellKey(0, 0),
			toCellKey(1, 0),
			toCellKey(0, 1),
			toCellKey(1, 1)
		]);
		const tier2Cells = new Set<string>([toCellKey(0, 0)]);

		const footprint: PlateauFootprint = {
			tiers: [
				{ tierIndex: 0, zBase: 2.5, zTop: 12.5, cells: tier0Cells },
				{ tierIndex: 1, zBase: 12.5, zTop: 22.5, cells: tier1Cells },
				{ tierIndex: 2, zBase: 22.5, zTop: 32.5, cells: tier2Cells }
			],
			totalCells: 11,
			bounds: { minGx: 0, maxGx: 2, minGz: 0, maxGz: 1 }
		};

		// Test multiple seeds to verify summit allows rocky and lower tiers are always grassy
		for (const seed of [1, 42, 112, 999]) {
			const layout = planPlateauLayout(footprint, seed);

			// Tiers 0 and 1 must be strictly grassy
			const lowerTierPieces = layout.pieces.filter((p) => p.tierIndex < 2);
			for (const p of lowerTierPieces) {
				expect(p.assetName).not.toContain('Rocky');
				expect(p.assetName).not.toContain('Transition');
			}

			// Tier 2 (the summit) is allowed to be rocky
			const summitPieces = layout.pieces.filter((p) => p.tierIndex === 2);
			expect(summitPieces.length).toBeGreaterThan(0);
		}
	});
});

