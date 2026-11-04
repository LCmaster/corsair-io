import * as THREE from 'three';
import type { PlateauLayout } from './plateau-layout';
import type { StrataKit, StrataPiece } from './strata-kit';

export interface PlateauAssemblerResult {
	geometry: THREE.BufferGeometry;
	stats: {
		totalTriangles: number;
		rockTriangles: number;
		grassTriangles: number;
		totalVertices: number;
		piecesMerged: number;
	};
}

/**
 * Assembles a merged THREE.BufferGeometry from a PlateauLayout and StrataKit.
 * Performs exact rigid coordinate rotations with CCW triangle winding and material grouping.
 */
export function assemblePlateauMesh(
	layout: PlateauLayout,
	kit: StrataKit
): PlateauAssemblerResult {
	// 1. Calculate total vertex and index requirements
	let totalVerts = 0;
	let totalIndices = 0;
	const piecesToAssemble: { layoutPiece: (typeof layout.pieces)[0]; kitPiece: StrataPiece }[] = [];

	for (const p of layout.pieces) {
		const kitPiece = kit.pieces.get(p.assetName);
		if (!kitPiece) {
			console.warn(`[PlateauAssembler] Asset not found in kit: ${p.assetName}`);
			continue;
		}
		totalVerts += kitPiece.vertexCount;
		totalIndices += kitPiece.indices.length;
		piecesToAssemble.push({ layoutPiece: p, kitPiece });
	}

	const positions = new Float32Array(totalVerts * 3);
	const normals = new Float32Array(totalVerts * 3);
	const colors = new Float32Array(totalVerts * 3);

	const rockIndices: number[] = [];
	const grassIndices: number[] = [];

	let vertOffset = 0;

	for (const { layoutPiece, kitPiece } of piecesToAssemble) {
		const yawRad = (layoutPiece.yawDeg * Math.PI) / 180.0;
		const cosT = Math.round(Math.cos(yawRad)); // Exact integer: -1, 0, or 1
		const sinT = Math.round(Math.sin(yawRad)); // Exact integer: -1, 0, or 1

		const posX = layoutPiece.x;
		const posY = layoutPiece.y; // Elevation
		const posZ = layoutPiece.z;

		const srcPos = kitPiece.positions;
		const srcNorm = kitPiece.normals;
		const srcCol = kitPiece.colors;
		const pCount = kitPiece.vertexCount;

		for (let i = 0; i < pCount; i++) {
			const lx = srcPos[i * 3 + 0];
			const ly = srcPos[i * 3 + 1];
			const lz = srcPos[i * 3 + 2];

			// Rigid 2D rotation in horizontal plane
			const rx = lx * cosT - ly * sinT;
			const rz = lx * sinT + ly * cosT;

			// World coordinates
			const worldX = posX + rx;
			const worldY = posY + lz; // Vertical elevation
			const worldZ = posZ + rz;

			const vIdx = (vertOffset + i) * 3;

			// Three.js scene coordinates: [worldX, worldY, -worldZ]
			positions[vIdx + 0] = worldX;
			positions[vIdx + 1] = worldY;
			positions[vIdx + 2] = -worldZ;

			// Normal rotation
			const lnx = srcNorm[i * 3 + 0];
			const lny = srcNorm[i * 3 + 1];
			const lnz = srcNorm[i * 3 + 2];

			const rnx = lnx * cosT - lny * sinT;
			const rnz = lnx * sinT + lny * cosT;

			normals[vIdx + 0] = rnx;
			normals[vIdx + 1] = lnz;
			normals[vIdx + 2] = -rnz;

			// Vertex colors
			colors[vIdx + 0] = srcCol[i * 3 + 0];
			colors[vIdx + 1] = srcCol[i * 3 + 1];
			colors[vIdx + 2] = srcCol[i * 3 + 2];
		}

		// Segregate triangles into rock and grass groups with inverted winding for Three.js -Z
		const srcIndices = kitPiece.indices;
		for (const g of kitPiece.groups) {
			const isGrass = g.materialIndex === 1;
			const targetArray = isGrass ? grassIndices : rockIndices;

			for (let k = g.start; k < g.start + g.count; k += 3) {
				targetArray.push(
					vertOffset + srcIndices[k + 0],
					vertOffset + srcIndices[k + 2],
					vertOffset + srcIndices[k + 1]
				);
			}
		}

		vertOffset += pCount;
	}

	// Pack rock triangles first (group 0), then grass triangles (group 1)
	const outIndices = new Uint32Array(rockIndices.length + grassIndices.length);
	let idxPtr = 0;
	for (let i = 0; i < rockIndices.length; i++) {
		outIndices[idxPtr++] = rockIndices[i];
	}
	const grassStart = idxPtr;
	for (let i = 0; i < grassIndices.length; i++) {
		outIndices[idxPtr++] = grassIndices[i];
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.setIndex(new THREE.BufferAttribute(outIndices, 1));

	if (rockIndices.length > 0) {
		geometry.addGroup(0, rockIndices.length, 0);
	}
	if (grassIndices.length > 0) {
		geometry.addGroup(grassStart, grassIndices.length, 1);
	}

	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();

	return {
		geometry,
		stats: {
			totalTriangles: outIndices.length / 3,
			rockTriangles: rockIndices.length / 3,
			grassTriangles: grassIndices.length / 3,
			totalVertices: totalVerts,
			piecesMerged: piecesToAssemble.length
		}
	};
}
