import { describe, it, expect } from 'vitest';
import { buildTerraceProfile, TIER_HEIGHT } from './terrace-profile';
import { TerracedTerrainField } from './terraced-field';
import { TerrainField } from '../terrain/terrain-field';
import { validateAndNormalizePolygon } from '../shape/polygon-validation';
import { createCanonicalCoastline } from '../shape/canonical-coastline';
import { analyzeShape } from '../shape/shape-analysis';
import { SignedDistanceField } from '../shape/signed-distance';
import type { TerrainConfig } from '../terrain/config/terrain-config';
import { createDefaultTerrainConfig } from '../terrain/config/archetypes';
import type { Point2D } from '../core/types';

describe('TerraceProfile & TerracedTerrainField', () => {
	// Simple square island polygon: 100m x 100m centered at origin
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

	const config = createDefaultTerrainConfig(12345, 'TROPICAL_HIGHLANDS', {
		elevationRange: [1.0, 28.0],
		lowFrequencyVariationStrength: 0.12
	});

	const baseField = new TerrainField(canonical, descriptors, sdf, config);

	it('creates deterministic terrace profiles with exact 2.5m tier heights', () => {
		const profile1 = buildTerraceProfile(config, baseField, 12345);
		const profile2 = buildTerraceProfile(config, baseField, 12345);

		expect(profile1.affinity).toBe(profile2.affinity);
		expect(profile1.risers.length).toBe(profile2.risers.length);
		expect(profile1.totalTiers).toBe(profile2.totalTiers);

		for (const riser of profile1.risers) {
			expect(riser.totalHeight).toBeCloseTo(riser.n * TIER_HEIGHT);
			expect(riser.ledgeWidth).toBeGreaterThanOrEqual(0.6);
			expect(riser.ledgeWidth).toBeLessThanOrEqual(2.5);

			for (const tier of riser.tiers) {
				expect(tier.zTop - tier.zBase).toBeCloseTo(TIER_HEIGHT);
			}
		}
	});

	it('preserves ocean boundaries (returns 0 outside polygon)', () => {
		const profile = buildTerraceProfile(config, baseField, 12345);
		const terracedField = new TerracedTerrainField(baseField, profile);

		// Deep ocean point outside island
		expect(terracedField.sampleTerrainHeight(0, 150)).toBe(0.0);
		expect(terracedField.sampleTerrainHeight(500, 500)).toBe(0.0);

		// Inside island centroid
		const [cx, cz] = descriptors.centroid;
		expect(terracedField.sampleTerrainHeight(cx, cz)).toBeGreaterThan(0.0);
	});

	it('remaps elevations monotonically without inversion', () => {
		const profile = buildTerraceProfile(config, baseField, 12345);
		const terracedField = new TerracedTerrainField(baseField, profile);

		let prevTerraced = 0.0;
		for (let raw = 0.1; raw <= 28.0; raw += 0.5) {
			const terraced = terracedField.remapElevation(raw);
			expect(terraced).toBeGreaterThanOrEqual(prevTerraced);
			prevTerraced = terraced;
		}
	});
});
