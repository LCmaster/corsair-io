import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { extractStrataKitFromGLTF, classifyPieceKind, STRATA_CONSTANTS } from './strata-kit';

describe('StrataKit', () => {
	it('classifies piece kinds correctly from names', () => {
		expect(classifyPieceKind('Strata_Side_Grassy_01')).toBe('side');
		expect(classifyPieceKind('Strata_Side_Rocky_01')).toBe('side');
		expect(classifyPieceKind('Strata_Side_Ramp_01')).toBe('ramp');
		expect(classifyPieceKind('Strata_Corner_Outer_Grassy_01')).toBe('cornerOuter');
		expect(classifyPieceKind('Strata_Corner_Inner_Grassy_01')).toBe('cornerInner');
		expect(classifyPieceKind('Strata_Top_Grassy_01')).toBe('top');

		// Geological Pack 02 Classifications
		expect(classifyPieceKind('GEO_Cliff_01_Classic')).toBe('side');
		expect(classifyPieceKind('GEO_Cliff_02_Eroded')).toBe('side');
		expect(classifyPieceKind('GEO_Cliff_03_Overhang')).toBe('side');
		expect(classifyPieceKind('GEO_Curve_Outer_15Deg')).toBe('cornerOuter');
		expect(classifyPieceKind('GEO_Curve_Outer_45Deg')).toBe('cornerOuter');
		expect(classifyPieceKind('GEO_Curve_Inner_30Deg')).toBe('cornerInner');
		expect(classifyPieceKind('GEO_Transition_01_Slope')).toBe('ramp');
		expect(classifyPieceKind('GEO_Connector_01_EndCap')).toBe('endCap');
	});

	it('extracts kit pieces with proper coordinate conversions from mock GLTF', () => {
		const group = new THREE.Group();

		// Mock Strata_Side_Grassy_01 with 3 vertices
		const geo = new THREE.BufferGeometry();
		// In GLTF Y-up: [xg, yg, zg]
		// Suppose xg=1, yg=2.5 (up), zg=-0.85 (-y_blender)
		const pos = new Float32Array([1.0, 2.5, -0.85, -1.0, 0.0, 0.9, 0.0, 1.25, 0.0]);
		const norms = new Float32Array([0, 1, 0, 0, -1, 0, 0, 0, 1]);
		const cols = new Float32Array([0.2, 0.8, 0.3, 0.5, 0.5, 0.5, 0.2, 0.8, 0.3]);
		geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
		geo.setAttribute('normal', new THREE.BufferAttribute(norms, 3));
		geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
		geo.setIndex([0, 1, 2]);

		const mesh = new THREE.Mesh(geo);
		mesh.name = 'Strata_Side_Grassy_01';
		group.add(mesh);

		const kit = extractStrataKitFromGLTF(group);
		expect(kit.pieces.has('Strata_Side_Grassy_01')).toBe(true);

		const piece = kit.pieces.get('Strata_Side_Grassy_01')!;
		expect(piece.kind).toBe('side');
		expect(piece.vertexCount).toBe(3);
		expect(piece.triangleCount).toBe(1);

		// Check converted coordinates:
		// x_kit = xg = 1.0
		// y_kit = -zg = -(-0.85) = 0.85
		// z_kit = yg = 2.5
		expect(piece.positions[0]).toBeCloseTo(1.0);
		expect(piece.positions[1]).toBeCloseTo(0.85);
		expect(piece.positions[2]).toBeCloseTo(2.5);

		expect(kit.tierHeight).toBe(STRATA_CONSTANTS.TIER_HEIGHT);
		expect(kit.spanLength).toBe(STRATA_CONSTANTS.SPAN_LENGTH);
	});

	it('merges multi-primitive parts with suffixes like _1 and _2 into canonical piece names', () => {
		const group = new THREE.Group();

		// Primitive 1: Rock
		const geo1 = new THREE.BufferGeometry();
		geo1.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
		geo1.setIndex([0, 1, 2]);
		const mesh1 = new THREE.Mesh(geo1);
		mesh1.name = 'Strata_Corner_Outer_Grassy_01_1';
		mesh1.material = new THREE.MeshBasicMaterial({ name: 'M_Stylized_Rock' });
		group.add(mesh1);

		// Primitive 2: Grass
		const geo2 = new THREE.BufferGeometry();
		geo2.setAttribute('position', new THREE.BufferAttribute(new Float32Array([1, 1, 0, 2, 1, 0, 1, 2, 0]), 3));
		geo2.setIndex([0, 1, 2]);
		const mesh2 = new THREE.Mesh(geo2);
		mesh2.name = 'Strata_Corner_Outer_Grassy_01_2';
		mesh2.material = new THREE.MeshBasicMaterial({ name: 'M_Stylized_Grass' });
		group.add(mesh2);

		const kit = extractStrataKitFromGLTF(group);
		expect(kit.pieces.has('Strata_Corner_Outer_Grassy_01')).toBe(true);

		const corner = kit.pieces.get('Strata_Corner_Outer_Grassy_01')!;
		expect(corner.kind).toBe('cornerOuter');
		expect(corner.vertexCount).toBe(6);
		expect(corner.triangleCount).toBe(2);
		expect(corner.groups.length).toBe(2);
		expect(corner.groups[0].materialIndex).toBe(0); // Rock
		expect(corner.groups[1].materialIndex).toBe(1); // Grass
	});
});

