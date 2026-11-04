import { describe, it, expect } from 'vitest';
import { sampleSkirtHeight, buildPlateauSkirtMesh } from './plateau-skirt';
import { BASE_SKIRT_HEIGHT } from './plateau-grid';
import { createCanonicalCoastline } from '../shape/canonical-coastline';
import { analyzeShape } from '../shape/shape-analysis';
import { SignedDistanceField } from '../shape/signed-distance';
import type { Polygon2D } from '../core/types';
import type { PlateauFootprint } from './plateau-grid';

describe('PlateauSkirt Mesh', () => {
	const squarePoly: Polygon2D = [
		[-50, -50],
		[50, -50],
		[50, 50],
		[-50, 50]
	];
	const canonical = createCanonicalCoastline(squarePoly, 10.0);
	const descriptors = analyzeShape(canonical.originalPolygon);
	const sdf = new SignedDistanceField(canonical.originalPolygon, 25.0);

	it('sampleSkirtHeight returns 0 at coast and 1.5 at margin', () => {
		// Coastline has sdf <= 0
		expect(sampleSkirtHeight(50, 0, sdf, 20.0)).toBeCloseTo(0.0);
		expect(sampleSkirtHeight(60, 0, sdf, 20.0)).toBe(0.0); // Outside

		// Deep interior (sdf = 50.0 >= 20.0)
		expect(sampleSkirtHeight(0, 0, sdf, 20.0)).toBeCloseTo(BASE_SKIRT_HEIGHT);

		// Halfway (sdf = 10.0, margin = 20.0) -> t = 0.5, smoothstep(0.5) * 1.5 = 0.5 * 1.5 = 0.75
		expect(sampleSkirtHeight(40, 0, sdf, 20.0)).toBeGreaterThan(0.0);
		expect(sampleSkirtHeight(40, 0, sdf, 20.0)).toBeLessThan(BASE_SKIRT_HEIGHT);
	});

	it('builds a valid 3D beach skirt geometry conforming to coastline', () => {
		const mockFootprint: PlateauFootprint = {
			tiers: [
				{
					tierIndex: 0,
					zBase: 1.5,
					zTop: 4.0,
					cells: new Set(['0,0', '1,0', '0,1', '1,1'])
				}
			],
			totalCells: 4,
			bounds: { minGx: 0, maxGx: 1, minGz: 0, maxGz: 1 }
		};

		const result = buildPlateauSkirtMesh(
			canonical,
			descriptors.bounds,
			sdf,
			mockFootprint,
			42,
			{ coastalMargin: 20.0, pointSpacing: 10.0 }
		);

		expect(result.stats.totalVertices).toBeGreaterThan(16);
		expect(result.stats.totalTriangles).toBeGreaterThan(16);

		const pos = result.geometry.getAttribute('position');
		const col = result.geometry.getAttribute('color');
		const norm = result.geometry.getAttribute('normal');
		const index = result.geometry.getIndex();

		expect(pos).not.toBeNull();
		expect(col).not.toBeNull();
		expect(norm).not.toBeNull();
		expect(index).not.toBeNull();

		// Check that coastline vertices (first boundary vertices) have elevation y = 0
		const bCount = canonical.resampledBoundary.length;
		for (let i = 0; i < bCount; i++) {
			expect(pos.getY(i)).toBeCloseTo(0.0, 2);
		}
	});
});
