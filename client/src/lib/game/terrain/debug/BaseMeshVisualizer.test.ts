import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BaseMeshVisualizer } from './BaseMeshVisualizer';
import { buildBaseTriangulatedMesh } from '../topology/base-mesh-builder';
import { createCanonicalCoastline } from '../shape/canonical-coastline';
import { validateAndNormalizePolygon } from '../shape/polygon-validation';
import { SignedDistanceField } from '../shape/signed-distance';
import { PRNG } from '../core/random';

describe('BaseMeshVisualizer (Three.js Debug Scene Integration)', () => {
	const squareIsland: [number, number][] = [
		[-100, -100],
		[100, -100],
		[100, 100],
		[-100, 100]
	];

	it('creates Three.js visualizer group with surface mesh, wireframe and coastline outlines', () => {
		const norm = validateAndNormalizePolygon(squareIsland);
		const canonical = createCanonicalCoastline(norm.cleanPolygon, 25.0);
		const sdf = new SignedDistanceField(canonical.originalPolygon);
		const prng = new PRNG(42);

		const mesh = buildBaseTriangulatedMesh(canonical, norm.bounds, sdf, prng, {
			minSpacing: 25.0,
			coastMargin: 10.0
		});

		const visualizer = new BaseMeshVisualizer(mesh, canonical, {
			showWireframe: true,
			showCoastlines: true
		});

		expect(visualizer.group).toBeInstanceOf(THREE.Group);
		// surfaceMesh, wireframeMesh, originalCoastLine, resampledCoastLine
		expect(visualizer.group.children.length).toBe(4);

		// Visibility controls
		visualizer.setVisibility({ surface: false });
		expect(visualizer.group.children[0].visible).toBe(false);

		// Clean disposal
		expect(() => visualizer.dispose()).not.toThrow();
	});
});
