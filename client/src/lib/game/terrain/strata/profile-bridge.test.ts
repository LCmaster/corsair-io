import { describe, it, expect } from 'vitest';
import { buildLoftedProfileBridge, CANONICAL_PROFILE_14, type SocketFrame } from './profile-bridge';

describe('Profile Bridge Generator', () => {
	it('generates a watertight lofted bridge connecting two 14-vertex sockets', () => {
		const socketA: SocketFrame = { x: 0, y: 10, z: 0, tx: 1, tz: 0, nx: 0, nz: 1 };
		const socketB: SocketFrame = { x: 4, y: 10, z: 0, tx: 1, tz: 0, nx: 0, nz: 1 };

		const bridge = buildLoftedProfileBridge(socketA, socketB, { numSubdivisions: 1 });

		expect(bridge.vertexCount).toBe(28); // 2 slices * 14 vertices
		expect(bridge.triangleCount).toBe(26); // 13 layer quads * 2 triangles = 26 triangles
		expect(bridge.groups.length).toBe(2); // Rock and Grass groups

		// Check rock vs grass triangles
		const rockTris = bridge.groups[0].count / 3;
		const grassTris = bridge.groups[1].count / 3;
		expect(rockTris).toBe(22); // 11 rock layers * 2 = 22 triangles
		expect(grassTris).toBe(4); // 2 grass layers * 2 = 4 triangles

		// Check toe and rim extraction
		expect(bridge.toeVertices.length).toBe(2);
		expect(bridge.rimVertices.length).toBe(2);

		// Toe should match Profile[0] elevation y + z0 = 10 + 0 = 10
		expect(bridge.toeVertices[0][1]).toBeCloseTo(10.0);
		// Rim should match Profile[12] elevation y + z12 = 10 + 10 = 20
		expect(bridge.rimVertices[0][1]).toBeCloseTo(20.0);
	});
});

