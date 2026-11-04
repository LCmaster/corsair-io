import { describe, it, expect } from 'vitest';
import { extractElevationContours, smoothPolyline, buildContourPoints } from './contours';
import { buildBaseTriangulatedMesh } from '../topology/base-mesh-builder';
import { createCanonicalCoastline } from '../shape/canonical-coastline';
import { validateAndNormalizePolygon } from '../shape/polygon-validation';
import { SignedDistanceField } from '../shape/signed-distance';
import { analyzeShape } from '../shape/shape-analysis';
import { PRNG } from '../core/random';
import type { Point2D } from '../core/types';

describe('Contours & CDT Embedding', () => {
	it('smooths polylines using Chaikin algorithm', () => {
		const raw: Point2D[] = [
			[0, 0],
			[10, 0],
			[10, 10],
			[0, 10]
		];
		const smoothed = smoothPolyline(raw, 2, true);
		// Chaikin doubles vertices each iteration for closed loops: 4 -> 8 -> 16
		expect(smoothed.length).toBe(16);
	});

	it('computes outward downhill normals on closed contours', () => {
		const square: Point2D[] = [
			[-10, -10],
			[10, -10],
			[10, 10],
			[-10, 10]
		];
		const points = buildContourPoints(square, true);
		expect(points.length).toBe(4);

		for (const pt of points) {
			const len = Math.hypot(pt.nx, pt.nz);
			expect(len).toBeCloseTo(1.0);
		}
	});

	it('extracts iso-contours from elevation grid with marching squares', () => {
		const res = 10;
		const cellSize = 5.0;
		const elevations = new Float32Array(res * res);

		// Mound with peak at center (x=25, z=25)
		for (let j = 0; j < res; j++) {
			for (let i = 0; i < res; i++) {
				const x = i * cellSize;
				const z = j * cellSize;
				const dist = Math.hypot(x - 22.5, z - 22.5);
				elevations[j * res + i] = Math.max(0, 10.0 - dist * 0.5);
			}
		}

		const raster = {
			elevations,
			resolution: res,
			minX: 0,
			minZ: 0,
			cellSize
		};

		const contours = extractElevationContours(raster, 5.0);
		expect(contours.length).toBeGreaterThan(0);
		expect(contours[0].points.length).toBeGreaterThan(4);
		expect(contours[0].totalLength).toBeGreaterThan(10.0);
	});

	it('embeds constraint loops into 2D Delaunay base mesh without topology errors', () => {
		const crescentBay: Point2D[] = [];
		const sectors = 36;
		for (let i = 0; i < sectors; i++) {
			const theta = (i / sectors) * Math.PI * 2;
			const r = 150 * (0.8 + 0.3 * Math.cos(theta) - 0.3 * Math.max(0, Math.sin(theta)));
			crescentBay.push([Math.cos(theta) * r, Math.sin(theta) * r]);
		}
		const norm = validateAndNormalizePolygon(crescentBay);
		const canonical = createCanonicalCoastline(norm.cleanPolygon, 14.0);
		const sdf = new SignedDistanceField(canonical.originalPolygon);
		const descriptors = analyzeShape(canonical.originalPolygon);
		const prng = new PRNG(999);

		// An interior constraint loop (e.g. 40m circle centered at (0, 0))
		const rimLoop: Point2D[] = [];
		for (let i = 0; i < 16; i++) {
			const t = (i / 16) * Math.PI * 2;
			rimLoop.push([Math.cos(t) * 40, Math.sin(t) * 40]);
		}

		const mesh = buildBaseTriangulatedMesh(canonical, descriptors.bounds, sdf, prng, {
			constraintLoops: [rimLoop]
		});

		expect(mesh.triangleCount).toBeGreaterThan(50);
		expect(mesh.boundaryVertexCount).toBe(canonical.resampledBoundary.length);
	});
});
