import * as THREE from 'three';
import type { TriangulatedMesh2D } from '../core/types';
import type { TerrainField } from './terrain-field';

export type ColorMode = 'stylized' | 'heatmap';

export interface ElevatedMeshOptions {
	colorMode?: ColorMode;
	flatShading?: boolean;
}

/**
 * Maps visual elevation y in [0, maxHeight] to a continuous heatmap color.
 */
export function sampleHeatmapColor(y: number, maxHeight: number): THREE.Color {
	const t = Math.max(0, Math.min(1.0, y / Math.max(1.0, maxHeight)));
	const color = new THREE.Color();
	if (t < 0.25) {
		// Deep blue to cyan (coastal)
		color.setHSL(0.6 - t * 0.8, 0.9, 0.5);
	} else if (t < 0.5) {
		// Cyan to green (lowlands)
		const u = (t - 0.25) / 0.25;
		color.setHSL(0.4 - u * 0.15, 0.85, 0.45);
	} else if (t < 0.75) {
		// Green to yellow-orange (plateaus)
		const u = (t - 0.5) / 0.25;
		color.setHSL(0.25 - u * 0.15, 0.9, 0.5);
	} else {
		// Orange to red / white (high peaks)
		const u = (t - 0.75) / 0.25;
		color.setHSL(0.1 - u * 0.1, 0.95, 0.55);
	}
	return color;
}

/**
 * Stylized Caribbean palette based on elevation bands.
 */
export function sampleStylizedColor(y: number, maxHeight: number): THREE.Color {
	const cBeach = new THREE.Color(0xe6cf9b); // Sandy shoreline
	const cShelf = new THREE.Color(0x7da85b); // Lowland grass
	const cJungle = new THREE.Color(0x2e7d32); // Deep tropical green
	const cCliff = new THREE.Color(0x5c4a3e); // Earthy rock
	const cCrag = new THREE.Color(0x3d3936); // Volcanic summit crag

	const result = new THREE.Color();
	if (y <= 1.5) {
		result.copy(cBeach);
	} else if (y <= 6.0) {
		const t = (y - 1.5) / 4.5;
		result.lerpColors(cBeach, cShelf, t);
	} else if (y <= maxHeight * 0.5) {
		const t = (y - 6.0) / Math.max(1.0, maxHeight * 0.5 - 6.0);
		result.lerpColors(cShelf, cJungle, t);
	} else if (y <= maxHeight * 0.8) {
		const t = (y - maxHeight * 0.5) / Math.max(1.0, maxHeight * 0.3);
		result.lerpColors(cJungle, cCliff, t);
	} else {
		const t = (y - maxHeight * 0.8) / Math.max(1.0, maxHeight * 0.2);
		result.lerpColors(cCliff, cCrag, t);
	}
	return result;
}

/**
 * Builds a 3D elevated Three.js BufferGeometry by applying the continuous
 * TerrainField to the 2D M1 TriangulatedMesh2D vertices.
 */
export function buildElevatedTerrainMesh(
	mesh2D: TriangulatedMesh2D,
	field: TerrainField,
	options: ElevatedMeshOptions = {}
): THREE.Mesh {
	const colorMode = options.colorMode ?? 'stylized';
	const triangleCount = mesh2D.triangleCount;
	const maxHeight = field.config.elevationRange[1];

	const positions: number[] = [];
	const colors: number[] = [];

	// Pre-sample elevation at each 2D vertex
	const vertexElevations = new Float32Array(mesh2D.vertexCount);
	for (let i = 0; i < mesh2D.vertexCount; i++) {
		const x = mesh2D.positions[i * 2];
		const z = mesh2D.positions[i * 2 + 1];
		vertexElevations[i] = field.sampleTerrainHeight(x, z);
	}

	// Build non-indexed 3D geometry for flat facet shading
	for (let i = 0; i < triangleCount; i++) {
		const ia = mesh2D.indices[i * 3];
		const ib = mesh2D.indices[i * 3 + 1];
		const ic = mesh2D.indices[i * 3 + 2];

		const xa = mesh2D.positions[ia * 2];
		const za = mesh2D.positions[ia * 2 + 1];
		const ya = vertexElevations[ia];

		const xb = mesh2D.positions[ib * 2];
		const zb = mesh2D.positions[ib * 2 + 1];
		const yb = vertexElevations[ib];

		const xc = mesh2D.positions[ic * 2];
		const zc = mesh2D.positions[ic * 2 + 1];
		const yc = vertexElevations[ic];

		// Three.js scene coordinates: (+X, +Y, -Z)
		positions.push(xa, ya, -za);
		positions.push(xb, yb, -zb);
		positions.push(xc, yc, -zc);

		const meanY = (ya + yb + yc) / 3.0;
		const facetColor = colorMode === 'heatmap'
			? sampleHeatmapColor(meanY, maxHeight)
			: sampleStylizedColor(meanY, maxHeight);

		for (let v = 0; v < 3; v++) {
			colors.push(facetColor.r, facetColor.g, facetColor.b);
		}
	}

	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
	geo.computeVertexNormals();

	const mat = new THREE.MeshStandardMaterial({
		vertexColors: true,
		roughness: 0.85,
		metalness: 0.1,
		flatShading: options.flatShading ?? true,
		side: THREE.DoubleSide
	});

	const mesh = new THREE.Mesh(geo, mat);
	mesh.receiveShadow = true;
	mesh.castShadow = true;

	return mesh;
}
