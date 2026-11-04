import * as THREE from 'three';
import type { TerrainConfig } from '../terrain/config/terrain-config';
import type { TerrainField } from '../terrain/terrain-field';
import type { TriangulatedMesh2D } from '../core/types';
import type { StrataKit } from './strata-kit';
import { buildTerraceProfile, type TerraceProfile } from './terrace-profile';
import { TerracedTerrainField } from './terraced-field';
import { extractElevationContours, type StrataContour } from './contours';
import { planContourPieces, type PlannedSlot } from './piece-planner';
import { assembleStrataGeometry } from './strata-assembler';
import { buildElevatedTerrainMesh } from '../terrain/elevated-mesh-builder';
import { buildBaseTriangulatedMesh } from '../topology/base-mesh-builder';
import { PRNG, deriveSeed } from '../core/random';

export interface StrataIslandResult {
	profile: TerraceProfile;
	terracedField: TerracedTerrainField;
	contours: StrataContour[];
	plannedSlots: PlannedSlot[];
	strataGeometry: THREE.BufferGeometry;
	strataMesh: THREE.Mesh | null;
	elevatedTerrainMesh: THREE.Mesh;
	baseMesh2D: TriangulatedMesh2D;
	stats: {
		tierCount: number;
		pieceCount: number;
		strataTriangles: number;
		terrainTriangles: number;
		buildTimeMs: number;
	};
}

/**
 * Orchestrates complete procedural island generation with the Strata Kit.
 */
export function buildStrataIsland(
	baseField: TerrainField,
	kit: StrataKit | null,
	config: TerrainConfig,
	options: {
		enableStrata?: boolean;
		rockMaterial?: THREE.Material;
		grassMaterial?: THREE.Material;
	} = {}
): StrataIslandResult {
	const startTime = performance.now();
	const enableStrata = options.enableStrata ?? true;

	// 1. Build Terrace Profile
	const profile = buildTerraceProfile(config, baseField, config.islandSeed);
	const terracedField = new TerracedTerrainField(baseField, profile);

	// 2. Extract Tier Contours via Marching Squares on 128x128 grid
	const grid = terracedField.evaluateGrid(128);
	const allContours: StrataContour[] = [];
	const constraintLoops: [number, number][][] = [];

	if (enableStrata && profile.risers.length > 0) {
		let tIdx = 0;
		for (const riser of profile.risers) {
			for (const tier of riser.tiers) {
				const tierContours = extractElevationContours(
					grid,
					tier.rawHigh,
					profile.minSdfMargin,
					baseField.sdf
				);

				for (const c of tierContours) {
					c.tierIndex = tIdx;
					allContours.push(c);

					// Rim loop for CDT embedding
					const rimLoop: [number, number][] = c.points.map((p) => [p.x, p.z]);
					if (rimLoop.length >= 3) {
						constraintLoops.push(rimLoop);
					}
				}
				tIdx++;
			}
		}
	}

	// 3. Build 2D Base Mesh with embedded CDT constraint loops
	const prng = new PRNG(deriveSeed(config.islandSeed, 'base_mesh'));
	const baseMesh2D = buildBaseTriangulatedMesh(
		baseField.coastline,
		baseField.descriptors.bounds,
		baseField.sdf,
		prng,
		{
			constraintLoops: constraintLoops.length > 0 ? constraintLoops : undefined
		}
	);

	// 4. Build 3D Elevated Terrain Mesh using Terraced Field
	const elevatedTerrainMesh = buildElevatedTerrainMesh(baseMesh2D, terracedField as any, {
		colorMode: 'stylized',
		flatShading: true
	});

	// 5. Plan and Assemble Strata Shell Geometry
	const allSlots: PlannedSlot[] = [];
	let strataGeometry = new THREE.BufferGeometry();
	let strataMesh: THREE.Mesh | null = null;

	if (enableStrata && kit && allContours.length > 0) {
		let cIdx = 0;
		for (const riser of profile.risers) {
			for (const tier of riser.tiers) {
				const matchingContours = allContours.filter((c) => c.tierIndex === cIdx);
				for (const c of matchingContours) {
					const slots = planContourPieces(c, tier.zBase, config.islandSeed);
					allSlots.push(...slots);
				}
				cIdx++;
			}
		}

		if (allSlots.length > 0) {
			strataGeometry = assembleStrataGeometry(allSlots, kit);

			const rockMat =
				options.rockMaterial ??
				new THREE.MeshStandardMaterial({
					vertexColors: true,
					roughness: 0.85,
					metalness: 0.1,
					flatShading: true,
					polygonOffset: true,
					polygonOffsetFactor: -1.0,
					polygonOffsetUnits: -1.0
				});

			const grassMat =
				options.grassMaterial ??
				new THREE.MeshStandardMaterial({
					vertexColors: true,
					roughness: 0.65,
					metalness: 0.05,
					flatShading: false,
					polygonOffset: true,
					polygonOffsetFactor: -1.0,
					polygonOffsetUnits: -1.0
				});

			strataMesh = new THREE.Mesh(strataGeometry, [rockMat, grassMat]);
			strataMesh.castShadow = true;
			strataMesh.receiveShadow = true;
		}
	}

	const endTime = performance.now();

	return {
		profile,
		terracedField,
		contours: allContours,
		plannedSlots: allSlots,
		strataGeometry,
		strataMesh,
		elevatedTerrainMesh,
		baseMesh2D,
		stats: {
			tierCount: profile.totalTiers,
			pieceCount: allSlots.length,
			strataTriangles: strataGeometry.index ? strataGeometry.index.count / 3 : 0,
			terrainTriangles: baseMesh2D.triangleCount,
			buildTimeMs: Math.round(endTime - startTime)
		}
	};
}
