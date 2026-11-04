import * as THREE from 'three';
import type { CurveAlignedTierPlan } from './curve-aligned-planner';
import type { StrataKit } from './strata-kit';
import { buildLoftedProfileBridge } from './profile-bridge';
import { CDTAdapter, type CDTEdge } from '../topology/cdt-adapter';
import type { CanonicalCoastline, Bounds2D, Point2D } from '../core/types';
import type { SignedDistanceField } from '../shape/signed-distance';

export interface CurveAlignedAssemblerResult {
	group: THREE.Group;
	stats: {
		tierCount: number;
		pieceCount: number;
		bridgeCount: number;
		plateauTriangles: number;
		skirtTriangles: number;
		totalTriangles: number;
		totalVertices: number;
	};
}

/**
 * Assembles a complete organic curve-aligned island using Geological Pack 02 assets,
 * lofted canonical profile bridges, CDT plateau caps, and a continuous beach apron.
 */
export function assembleCurveAlignedIsland(
	plans: CurveAlignedTierPlan[],
	kit: StrataKit,
	canonicalCoastline: CanonicalCoastline,
	bounds: Bounds2D,
	sdf: SignedDistanceField,
	options: {
		rockMaterial?: THREE.Material;
		grassMaterial?: THREE.Material;
		skirtMaterial?: THREE.Material;
	} = {}
): CurveAlignedAssemblerResult {
	const allPositions: number[] = [];
	const allNormals: number[] = [];
	const allColors: number[] = [];
	const rockIndices: number[] = [];
	const grassIndices: number[] = [];

	let totalPiecesPlaced = 0;
	let totalBridgesBuilt = 0;
	const totalTiers = plans.reduce((m, p) => Math.max(m, p.tierIndex + 1), 0);

	// Process each tier's cliff walls and lofted bridges
	for (let t = 0; t < plans.length; t++) {
		const plan = plans[t];
		const isLastTier = plan.tierIndex === totalTiers - 1;
		const isSummitRocky = totalTiers > 2 && isLastTier;

		const rimPoints2D: Point2D[] = [];
		const toePoints2D: Point2D[] = [];

		// 1. Assemble Placed Modular Pieces
		for (const p of plan.pieces) {
			const kitPiece = kit.pieces.get(p.assetName);
			if (!kitPiece) continue;

			const posX = p.px;
			const posY = p.py;
			const posZ = p.pz;
			const tx = p.tx;
			const tz = p.tz;
			const nx = p.nx;
			const nz = p.nz;

			const vertOffset = allPositions.length / 3;
			const pCount = kitPiece.vertexCount;
			const srcPos = kitPiece.positions;
			const srcNorm = kitPiece.normals;
			const srcCol = kitPiece.colors;

			for (let i = 0; i < pCount; i++) {
				const lx = srcPos[i * 3 + 0];
				const ly = srcPos[i * 3 + 1];
				const lz = srcPos[i * 3 + 2];

				// Direct 2D vector frame projection:
				// lx moves along tangent T=(tx, tz)
				// ly is inward (+ly in Blender), so it moves in direction -N = (-nx, -nz)
				const wx = posX + lx * tx - ly * nx;
				const wy = posY + lz;
				const wz = posZ + lx * tz - ly * nz;

				allPositions.push(wx, wy, -wz);

				// Normal rotation
				const lnx = srcNorm[i * 3 + 0];
				const lny = srcNorm[i * 3 + 1];
				const lnz = srcNorm[i * 3 + 2];

				const rnx = lnx * tx - lny * nx;
				const rnz = lnx * tz - lny * nz;

				allNormals.push(rnx, lnz, -rnz);

				// Color mapping
				allColors.push(srcCol[i * 3 + 0], srcCol[i * 3 + 1], srcCol[i * 3 + 2]);
			}

			// Add triangles
			const srcIndices = kitPiece.indices;
			for (const g of kitPiece.groups) {
				const isGrass = g.materialIndex === 1;
				const target = isGrass ? grassIndices : rockIndices;
				for (let k = g.start; k < g.start + g.count; k += 3) {
					target.push(
						vertOffset + srcIndices[k + 0],
						vertOffset + srcIndices[k + 1],
						vertOffset + srcIndices[k + 2]
					);
				}
			}

			// Track rim and toe sample points
			for (const rp of p.rimSamples) rimPoints2D.push(rp);
			if (plan.tierIndex === 0) {
				toePoints2D.push([p.inSocket.x, p.inSocket.z]);
				toePoints2D.push([p.outSocket.x, p.outSocket.z]);
			}

			totalPiecesPlaced++;
		}

		// 2. Assemble Lofted Profile Bridges
		for (const b of plan.bridges) {
			const bridge = buildLoftedProfileBridge(b.socketA, b.socketB);
			const vertOffset = allPositions.length / 3;

			for (let i = 0; i < bridge.vertexCount; i++) {
				allPositions.push(
					bridge.positions[i * 3 + 0],
					bridge.positions[i * 3 + 1],
					bridge.positions[i * 3 + 2]
				);
				allNormals.push(
					bridge.normals[i * 3 + 0],
					bridge.normals[i * 3 + 1],
					bridge.normals[i * 3 + 2]
				);
				allColors.push(
					bridge.colors[i * 3 + 0],
					bridge.colors[i * 3 + 1],
					bridge.colors[i * 3 + 2]
				);
			}

			const srcIndices = bridge.indices;
			for (const g of bridge.groups) {
				const isGrass = g.materialIndex === 1;
				const target = isGrass ? grassIndices : rockIndices;
				for (let k = g.start; k < g.start + g.count; k += 3) {
					target.push(
						vertOffset + srcIndices[k + 0],
						vertOffset + srcIndices[k + 1],
						vertOffset + srcIndices[k + 2]
					);
				}
			}

			if (plan.tierIndex === 0) {
				for (const tp of bridge.toeVertices) {
					toePoints2D.push([tp[0], tp[2]]);
				}
			}

			totalBridgesBuilt++;
		}

		// 3. Triangulate CDT Interior Plateau Cap
		if (rimPoints2D.length >= 3) {
			// Remove duplicate adjacent points
			const cleanRim: Point2D[] = [];
			for (let i = 0; i < rimPoints2D.length; i++) {
				const curr = rimPoints2D[i];
				const prev = cleanRim[cleanRim.length - 1];
				if (!prev || Math.hypot(curr[0] - prev[0], curr[1] - prev[1]) > 0.5) {
					cleanRim.push(curr);
				}
			}

			if (cleanRim.length >= 3) {
				const edges: CDTEdge[] = [];
				for (let i = 0; i < cleanRim.length; i++) {
					edges.push([i, (i + 1) % cleanRim.length]);
				}

				// Find centroid for gentle interior dome elevation (+0.3m)
				let cx = 0,
					cz = 0;
				for (const p of cleanRim) {
					cx += p[0];
					cz += p[1];
				}
				cx /= cleanRim.length;
				cz /= cleanRim.length;

				// Add centroid point to create interior mounding
				const interiorPoints: Point2D[] = [...cleanRim, [cx, cz]];
				const centerIdx = interiorPoints.length - 1;

				const triangles = CDTAdapter.triangulate(interiorPoints, edges, {
					delaunay: true,
					interior: true,
					exterior: false
				});

				const capVertOffset = allPositions.length / 3;
				const isGrassCap = !isSummitRocky;

				for (let i = 0; i < interiorPoints.length; i++) {
					const [px, pz] = interiorPoints[i];
					const isCenter = i === centerIdx;
					const capY = plan.zTop + (isCenter ? 0.25 : 0.0);

					allPositions.push(px, capY, -pz);
					allNormals.push(0, 1, 0);

					if (isGrassCap) {
						allColors.push(0.33, 0.64, 0.26);
					} else {
						allColors.push(0.72, 0.68, 0.62);
					}
				}

				const targetIndices = isGrassCap ? grassIndices : rockIndices;
				for (const [ia, ib, ic] of triangles) {
					// Orient each triangle so its geometric normal faces +Y (up), regardless of CDT winding
					const ax = interiorPoints[ia][0];
					const az = -interiorPoints[ia][1];
					const bx = interiorPoints[ib][0];
					const bz = -interiorPoints[ib][1];
					const cx2 = interiorPoints[ic][0];
					const cz2 = -interiorPoints[ic][1];
					// Normal.y of (b-a) x (c-a) = (bz-az)*(cx-ax) - (bx-ax)*(cz-az)
					const ny = (bz - az) * (cx2 - ax) - (bx - ax) * (cz2 - az);
					if (ny >= 0) {
						targetIndices.push(capVertOffset + ia, capVertOffset + ib, capVertOffset + ic);
					} else {
						targetIndices.push(capVertOffset + ia, capVertOffset + ic, capVertOffset + ib);
					}
				}
			}
		}
	}

	// 4. Build Pack Plateau Mesh
	const totalCliffTris = (rockIndices.length + grassIndices.length) / 3;
	const outIndices = new Uint32Array(rockIndices.length + grassIndices.length);
	outIndices.set(rockIndices, 0);
	outIndices.set(grassIndices, rockIndices.length);

	const plateauGeo = new THREE.BufferGeometry();
	plateauGeo.setAttribute('position', new THREE.Float32BufferAttribute(allPositions, 3));
	plateauGeo.setAttribute('normal', new THREE.Float32BufferAttribute(allNormals, 3));
	plateauGeo.setAttribute('color', new THREE.Float32BufferAttribute(allColors, 3));
	plateauGeo.setIndex(new THREE.BufferAttribute(outIndices, 1));

	if (rockIndices.length > 0) {
		plateauGeo.addGroup(0, rockIndices.length, 0);
	}
	if (grassIndices.length > 0) {
		plateauGeo.addGroup(rockIndices.length, grassIndices.length, 1);
	}

	plateauGeo.computeBoundingBox();
	plateauGeo.computeBoundingSphere();

	const rockMat =
		options.rockMaterial ??
		new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: 0.85,
			metalness: 0.1,
			flatShading: true,
			side: THREE.DoubleSide
		});

	const grassMat =
		options.grassMaterial ??
		new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: 0.65,
			metalness: 0.05,
			flatShading: false,
			side: THREE.DoubleSide
		});

	const plateauMesh = new THREE.Mesh(plateauGeo, [rockMat, grassMat]);
	plateauMesh.castShadow = true;
	plateauMesh.receiveShadow = true;

	const group = new THREE.Group();
	group.add(plateauMesh);

	return {
		group,
		stats: {
			tierCount: totalTiers,
			pieceCount: totalPiecesPlaced,
			bridgeCount: totalBridgesBuilt,
			plateauTriangles: totalCliffTris,
			skirtTriangles: 0,
			totalTriangles: totalCliffTris,
			totalVertices: allPositions.length / 3
		}
	};
}

