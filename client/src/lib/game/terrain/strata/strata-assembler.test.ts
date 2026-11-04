import { describe, it, expect } from 'vitest';
import { planContourPieces } from './piece-planner';
import { assembleStrataGeometry } from './strata-assembler';
import type { StrataContour } from './contours';
import type { StrataKit, StrataPiece } from './strata-kit';

describe('PiecePlanner & StrataAssembler', () => {
	// Create mock StrataKit with a simple side and corner piece
	const makeMockPiece = (name: string, kind: any): StrataPiece => {
		// 4 vertices (quad)
		const positions = new Float32Array([
			-2.0, -0.9, 0.0,
			2.0, -0.9, 0.0,
			2.0, 0.85, 2.5,
			-2.0, 0.85, 2.5
		]);
		const normals = new Float32Array([
			0, -1, 0,
			0, -1, 0,
			0, 0, 1,
			0, 0, 1
		]);
		const colors = new Float32Array([
			0.5, 0.5, 0.5,
			0.5, 0.5, 0.5,
			0.2, 0.8, 0.2,
			0.2, 0.8, 0.2
		]);
		const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
		return {
			name,
			kind,
			positions,
			normals,
			colors,
			indices,
			groups: [{ start: 0, count: 6, materialIndex: 0 }],
			vertexCount: 4,
			triangleCount: 2
		};
	};

	const mockKit: StrataKit = {
		pieces: new Map([
			['Strata_Side_Grassy_01', makeMockPiece('Strata_Side_Grassy_01', 'side')],
			['Strata_Side_Grassy_02', makeMockPiece('Strata_Side_Grassy_02', 'side')],
			['Strata_Side_Rocky_01', makeMockPiece('Strata_Side_Rocky_01', 'side')],
			['Strata_Corner_Outer_Grassy_01', makeMockPiece('Strata_Corner_Outer_Grassy_01', 'cornerOuter')],
			['Strata_Corner_Outer_Rocky_02', makeMockPiece('Strata_Corner_Outer_Rocky_02', 'cornerOuter')],
			['Strata_Corner_Inner_Grassy_01', makeMockPiece('Strata_Corner_Inner_Grassy_01', 'cornerInner')]
		]),
		spanLength: 4.0,
		tierHeight: 2.5,
		innerRadius: 0.85,
		toeRadius: -0.90
	};

	it('plans pieces along straight and turning contours', () => {
		const contour: StrataContour = {
			tierIndex: 0,
			rawElevation: 5.0,
			points: [
				{ x: 0, z: 0, nx: 0, nz: -1, angle: 0 },
				{ x: 4, z: 0, nx: 0, nz: -1, angle: 0 },
				{ x: 8, z: 0, nx: 0, nz: -1, angle: 0 }
			],
			totalLength: 8.0,
			isClosed: false
		};

		const slots = planContourPieces(contour, 2.5, 12345);
		// 8m total length / 4m nominal span = 2 slots
		expect(slots.length).toBe(2);
		expect(slots[0].kind).toBe('side');
		expect(slots[1].kind).toBe('side');
		expect(slots[0].zBase).toBe(2.5);
	});

	it('assembles bent geometry with welded seams and valid material groups', () => {
		const contour: StrataContour = {
			tierIndex: 0,
			rawElevation: 5.0,
			points: [
				{ x: 0, z: 0, nx: 0, nz: -1, angle: 0 },
				{ x: 4, z: 0, nx: 0, nz: -1, angle: 0 },
				{ x: 8, z: 0, nx: 0, nz: -1, angle: 0 }
			],
			totalLength: 8.0,
			isClosed: false
		};

		const slots = planContourPieces(contour, 0.0, 12345);
		const geo = assembleStrataGeometry(slots, mockKit);

		expect(geo.getAttribute('position')).toBeDefined();
		expect(geo.getAttribute('normal')).toBeDefined();
		expect(geo.getAttribute('color')).toBeDefined();
		expect(geo.getIndex()).toBeDefined();

		// 2 slots * 4 verts = 8 verts
		expect(geo.getAttribute('position').count).toBe(8);
		// 2 slots * 2 tris = 4 tris (12 indices)
		expect(geo.getIndex()!.count).toBe(12);
	});

	it('builds full strata island for Peninsula fixture seed 110', async () => {
		const { validateAndNormalizePolygon } = await import('../shape/polygon-validation');
		const { createCanonicalCoastline } = await import('../shape/canonical-coastline');
		const { SignedDistanceField } = await import('../shape/signed-distance');
		const { analyzeShape } = await import('../shape/shape-analysis');
		const { TerrainField } = await import('../terrain/terrain-field');
		const { createDefaultTerrainConfig } = await import('../terrain/config/archetypes');
		const { buildStrataIsland } = await import('./strata-island');

		const pts: any[] = [];
		const n = 40;
		for (let i = 0; i < n; i++) {
			const theta = (i / n) * Math.PI * 2;
			const r = 160 + 60 * Math.sin(theta * 2);
			pts.push([Math.cos(theta) * r, Math.sin(theta) * r]);
		}
		const norm = validateAndNormalizePolygon(pts);
		const canonical = createCanonicalCoastline(norm.cleanPolygon, 12);
		const sdf = new SignedDistanceField(canonical.originalPolygon);
		const descriptors = analyzeShape(canonical.originalPolygon);

		const config = createDefaultTerrainConfig(110, 'TROPICAL_HIGHLANDS', {
			elevationRange: [1.0, 38],
			featureDensity: 1.8,
			lowFrequencyVariationStrength: 0.12
		});
		const terrainField = new TerrainField(canonical, descriptors, sdf, config);
		const result = buildStrataIsland(terrainField, mockKit, config, { enableStrata: true });

		expect(result.baseMesh2D.triangleCount).toBeGreaterThan(0);
		expect(result.stats.tierCount).toBeGreaterThan(0);
		expect(result.stats.pieceCount).toBeGreaterThan(0);

		// Check face normals across all slots
		const geo = result.strataGeometry;
		const pos = geo.getAttribute('position');
		const idx = geo.getIndex()!;

		let outCount = 0;
		let inCount = 0;
		for (let sIdx = 0; sIdx < result.plannedSlots.length; sIdx++) {
			const slot = result.plannedSlots[sIdx];
			const [i0, i1, i2] = [idx.getX(sIdx * 6), idx.getX(sIdx * 6 + 1), idx.getX(sIdx * 6 + 2)];
			const p0 = [pos.getX(i0), pos.getY(i0), pos.getZ(i0)];
			const p1 = [pos.getX(i1), pos.getY(i1), pos.getZ(i1)];
			const p2 = [pos.getX(i2), pos.getY(i2), pos.getZ(i2)];
			const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
			const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
			const fnX = e1[1] * e2[2] - e1[2] * e2[1];
			const fnZ = e1[0] * e2[1] - e1[1] * e2[0];
			const fnIslandX = fnX;
			const fnIslandZ = -fnZ;
			const dot = fnIslandX * slot.normal[0] + fnIslandZ * slot.normal[1];
			if (dot < 0) inCount++; else outCount++;
		}
		expect(inCount).toBe(0);
		expect(outCount).toBe(result.plannedSlots.length);
	});
});

