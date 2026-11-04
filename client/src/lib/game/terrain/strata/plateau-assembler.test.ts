import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { assemblePlateauMesh } from './plateau-assembler';
import type { PlateauLayout } from './plateau-layout';
import type { StrataKit, StrataPiece } from './strata-kit';

function makeMockPiece(name: string, kind: any): StrataPiece {
	// A simple 1-triangle piece: (0, 0, 0), (1, 0, 0), (0, 1, 0)
	const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
	const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
	const colors = new Float32Array([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
	const indices = new Uint32Array([0, 1, 2]);

	return {
		name,
		kind,
		positions,
		normals,
		colors,
		indices,
		groups: [{ start: 0, count: 3, materialIndex: 0 }],
		vertexCount: 3,
		triangleCount: 1
	};
}

describe('PlateauAssembler', () => {
	it('assembles pieces with rigid rotation and inverted winding for Three.js -Z', () => {
		const mockKit: StrataKit = {
			pieces: new Map([
				['Strata_Side_Grassy_01', makeMockPiece('Strata_Side_Grassy_01', 'side')],
				['Strata_Top_Grassy_01', makeMockPiece('Strata_Top_Grassy_01', 'top')]
			]),
			spanLength: 4.0,
			tierHeight: 2.5,
			innerRadius: 0.85,
			toeRadius: -0.9
		};

		const mockLayout: PlateauLayout = {
			pieces: [
				{
					assetName: 'Strata_Side_Grassy_01',
					kind: 'side',
					tierIndex: 0,
					x: 10,
					y: 1.5,
					z: 20,
					yawDeg: 90,
					gx: 0,
					gz: 0
				},
				{
					assetName: 'Strata_Top_Grassy_01',
					kind: 'top',
					tierIndex: 0,
					x: 0,
					y: 4.0,
					z: 0,
					yawDeg: 0,
					gx: 0,
					gz: 0
				}
			],
			stats: {
				totalPieces: 2,
				sides: 1,
				cornersOuter: 0,
				cornersInner: 0,
				ramps: 0,
				tops: 1,
				tierCount: 1
			}
		};

		const result = assemblePlateauMesh(mockLayout, mockKit);

		expect(result.stats.piecesMerged).toBe(2);
		expect(result.stats.totalVertices).toBe(6);
		expect(result.stats.totalTriangles).toBe(2);

		const pos = result.geometry.getAttribute('position');
		expect(pos.count).toBe(6);

		// First piece was at (10, 1.5, 20) with yaw 90
		// Local (0,0,0) -> rx=0, rz=0 -> worldX=10, worldY=1.5, worldZ=20 -> Three.js: (10, 1.5, -20)
		expect(pos.getX(0)).toBeCloseTo(10.0);
		expect(pos.getY(0)).toBeCloseTo(1.5);
		expect(pos.getZ(0)).toBeCloseTo(-20.0);

		// Second vertex of first piece was (1, 0, 0)
		// With yaw 90: rx = 1*cos(90) - 0*sin(90) = 0
		//              rz = 1*sin(90) + 0*cos(90) = 1
		// worldX = 10, worldY = 1.5, worldZ = 20 + 1 = 21 -> Three.js: (10, 1.5, -21)
		expect(pos.getX(1)).toBeCloseTo(10.0);
		expect(pos.getY(1)).toBeCloseTo(1.5);
		expect(pos.getZ(1)).toBeCloseTo(-21.0);

		// Triangle winding check: index array should have swapped winding (0, 2, 1) instead of (0, 1, 2)
		const index = result.geometry.getIndex();
		expect(index).not.toBeNull();
		expect(index!.getX(0)).toBe(0);
		expect(index!.getX(1)).toBe(2);
		expect(index!.getX(2)).toBe(1);
	});
});
