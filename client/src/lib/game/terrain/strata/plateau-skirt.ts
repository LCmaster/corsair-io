import * as THREE from 'three';
import type { CanonicalCoastline, Bounds2D, TriangulatedMesh2D } from '../core/types';
import type { SignedDistanceField } from '../shape/signed-distance';
import type { PlateauFootprint } from './plateau-grid';
import { BASE_SKIRT_HEIGHT } from './plateau-grid';
import { buildBaseTriangulatedMesh } from '../topology/base-mesh-builder';
import { PRNG, deriveSeed } from '../core/random';

export interface PlateauSkirtResult {
	geometry: THREE.BufferGeometry;
	stats: {
		totalVertices: number;
		totalTriangles: number;
	};
}

export interface PlateauSkirtOptions {
	coastalMargin?: number;
	pointSpacing?: number; // Distance between interior sample points (default: 8.0m)
}

/**
 * Evaluates the elevation of the shoreline beach skirt ground apron at (x, z).
 * strictly 0.0m at the coastline, rising smoothly to BASE_SKIRT_HEIGHT (1.5m) at the cliff margin.
 */
export function sampleSkirtHeight(
	x: number,
	z: number,
	sdf: SignedDistanceField,
	coastalMargin = 20.0
): number {
	const dist = sdf.getSignedDistance(x, z);
	if (dist <= 0.0) return 0.0;

	const t = Math.max(0.0, Math.min(1.0, dist / coastalMargin));
	// Smoothstep curve for gentle beach slope
	const s = t * t * (3.0 - 2.0 * t);
	return BASE_SKIRT_HEIGHT * s;
}

/**
 * Builds the triangulated 3D shoreline beach skirt connecting the coastline (Z=0.0m)
 * to the base of the lowest plateau tier cliffs (Z=1.5m).
 */
export function buildPlateauSkirtMesh(
	canonicalCoastline: CanonicalCoastline,
	bounds: Bounds2D,
	sdf: SignedDistanceField,
	footprint: PlateauFootprint,
	seed: number,
	options: PlateauSkirtOptions = {}
): PlateauSkirtResult {
	const prng = new PRNG(deriveSeed(seed, 'plateau_skirt_mesh'));
	const margin = options.coastalMargin ?? 20.0;
	const pointSpacing = options.pointSpacing ?? 8.0;

	// 1. Build 2D Delaunay triangulated base mesh
	const baseMesh: TriangulatedMesh2D = buildBaseTriangulatedMesh(
		canonicalCoastline,
		bounds,
		sdf,
		prng,
		{ pointSpacing, minTriangleArea: 1e-4 }
	);

	const vCount = baseMesh.vertexCount;
	const positions = new Float32Array(vCount * 3);
	const colors = new Float32Array(vCount * 3);

	// Stylized Caribbean colors
	const sandR = 0.86,
		sandG = 0.78,
		sandB = 0.56; // Warm golden sand
	const grassR = 0.35,
		grassG = 0.65,
		grassB = 0.28; // Lush coastal turf

	for (let i = 0; i < vCount; i++) {
		const wx = baseMesh.positions[i * 2 + 0];
		const wz = baseMesh.positions[i * 2 + 1];
		const wy = sampleSkirtHeight(wx, wz, sdf, margin);

		// Three.js scene coordinates: [X, Y_up, -Z]
		positions[i * 3 + 0] = wx;
		positions[i * 3 + 1] = wy;
		positions[i * 3 + 2] = -wz;

		// Height-based biome color blend (sand at coast, grass at upper skirt)
		const blend = Math.max(0.0, Math.min(1.0, wy / BASE_SKIRT_HEIGHT));
		const blendSmooth = blend * blend * (3.0 - 2.0 * blend);

		colors[i * 3 + 0] = sandR + blendSmooth * (grassR - sandR);
		colors[i * 3 + 1] = sandG + blendSmooth * (grassG - sandG);
		colors[i * 3 + 2] = sandB + blendSmooth * (grassB - sandB);
	}

	// Invert triangle index winding (ia, ic, ib) for Three.js -Z reflection
	const triCount = baseMesh.triangleCount;
	const indices = new Uint32Array(triCount * 3);

	for (let i = 0; i < triCount; i++) {
		const ia = baseMesh.indices[i * 3 + 0];
		const ib = baseMesh.indices[i * 3 + 1];
		const ic = baseMesh.indices[i * 3 + 2];
		indices[i * 3 + 0] = ia;
		indices[i * 3 + 1] = ic;
		indices[i * 3 + 2] = ib;
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.setIndex(new THREE.BufferAttribute(indices, 1));
	geometry.computeVertexNormals();
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();

	return {
		geometry,
		stats: {
			totalVertices: vCount,
			totalTriangles: triCount
		}
	};
}
