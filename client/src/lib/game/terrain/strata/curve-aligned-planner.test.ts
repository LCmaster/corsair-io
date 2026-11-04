import { describe, it, expect } from 'vitest';
import { planContourSplinePieces } from './curve-aligned-planner';
import type { StrataContour, ContourPoint } from './contours';
import { createCanonicalCoastline } from '../shape/canonical-coastline';
import { validateAndNormalizePolygon } from '../shape/polygon-validation';
import { SignedDistanceField } from '../shape/signed-distance';
import { analyzeShape } from '../shape/shape-analysis';
import { TerrainField } from '../terrain/terrain-field';
import { createDefaultTerrainConfig } from '../terrain/config/archetypes';
import { buildTerraceProfile } from './terrace-profile';
import { TerracedTerrainField } from './terraced-field';
import { extractElevationContours } from './contours';

describe('Curve-Aligned Planner', () => {
	it('simulates Crescent Bay contour planning', () => {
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

		const riser = profile.risers[0];
		const tier = riser.tiers[0];
		const contours = extractElevationContours(grid, tier.rawHigh, profile.minSdfMargin, sdf);
		console.log('Real Crescent Bay Tier 0 contours:', contours.length);
		for (const c of contours) {
			const plan = planContourSplinePieces(c, tier.zBase, tier.zTop, 42);
			const counts: Record<string, number> = {};
			for (const p of plan.pieces) counts[p.assetName] = (counts[p.assetName] || 0) + 1;
			console.log(`Contour (len=${c.totalLength.toFixed(1)}m, closed=${c.isClosed}):`, counts);
			expect(plan.pieces.length).toBeGreaterThan(0);
		}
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

	it('chains pieces with identical seams and stays near the contour', () => {
		const points: ContourPoint[] = [];
		const n = 72;
		const r = 80.0;
		for (let i = 0; i < n; i++) {
			const theta = (i / n) * Math.PI * 2;
			points.push({
				x: Math.cos(theta) * r,
				z: Math.sin(theta) * r,
				nx: Math.cos(theta),
				nz: Math.sin(theta),
				angle: (Math.PI * 2) / n
			});
		}
		const contour: StrataContour = {
			tierIndex: 0,
			rawElevation: 5,
			points,
			totalLength: 2 * Math.PI * r,
			isClosed: true
		};
		const plan = planContourSplinePieces(contour, 0, 10, 7);
		expect(plan.pieces.length).toBeGreaterThan(10);
		for (let i = 0; i + 1 < plan.pieces.length; i++) {
			const a = plan.pieces[i].outSocket;
			const b = plan.pieces[i + 1].inSocket;
			expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6);
		}
		for (const p of plan.pieces) {
			expect(Math.abs(Math.hypot(p.inSocket.x, p.inSocket.z) - r)).toBeLessThan(4);
		}
	});
});
