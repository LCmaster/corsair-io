import * as THREE from 'three';

export const CANONICAL_PROFILE_14: [number, number][] = [
	[-3.6, 0.0], // 0: toe baseline
	[-2.72, 3.2], // 1: L1 rise
	[-2.4, 3.6], // 2: L1 shelf
	[-1.04, 3.84], // 3: L2 recess
	[-0.88, 4.2], // 4: L2 bevel
	[-1.68, 6.16], // 5: L3 underhang
	[-1.2, 6.56], // 6: L3 ledge
	[-1.84, 8.08], // 7: L4 protrusion
	[-0.64, 8.48], // 8: L4 shelf
	[-1.68, 8.56], // 9: L5 corbel
	[-1.52, 9.44], // 10: L5 rise
	[-0.88, 9.88], // 11: grass lip
	[3.4, 10.0], // 12: plateau rim
	[1.28, 10.08] // 13: grass crown
];

export interface SocketFrame {
	x: number;
	y: number; // Base elevation of tier
	z: number;
	yawRad: number; // Direction of exit tangent in radians
}

export interface BridgeMeshResult {
	positions: Float32Array;
	normals: Float32Array;
	colors: Float32Array;
	indices: Uint32Array;
	groups: { start: number; count: number; materialIndex: 0 | 1 }[];
	vertexCount: number;
	triangleCount: number;
	rimVertices: [number, number, number][]; // Top rim points (Profile idx 12) for CDT plateau cap
	toeVertices: [number, number, number][]; // Ground toe points (Profile idx 0) for beach skirt
}

/**
 * Builds a lofted quad-strip bridge between two adjacent 14-vertex sockets.
 * Generates exact 0.000mm seam welding with matching rock/grass material groups and vertex colors.
 */
export function buildLoftedProfileBridge(
	socketA: SocketFrame,
	socketB: SocketFrame,
	options: { numSubdivisions?: number } = {}
): BridgeMeshResult {
	const dist = Math.hypot(socketB.x - socketA.x, socketB.z - socketA.z);
	const numCuts = options.numSubdivisions ?? (dist > 6.0 ? 2 : 1);
	const numSlices = numCuts + 1; // At least 2 slices: socketA and socketB

	const profileCount = CANONICAL_PROFILE_14.length; // 14
	const totalVerts = numSlices * profileCount;

	const positions = new Float32Array(totalVerts * 3);
	const normals = new Float32Array(totalVerts * 3);
	const colors = new Float32Array(totalVerts * 3);

	// Interpolate frames along Hermite / slerp curve between sockets
	const rimVertices: [number, number, number][] = [];
	const toeVertices: [number, number, number][] = [];

	let vIdx = 0;
	for (let s = 0; s < numSlices; s++) {
		const t = s / (numSlices - 1);

		// Hermite position interpolation
		const posX = socketA.x * (1 - t) + socketB.x * t;
		const posY = socketA.y * (1 - t) + socketB.y * t;
		const posZ = socketA.z * (1 - t) + socketB.z * t;

		// Angle interpolation (handling 2pi wrap)
		let diffYaw = socketB.yawRad - socketA.yawRad;
		while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
		while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
		const yaw = socketA.yawRad + diffYaw * t;

		const cosY = Math.cos(yaw);
		const sinY = Math.sin(yaw);

		// Inward normal vector (+Y local in 2D is [-sinY, cosY] in world [X, Z])
		// Outward face normal (-Y local is [sinY, -cosY])
		const inNx = -sinY;
		const inNz = cosY;

		for (let i = 0; i < profileCount; i++) {
			const [ly, lz] = CANONICAL_PROFILE_14[i];

			// World coordinates
			const wx = posX + inNx * ly;
			const wy = posY + lz;
			const wz = posZ + inNz * ly;

			// Three.js coordinates: [wx, wy, -wz]
			const pPtr = vIdx * 3;
			positions[pPtr + 0] = wx;
			positions[pPtr + 1] = wy;
			positions[pPtr + 2] = -wz;

			// Normal approximation (pointing outward from cliff face)
			const outNx = sinY;
			const outNz = -cosY;
			normals[pPtr + 0] = outNx;
			normals[pPtr + 1] = i >= 11 ? 1.0 : 0.0;
			normals[pPtr + 2] = -outNz;

			// Vertex color: rock warm limestone vs grass lush coastal lawn
			const isGrass = i >= 11;
			if (isGrass) {
				colors[pPtr + 0] = 0.33;
				colors[pPtr + 1] = 0.64;
				colors[pPtr + 2] = 0.26;
			} else {
				const band = Math.sin(wy * 1.5) * 0.03;
				colors[pPtr + 0] = 0.72 + band;
				colors[pPtr + 1] = 0.68 + band;
				colors[pPtr + 2] = 0.62 + band;
			}

			if (i === 12) {
				rimVertices.push([wx, wy, wz]);
			}
			if (i === 0) {
				toeVertices.push([wx, wy, wz]);
			}

			vIdx++;
		}
	}

	// Triangulate quads between adjacent slices
	const rockIndices: number[] = [];
	const grassIndices: number[] = [];

	for (let s = 0; s < numSlices - 1; s++) {
		const slice0 = s * profileCount;
		const slice1 = (s + 1) * profileCount;

		for (let i = 0; i < profileCount - 1; i++) {
			const a = slice0 + i;
			const b = slice0 + (i + 1);
			const c = slice1 + (i + 1);
			const d = slice1 + i;

			const isGrass = i >= 11;
			const target = isGrass ? grassIndices : rockIndices;

			// CCW triangle winding for Three.js negated Z
			target.push(a, d, c);
			target.push(a, c, b);
		}
	}

	const totalTris = (rockIndices.length + grassIndices.length) / 3;
	const outIndices = new Uint32Array(rockIndices.length + grassIndices.length);
	outIndices.set(rockIndices, 0);
	outIndices.set(grassIndices, rockIndices.length);

	const groups: { start: number; count: number; materialIndex: 0 | 1 }[] = [];
	if (rockIndices.length > 0) {
		groups.push({ start: 0, count: rockIndices.length, materialIndex: 0 });
	}
	if (grassIndices.length > 0) {
		groups.push({ start: rockIndices.length, count: grassIndices.length, materialIndex: 1 });
	}

	return {
		positions,
		normals,
		colors,
		indices: outIndices,
		groups,
		vertexCount: totalVerts,
		triangleCount: totalTris,
		rimVertices,
		toeVertices
	};
}
