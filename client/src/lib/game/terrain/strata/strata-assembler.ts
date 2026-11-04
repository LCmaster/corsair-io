import * as THREE from 'three';
import type { StrataKit } from './strata-kit';
import type { PlannedSlot } from './piece-planner';

/**
 * Assembles and bends low-poly strata kit modules along continuous contour curves,
 * merging the entire island cliff system into a single high-performance BufferGeometry
 * with 2 material groups (Rock & Grass).
 */
export function assembleStrataGeometry(
	slots: PlannedSlot[],
	kit: StrataKit
): THREE.BufferGeometry {
	if (slots.length === 0) {
		return new THREE.BufferGeometry();
	}

	// Calculate total vertices and indices
	let totalVerts = 0;
	let totalIndices = 0;

	for (const slot of slots) {
		const piece = kit.pieces.get(slot.assetName);
		if (piece) {
			totalVerts += piece.vertexCount;
			totalIndices += piece.indices.length;
		}
	}

	const outPositions = new Float32Array(totalVerts * 3);
	const outNormals = new Float32Array(totalVerts * 3);
	const outColors = new Float32Array(totalVerts * 3);
	const outIndices = new Uint32Array(totalIndices);

	let vertOffset = 0;
	let indexOffset = 0;

	// Track material groups (0 = Rock, 1 = Grass)
	// We'll sort indices so all material 0 triangles come first, then material 1 triangles
	const rockIndices: number[] = [];
	const grassIndices: number[] = [];

	for (const slot of slots) {
		const piece = kit.pieces.get(slot.assetName);
		if (!piece) continue;

		const pCount = piece.vertexCount;
		const srcPos = piece.positions;
		const srcNorm = piece.normals;
		const srcCol = piece.colors;

		// Contour curve parameterization:
		// Kit local coordinate:
		// x in [-2.0, +2.0] is along the span (u in [0, 1])
		// y in [-0.90, +0.85] is depth (negative = outward rock cliff, positive = inward plateau apron)
		// z in [0.0, 2.50] is elevation
		const [tx, tz] = slot.tangent;
		const [nx, nz] = slot.normal; // Outward pointing normal

		const pStart = slot.startPoint;
		const pEnd = slot.endPoint;
		const pMid = slot.midPoint;

		for (let i = 0; i < pCount; i++) {
			const xLoc = srcPos[i * 3 + 0];
			const yLoc = srcPos[i * 3 + 1];
			const zLoc = srcPos[i * 3 + 2];

			// Normalized span parameter u in [0, 1]
			const u = (xLoc + 2.0) / 4.0;

			// Quadratic Bezier interpolation along the slot contour curve
			// B(u) = (1-u)^2 * P0 + 2(1-u)u * P_mid + u^2 * P1
			const om = 1.0 - u;
			const b0 = om * om;
			const b1 = 2.0 * om * u;
			const b2 = u * u;

			const cx = b0 * pStart.x + b1 * pMid.x + b2 * pEnd.x;
			const cz = b0 * pStart.z + b1 * pMid.z + b2 * pEnd.z;

			// Smooth normal interpolation
			const curNx = om * pStart.nx + u * pEnd.nx;
			const curNz = om * pStart.nz + u * pEnd.nz;
			const lenN = Math.hypot(curNx, curNz);
			const normX = lenN > 1e-6 ? curNx / lenN : nx;
			const normZ = lenN > 1e-6 ? curNz / lenN : nz;

			// Horizontal placement:
			// yLoc < 0 is outward cliff face -> moves in direction of +norm
			// yLoc > 0 is inward plateau apron -> moves in direction of -norm
			const worldX = cx - yLoc * normX;
			const worldZ = cz - yLoc * normZ;
			// Vertical placement: exact fixed 2.5m tier translation!
			const worldY = slot.zBase + zLoc;

			// Three.js scene coordinates: (+X, +Y, -Z)
			const vIdx = (vertOffset + i) * 3;
			outPositions[vIdx + 0] = worldX;
			outPositions[vIdx + 1] = worldY;
			outPositions[vIdx + 2] = -worldZ;

			// Transform normal vectors
			const nLocX = srcNorm[i * 3 + 0];
			const nLocY = srcNorm[i * 3 + 1];
			const nLocZ = srcNorm[i * 3 + 2];

			// Tangent is orthogonal to outward normal: [normZ, -normX]
			const curTx = normZ;
			const curTz = -normX;

			const outNx = nLocX * curTx - nLocY * normX;
			const outNz = nLocX * curTz - nLocY * normZ;
			const outNy = nLocZ;

			outNormals[vIdx + 0] = outNx;
			outNormals[vIdx + 1] = outNy;
			outNormals[vIdx + 2] = -outNz;

			// Colors pass through
			outColors[vIdx + 0] = srcCol[i * 3 + 0];
			outColors[vIdx + 1] = srcCol[i * 3 + 1];
			outColors[vIdx + 2] = srcCol[i * 3 + 2];
		}

		// Sort indices into material groups
		// Note: Because Z is negated for Three.js scene coordinates (+X, +Y, -Z),
		// triangle winding order must be inverted (k, k+2, k+1) to preserve CCW front-facing normals!
		const srcIndices = piece.indices;
		for (const g of piece.groups) {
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

	// Pack sorted indices: rock first (group 0), then grass (group 1)
	let outIdx = 0;
	const rockStart = 0;
	const rockCount = rockIndices.length;
	for (let i = 0; i < rockIndices.length; i++) {
		outIndices[outIdx++] = rockIndices[i];
	}

	const grassStart = outIdx;
	const grassCount = grassIndices.length;
	for (let i = 0; i < grassIndices.length; i++) {
		outIndices[outIdx++] = grassIndices[i];
	}

	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.BufferAttribute(outPositions, 3));
	geo.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
	geo.setAttribute('color', new THREE.BufferAttribute(outColors, 3));
	geo.setIndex(new THREE.BufferAttribute(outIndices, 1));

	if (rockCount > 0) {
		geo.addGroup(rockStart, rockCount, 0);
	}
	if (grassCount > 0) {
		geo.addGroup(grassStart, grassCount, 1);
	}

	return geo;
}

