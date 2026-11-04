import { describe, it, expect } from 'vitest';
import { generatePlateauFootprint, CELL_SIZE, TIER_HEIGHT, fromCellKey } from './plateau-grid';
import { validateAndNormalizePolygon } from '../shape/polygon-validation';
import { createCanonicalCoastline } from '../shape/canonical-coastline';
import { SignedDistanceField } from '../shape/signed-distance';
import { analyzeShape } from '../shape/shape-analysis';
import type { Point2D } from '../core/types';

describe('PlateauGrid Footprint Generator', () => {
	// Crescent bay polygon: ~200m radius
	const crescentBay: Point2D[] = [];
	const sectors = 36;
	for (let i = 0; i < sectors; i++) {
		const theta = (i / sectors) * Math.PI * 2;
		const r = 200 * (0.8 + 0.3 * Math.cos(theta) - 0.3 * Math.max(0, Math.sin(theta)));
		crescentBay.push([Math.cos(theta) * r, Math.sin(theta) * r]);
	}
	const norm = validateAndNormalizePolygon(crescentBay);
	const canonical = createCanonicalCoastline(norm.cleanPolygon, 14.0);
	const sdf = new SignedDistanceField(canonical.originalPolygon);
	const descriptors = analyzeShape(canonical.originalPolygon);

	it('generates a valid multi-tier 4.0m grid plateau footprint inside island bounds', () => {
		const footprint = generatePlateauFootprint(sdf, descriptors, 42, {
			coastalMargin: 20.0,
			targetTiers: 3,
			densityMultiplier: 1.0
		});

		expect(footprint.tiers.length).toBeGreaterThanOrEqual(2);
		expect(footprint.totalCells).toBeGreaterThanOrEqual(16);

		// Verify tier nesting and elevation stacking
		let prevCellCount = Infinity;
		let prevZTop = 0;

		for (const tier of footprint.tiers) {
			expect(tier.cells.size).toBeLessThan(prevCellCount);
			expect(tier.zTop - tier.zBase).toBeCloseTo(TIER_HEIGHT);
			if (prevZTop > 0) {
				expect(tier.zBase).toBeCloseTo(prevZTop);
			}

			// Verify every cell is safely inside the island SDF
			for (const key of tier.cells) {
				const [gx, gz] = fromCellKey(key);
				const wx = gx * CELL_SIZE;
				const wz = gz * CELL_SIZE;
				const d = sdf.getSignedDistance(wx, wz);
				expect(d).toBeGreaterThan(10.0); // Inside coastline
			}

			prevCellCount = tier.cells.size;
			prevZTop = tier.zTop;
		}
	});

	it('produces deterministic output for identical seed and inputs', () => {
		const f1 = generatePlateauFootprint(sdf, descriptors, 12345);
		const f2 = generatePlateauFootprint(sdf, descriptors, 12345);

		expect(f1.tiers.length).toBe(f2.tiers.length);
		expect(f1.totalCells).toBe(f2.totalCells);

		for (let i = 0; i < f1.tiers.length; i++) {
			expect(Array.from(f1.tiers[i].cells).sort()).toEqual(Array.from(f2.tiers[i].cells).sort());
		}
	});
});
