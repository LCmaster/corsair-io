import { describe, expect, it } from 'vitest';
import { CDTAdapter } from './cdt-adapter';
import { sampleInteriorPoints } from './interior-sampler';
import { buildBaseTriangulatedMesh } from './base-mesh-builder';
import { validateMeshTopology } from './topology-validation';
import { createCanonicalCoastline } from '../shape/canonical-coastline';
import { validateAndNormalizePolygon } from '../shape/polygon-validation';
import { SignedDistanceField } from '../shape/signed-distance';
import { PRNG } from '../core/random';
import type { Point2D, Polygon2D } from '../core/types';

describe('Stage 1 — Topology & Constrained Delaunay Triangulation', () => {
	// 1. Crescent Bay Island (concave C-shape)
	const crescentBay: [number, number][] = [];
	const sectors = 32;
	for (let i = 0; i < sectors; i++) {
		const theta = (i / sectors) * Math.PI * 2;
		// Crescent modulation: indent on one side
		const r = 180 * (0.8 + 0.3 * Math.cos(theta) - 0.25 * Math.max(0, Math.sin(theta)));
		crescentBay.push([Math.cos(theta) * r, Math.sin(theta) * r]);
	}

	it('triangulates a square with boundary edge constraints via cdt2d', () => {
		const points: Point2D[] = [
			[0, 0],
			[100, 0],
			[100, 100],
			[0, 100],
			[50, 50] // center point
		];
		const edges: [number, number][] = [
			[0, 1],
			[1, 2],
			[2, 3],
			[3, 0]
		];

		const triangles = CDTAdapter.triangulate(points, edges);
		expect(triangles.length).toBe(4);
	});

	it('generates deterministic interior sampling points inside concave island', () => {
		const norm = validateAndNormalizePolygon(crescentBay);
		const sdf = new SignedDistanceField(norm.cleanPolygon);

		const prng1 = new PRNG(42);
		const points1 = sampleInteriorPoints(norm.cleanPolygon, norm.bounds, sdf, prng1, {
			minSpacing: 18.0,
			coastMargin: 8.0
		});

		const prng2 = new PRNG(42);
		const points2 = sampleInteriorPoints(norm.cleanPolygon, norm.bounds, sdf, prng2, {
			minSpacing: 18.0,
			coastMargin: 8.0
		});

		expect(points1.length).toBeGreaterThan(10);
		expect(points1.length).toBe(points2.length);

		// Bit-exact determinism
		for (let i = 0; i < points1.length; i++) {
			expect(points1[i][0]).toBe(points2[i][0]);
			expect(points1[i][1]).toBe(points2[i][1]);
		}
	});

	it('builds a topologically valid base triangulated surface respecting authoritative boundary', () => {
		const norm = validateAndNormalizePolygon(crescentBay);
		expect(norm.isValid).toBe(true);

		const canonical = createCanonicalCoastline(norm.cleanPolygon, 15.0);
		const sdf = new SignedDistanceField(canonical.originalPolygon);
		const prng = new PRNG(1337);

		const mesh = buildBaseTriangulatedMesh(canonical, norm.bounds, sdf, prng, {
			minSpacing: 18.0,
			coastMargin: 8.0
		});

		expect(mesh.triangleCount).toBeGreaterThan(30);
		expect(mesh.vertexCount).toBeGreaterThan(20);

		// Validate all topology invariants
		const val = validateMeshTopology(mesh, canonical);
		if (!val.isValid) {
			console.error('Topology validation errors:', val.errors);
		}
		expect(val.isValid).toBe(true);
		expect(val.degenerateCount).toBe(0);
		expect(val.invertedCount).toBe(0);
		expect(val.exteriorCount).toBe(0);
		expect(val.areaDifferenceRatio).toBeLessThan(0.005); // Less than 0.5% area difference
	});

	it('guarantees identical output for identical seed and inputs', () => {
		const norm = validateAndNormalizePolygon(crescentBay);
		const canonical = createCanonicalCoastline(norm.cleanPolygon, 15.0);
		const sdf = new SignedDistanceField(canonical.originalPolygon);

		const meshA = buildBaseTriangulatedMesh(canonical, norm.bounds, sdf, new PRNG(999));
		const meshB = buildBaseTriangulatedMesh(canonical, norm.bounds, sdf, new PRNG(999));

		expect(meshA.vertexCount).toBe(meshB.vertexCount);
		expect(meshA.triangleCount).toBe(meshB.triangleCount);

		for (let i = 0; i < meshA.positions.length; i++) {
			expect(meshA.positions[i]).toBe(meshB.positions[i]);
		}
		for (let i = 0; i < meshA.indices.length; i++) {
			expect(meshA.indices[i]).toBe(meshB.indices[i]);
		}
	});
});
