import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PeakPrimitive } from './primitives/peak';
import { RidgePrimitive } from './primitives/ridge';
import { PlateauPrimitive } from './primitives/plateau';
import { ValleyPrimitive } from './primitives/valley';
import { TerrainField } from './terrain-field';
import { createDefaultTerrainConfig } from './config/archetypes';
import { buildElevatedTerrainMesh } from './elevated-mesh-builder';
import { validateAndNormalizePolygon } from '../shape/polygon-validation';
import { createCanonicalCoastline } from '../shape/canonical-coastline';
import { SignedDistanceField } from '../shape/signed-distance';
import { analyzeShape } from '../shape/shape-analysis';
import { buildBaseTriangulatedMesh } from '../topology/base-mesh-builder';
import { PRNG } from '../core/random';
import type { Point2D } from '../core/types';

describe('Milestone 2 — Procedural Macro Terrain & Island Archetypes', () => {
	// Concave Crescent Bay Island
	const crescentBay: Point2D[] = [];
	const sectors = 36;
	for (let i = 0; i < sectors; i++) {
		const theta = (i / sectors) * Math.PI * 2;
		const r = 200 * (0.8 + 0.3 * Math.cos(theta) - 0.3 * Math.max(0, Math.sin(theta)));
		crescentBay.push([Math.cos(theta) * r, Math.sin(theta) * r]);
	}

	describe('Mathematical Terrain Primitives', () => {
		it('evaluates PeakPrimitive summit, radial falloff, and boundary limits', () => {
			const peak = new PeakPrimitive({
				cx: 50,
				cz: 50,
				height: 25.0,
				radiusX: 40.0,
				radiusZ: 40.0,
				falloff: 'smooth'
			});

			// Peak summit
			expect(peak.evaluate(50, 50)).toBeCloseTo(25.0, 1);

			// Radial midpoint should be partially fallen off
			const midY = peak.evaluate(70, 50); // 20m from center (u = 0.5)
			expect(midY).toBeGreaterThan(5.0);
			expect(midY).toBeLessThan(25.0);

			// Exactly on boundary and outside footprint
			expect(peak.evaluate(90, 50)).toBe(0.0); // u = 1.0
			expect(peak.evaluate(150, 50)).toBe(0.0); // u > 1.0
		});

		it('evaluates RidgePrimitive along elongated spine with endpoint tapering', () => {
			const ridge = new RidgePrimitive({
				start: [0, 0],
				end: [100, 0],
				height: 20.0,
				width: 30.0,
				falloff: 'smooth'
			});

			// Midpoint of spine (50, 0)
			const midY = ridge.evaluate(50, 0);
			expect(midY).toBeCloseTo(20.0, 1);

			// Perpendicular falloff (50, 10) is within width 30 (half-width 15)
			const sideY = ridge.evaluate(50, 10);
			expect(sideY).toBeGreaterThan(0.0);
			expect(sideY).toBeLessThan(midY);

			// Outside width (50, 25)
			expect(ridge.evaluate(50, 25)).toBe(0.0);

			// Endpoints taper smoothly toward zero
			expect(ridge.evaluate(5, 0)).toBeLessThan(midY * 0.4);
		});

		it('evaluates PlateauPrimitive flat tableland and edge transition', () => {
			const plateau = new PlateauPrimitive({
				cx: 0,
				cz: 0,
				height: 18.0,
				radiusX: 50.0,
				flatnessRatio: 0.6 // inner 30m is flat
			});

			// Inside flat tableland (r <= 30m)
			expect(plateau.evaluate(0, 0)).toBe(18.0);
			expect(plateau.evaluate(15, 0)).toBe(18.0);
			expect(plateau.evaluate(28, 0)).toBe(18.0);

			// Transition slope (30m < r < 50m)
			const slopeY = plateau.evaluate(40, 0);
			expect(slopeY).toBeGreaterThan(0.0);
			expect(slopeY).toBeLessThan(18.0);

			// Outside footprint
			expect(plateau.evaluate(55, 0)).toBe(0.0);
		});

		it('evaluates ValleyPrimitive depression depth', () => {
			const valley = new ValleyPrimitive({
				cx: 0,
				cz: 0,
				depth: 12.0,
				radiusX: 30.0
			});

			expect(valley.evaluate(0, 0)).toBe(12.0);
			expect(valley.evaluate(40, 0)).toBe(0.0);
		});
	});

	describe('Continuous TerrainField & Composition', () => {
		const norm = validateAndNormalizePolygon(crescentBay);
		const canonical = createCanonicalCoastline(norm.cleanPolygon, 14.0);
		const sdf = new SignedDistanceField(canonical.originalPolygon);
		const descriptors = analyzeShape(canonical.originalPolygon);

		it('enforces boundary constraint: outside domain returns 0.0 elevation', () => {
			const config = createDefaultTerrainConfig(1001, 'TROPICAL_HIGHLANDS');
			const field = new TerrainField(canonical, descriptors, sdf, config);

			// Outside point in the open ocean bay
			const outH1 = field.sampleTerrainHeight(0, 150);
			expect(outH1).toBe(0.0);

			// Far exterior point
			const outH2 = field.sampleTerrainHeight(500, 500);
			expect(outH2).toBe(0.0);

			// Deep inland point must have positive elevation
			const [cx, cz] = descriptors.centroid;
			const inH = field.sampleTerrainHeight(cx, cz);
			expect(inH).toBeGreaterThan(5.0);
		});

		it('produces bit-exact determinism for identical seed and archetype', () => {
			const configA = createDefaultTerrainConfig(777, 'VOLCANIC');
			const fieldA = new TerrainField(canonical, descriptors, sdf, configA);

			const configB = createDefaultTerrainConfig(777, 'VOLCANIC');
			const fieldB = new TerrainField(canonical, descriptors, sdf, configB);

			const testPoints: Point2D[] = [
				[0, 0],
				[50, -50],
				[-60, 40],
				[20, 80],
				[-40, -80]
			];

			for (const [x, z] of testPoints) {
				const hA = fieldA.sampleTerrainHeight(x, z);
				const hB = fieldB.sampleTerrainHeight(x, z);
				expect(hA).toBe(hB);
			}
		});

		it('generates distinct elevation compositions across all four archetypes', () => {
			const archetypes = ['TROPICAL_HIGHLANDS', 'VOLCANIC', 'LOWLAND', 'RUGGED'] as const;
			const maxHeights: Record<string, number> = {};
			const meanHeights: Record<string, number> = {};

			const testGrid: Point2D[] = [];
			for (let x = -100; x <= 100; x += 25) {
				for (let z = -100; z <= 100; z += 25) {
					testGrid.push([x, z]);
				}
			}

			for (const arch of archetypes) {
				const cfg = createDefaultTerrainConfig(12345, arch);
				const field = new TerrainField(canonical, descriptors, sdf, cfg);

				let maxH = 0;
				let sumH = 0;
				let count = 0;

				for (const [x, z] of testGrid) {
					const h = field.sampleTerrainHeight(x, z);
					if (h > maxH) maxH = h;
					if (h > 0) {
						sumH += h;
						count++;
					}
				}

				maxHeights[arch] = maxH;
				meanHeights[arch] = count > 0 ? sumH / count : 0;
			}

			// Volcanic must be significantly taller than Lowland
			expect(maxHeights['VOLCANIC']).toBeGreaterThan(maxHeights['LOWLAND'] * 2.5);

			// Lowland peak elevation must stay within gentle bounds (< 15m)
			expect(maxHeights['LOWLAND']).toBeLessThan(15.0);

			// Tropical Highlands has high mean plateau coverage
			expect(meanHeights['TROPICAL_HIGHLANDS']).toBeGreaterThan(meanHeights['LOWLAND']);
		});

		it('rasterizes elevation grid with correct bounds and resolution', () => {
			const config = createDefaultTerrainConfig(42, 'TROPICAL_HIGHLANDS');
			const field = new TerrainField(canonical, descriptors, sdf, config);

			const gridRes = 32;
			const grid = field.evaluateGrid(gridRes);

			expect(grid.resolution).toBe(32);
			expect(grid.elevations.length).toBe(32 * 32);
			expect(grid.cellSize).toBeGreaterThan(0);
		});
	});

	describe('3D Elevated Mesh Integration', () => {
		const norm = validateAndNormalizePolygon(crescentBay);
		const canonical = createCanonicalCoastline(norm.cleanPolygon, 14.0);
		const sdf = new SignedDistanceField(canonical.originalPolygon);
		const descriptors = analyzeShape(canonical.originalPolygon);
		const prng = new PRNG(42);

		const mesh2D = buildBaseTriangulatedMesh(canonical, norm.bounds, sdf, prng, {
			minSpacing: 16.0,
			coastMargin: 8.0
		});

		it('builds a continuous 3D elevated Three.js mesh with upward normals', () => {
			const config = createDefaultTerrainConfig(999, 'TROPICAL_HIGHLANDS');
			const field = new TerrainField(canonical, descriptors, sdf, config);

			const mesh3D = buildElevatedTerrainMesh(mesh2D, field, {
				colorMode: 'stylized',
				flatShading: true
			});

			const posAttr = mesh3D.geometry.attributes.position;
			const normalAttr = mesh3D.geometry.attributes.normal;
			const colorAttr = mesh3D.geometry.attributes.color;

			expect(posAttr.count).toBe(mesh2D.triangleCount * 3);
			expect(normalAttr.count).toBe(posAttr.count);
			expect(colorAttr.count).toBe(posAttr.count);

			// Shoreline vertices (outer boundary) should be near sea level, summits should be elevated
			let maxElevation = 0;
			let upwardNormalCount = 0;

			for (let i = 0; i < posAttr.count; i++) {
				const y = posAttr.getY(i);
				if (y > maxElevation) maxElevation = y;

				const ny = normalAttr.getY(i);
				if (ny > 0) upwardNormalCount++;
			}

			expect(maxElevation).toBeGreaterThan(15.0);
			// At least 95% of normals point upward for rolling terrain
			expect(upwardNormalCount / posAttr.count).toBeGreaterThan(0.95);

			// Clean disposal
			mesh3D.geometry.dispose();
			(mesh3D.material as THREE.Material).dispose();
		});

		it('measures M2 performance across small, medium, and large island scales', () => {
			const scales = [
				{ name: 'Small Atoll (r=80m)', scale: 0.4 },
				{ name: 'Medium Haven (r=200m)', scale: 1.0 },
				{ name: 'Large Stronghold (r=350m)', scale: 1.75 }
			];

			for (const s of scales) {
				const poly: Point2D[] = crescentBay.map(([x, z]) => [x * s.scale, z * s.scale]);
				const tNorm0 = performance.now();
				const n = validateAndNormalizePolygon(poly);
				const c = createCanonicalCoastline(n.cleanPolygon, 14.0);
				const sField = new SignedDistanceField(c.originalPolygon);
				const d = analyzeShape(c.originalPolygon);

				// M1 base mesh
				const m2d = buildBaseTriangulatedMesh(c, n.bounds, sField, new PRNG(42), {
					minSpacing: 16.0,
					coastMargin: 8.0
				});

				// M2 terrain composition
				const tComp0 = performance.now();
				const cfg = createDefaultTerrainConfig(42, 'VOLCANIC');
				const tField = new TerrainField(c, d, sField, cfg);
				const tComp1 = performance.now();

				// M2 3D mesh elevation
				const tMesh0 = performance.now();
				const m3d = buildElevatedTerrainMesh(m2d, tField);
				const tMesh1 = performance.now();

				// Measure point sampling throughput (10,000 queries)
				const tSample0 = performance.now();
				const queryCount = 10000;
				let dummy = 0;
				for (let q = 0; q < queryCount; q++) {
					dummy += tField.sampleTerrainHeight((q % 200) - 100, (q % 200) - 100);
				}
				const tSample1 = performance.now();
				const samplesPerSec = (queryCount / Math.max(0.001, tSample1 - tSample0)) * 1000.0;

				expect(tComp1 - tComp0).toBeLessThan(15.0); // Feature generation < 15ms
				expect(tMesh1 - tMesh0).toBeLessThan(25.0); // 3D elevated mesh creation < 25ms
				expect(samplesPerSec).toBeGreaterThan(25000); // > 25k samples/sec (< 40 microseconds per query)

				m3d.geometry.dispose();
				(m3d.material as THREE.Material).dispose();
			}
		});
	});
});
