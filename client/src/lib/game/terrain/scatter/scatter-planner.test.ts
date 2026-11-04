import { describe, it, expect } from 'vitest';
import { planIslandScatter, isPointInPolygon } from './scatter-planner';
import { createCanonicalCoastline } from '../shape/canonical-coastline';
import { validateAndNormalizePolygon } from '../shape/polygon-validation';
import { SignedDistanceField } from '../shape/signed-distance';
import { analyzeShape } from '../shape/shape-analysis';
import { TerrainField } from '../terrain/terrain-field';
import { createDefaultTerrainConfig } from '../terrain/config/archetypes';
import { buildTerraceProfile } from '../strata/terrace-profile';
import { TerracedTerrainField } from '../strata/terraced-field';
import { extractElevationContours } from '../strata/contours';
import { planContourSplinePieces } from '../strata/curve-aligned-planner';

describe('Scatter Planner', () => {
	function setupCrescentBay() {
		const pts: [number, number][] = [];
		const n = 36;
		for (let i = 0; i < n; i++) {
			const theta = (i / n) * Math.PI * 2;
			const r = 200 * (0.8 + 0.3 * Math.cos(theta) - 0.3 * Math.max(0, Math.sin(theta)));
			pts.push([Math.cos(theta) * r, Math.sin(theta) * r]);
		}
		const norm = validateAndNormalizePolygon(pts);
		const canonical = createCanonicalCoastline(norm.cleanPolygon, 12);
		const sdf = new SignedDistanceField(canonical.originalPolygon);
		const descriptors = analyzeShape(canonical.originalPolygon);
		const config = createDefaultTerrainConfig(42, 'TROPICAL_HIGHLANDS', {
			elevationRange: [1.0, 32],
			featureDensity: 1.0,
			lowFrequencyVariationStrength: 0.12
		});
		const terrainField = new TerrainField(canonical, descriptors, sdf, config);
		const profile = buildTerraceProfile(config, terrainField, 42);
		const terracedField = new TerracedTerrainField(terrainField, profile);
		const grid = terracedField.evaluateGrid(128);

		const plans = [];
		let cIdx = 0;
		for (const riser of profile.risers) {
			for (const tier of riser.tiers) {
				const tierContours = extractElevationContours(
					grid,
					tier.rawHigh,
					profile.minSdfMargin,
					sdf
				);
				for (const c of tierContours) {
					c.tierIndex = cIdx;
					const zBase = cIdx * 10.0;
					const zTop = zBase + 10.05;
					plans.push(planContourSplinePieces(c, zBase, zTop, 42));
				}
				cIdx++;
			}
		}

		return { canonical, sdf, plans };
	}

	it('produces deterministic output for the same seed', () => {
		const { canonical, sdf, plans } = setupCrescentBay();
		const res1 = planIslandScatter(plans, canonical, sdf, { seed: 1234 });
		const res2 = planIslandScatter(plans, canonical, sdf, { seed: 1234 });

		expect(res1.instances.length).toBeGreaterThan(0);
		expect(res1.instances.length).toBe(res2.instances.length);
		for (let i = 0; i < res1.instances.length; i++) {
			expect(res1.instances[i].id).toBe(res2.instances[i].id);
			expect(res1.instances[i].assetName).toBe(res2.instances[i].assetName);
			expect(res1.instances[i].x).toBeCloseTo(res2.instances[i].x);
			expect(res1.instances[i].z).toBeCloseTo(res2.instances[i].z);
		}
	});

	it('ensures all waterline threat rocks stay strictly inside collision polygon with safety margin', () => {
		const { canonical, sdf, plans } = setupCrescentBay();
		const result = planIslandScatter(plans, canonical, sdf, { seed: 42 });

		const waterlineRocks = result.instances.filter((i) => i.surface === 'waterline');
		expect(waterlineRocks.length).toBeGreaterThan(0);

		for (const rock of waterlineRocks) {
			const query = sdf.query(rock.x, rock.z);
			expect(query.isInside).toBe(true);
			// Margin test: must never poke outside the collision border
			expect(query.distance).toBeGreaterThanOrEqual(rock.footprintRadius * 0.9);
		}
	});

	it('scales palms to ~1.6x base scale as requested', () => {
		const { canonical, sdf, plans } = setupCrescentBay();
		const result = planIslandScatter(plans, canonical, sdf, { seed: 42, palmScale: 1.6 });

		const palms = result.instances.filter((i) => i.category === 'palm');
		expect(palms.length).toBeGreaterThan(0);

		for (const palm of palms) {
			expect(palm.scale).toBeGreaterThanOrEqual(1.1);
			expect(palm.scale).toBeLessThanOrEqual(2.2);
		}
	});

	it('places cliff-foot seam-breaker rocks along the base of strata walls', () => {
		const { canonical, sdf, plans } = setupCrescentBay();
		const result = planIslandScatter(plans, canonical, sdf, { seed: 42 });

		const footRocks = result.instances.filter((i) => i.surface === 'cliffFoot');
		expect(footRocks.length).toBeGreaterThan(0);

		// They should be medium or large rocks
		for (const r of footRocks) {
			expect(r.category === 'rockMed' || r.category === 'rockLarge').toBe(true);
		}
	});

	it('scatters stylized grass on the base of the island and the first tier plateau only', () => {
		const { canonical, sdf, plans } = setupCrescentBay();
		const result = planIslandScatter(plans, canonical, sdf, { seed: 42, enableGrass: true });

		const grass = result.instances.filter((i) => i.category === 'grass');
		expect(grass.length).toBeGreaterThan(0);
		expect(result.stats.grassCount).toBe(grass.length);

		const baseGrass = grass.filter((g) => g.surface === 'base');
		const capGrass = grass.filter((g) => g.surface === 'cap');

		// Both island base and first tier plateau have grass
		expect(baseGrass.length).toBeGreaterThan(0);
		expect(capGrass.length).toBeGreaterThan(0);
		expect(result.stats.bySurface.base).toBe(baseGrass.length);
		expect(result.stats.bySurface.cap).toBe(result.instances.filter((i) => i.surface === 'cap').length);

		// Every grass instance must strictly be on the base (tierIndex 0) or the first tier plateau (tierIndex 0)
		for (const g of grass) {
			expect(g.surface === 'base' || g.surface === 'cap').toBe(true);
			expect(g.tierIndex).toBe(0);
			expect(g.assetName).toMatch(/^Scatter_Grass_/);
		}

		// Higher tier plateaus (tierIndex > 0) must NOT have grass
		const higherTierGrass = grass.filter((g) => g.tierIndex > 0);
		expect(higherTierGrass.length).toBe(0);
	});
});
