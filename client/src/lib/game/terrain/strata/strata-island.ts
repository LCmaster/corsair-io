import * as THREE from 'three';
import type { TerrainConfig } from '../terrain/config/terrain-config';
import type { TerrainField } from '../terrain/terrain-field';
import type { TriangulatedMesh2D, CanonicalCoastline, Bounds2D, ShapeDescriptors } from '../core/types';
import type { SignedDistanceField } from '../shape/signed-distance';
import type { StrataKit } from './strata-kit';
import { buildTerraceProfile, type TerraceProfile } from './terrace-profile';
import { TerracedTerrainField } from './terraced-field';
import { extractElevationContours, type StrataContour } from './contours';
import { planContourPieces, type PlannedSlot } from './piece-planner';
import { assembleStrataGeometry } from './strata-assembler';
import { buildElevatedTerrainMesh } from '../terrain/elevated-mesh-builder';
import { buildBaseTriangulatedMesh } from '../topology/base-mesh-builder';
import { PRNG, deriveSeed } from '../core/random';

// Modular 4.0m Grid Assembly
import { generatePlateauFootprint, type PlateauFootprint } from './plateau-grid';
import { planPlateauLayout, type PlateauLayout } from './plateau-layout';
import { assemblePlateauMesh, type PlateauAssemblerResult } from './plateau-assembler';
import { buildPlateauSkirtMesh, type PlateauSkirtResult } from './plateau-skirt';

// Organic Curve-Aligned Kitbash Assembly (Geological Pack 02)
import { planContourSplinePieces, type CurveAlignedTierPlan } from './curve-aligned-planner';
import { assembleCurveAlignedIsland } from './curve-aligned-assembler';

// Island Scatter (Palms & Rocks)
import { planIslandScatter } from '../scatter/scatter-planner';
import { renderIslandScatter } from '../scatter/scatter-renderer';
import type { ScatterKit } from '../scatter/scatter-kit';
import type { ScatterConfig, ScatterInstance, ScatterStats } from '../scatter/scatter-types';

export interface CurveAlignedIslandResult {
	plans: CurveAlignedTierPlan[];
	group: THREE.Group;
	skirtMesh: THREE.Mesh;
	contours: StrataContour[];
	scatter?: {
		instances: ScatterInstance[];
		stats: ScatterStats;
		group: THREE.Group;
	};
	stats: {
		tierCount: number;
		pieceCount: number;
		bridgeCount: number;
		plateauTriangles: number;
		skirtTriangles: number;
		totalTriangles: number;
		totalVertices: number;
		buildTimeMs: number;
	};
}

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

export interface ModularPlateauIslandResult {
	footprint: PlateauFootprint;
	layout: PlateauLayout;
	plateauMesh: THREE.Mesh | null;
	skirtMesh: THREE.Mesh;
	group: THREE.Group;
	stats: {
		tierCount: number;
		totalCells: number;
		totalPieces: number;
		sides: number;
		cornersOuter: number;
		cornersInner: number;
		ramps: number;
		tops: number;
		plateauTriangles: number;
		skirtTriangles: number;
		totalTriangles: number;
		buildTimeMs: number;
	};
}

/**
 * Builds a modular kitbash island plateau on a canonical 4.0m grid.
 * Combines exact rigid strata pieces (sides, outer/inner corners, ramps, tops)
 * with a continuous sandy beach skirt apron from coastline (Z=0.0m) to cliff toe (Z=1.5m).
 */
export function buildModularPlateauIsland(
	canonicalCoastline: CanonicalCoastline,
	descriptors: ShapeDescriptors,
	sdf: SignedDistanceField,
	kit: StrataKit | null,
	seed: number,
	options: {
		coastalMargin?: number;
		densityMultiplier?: number;
		targetTiers?: number;
		rockMaterial?: THREE.Material;
		grassMaterial?: THREE.Material;
		skirtMaterial?: THREE.Material;
	} = {}
): ModularPlateauIslandResult {
	const startTime = performance.now();

	// 1. Generate 4.0m integer grid footprint
	const footprint = generatePlateauFootprint(sdf, descriptors, seed, {
		coastalMargin: options.coastalMargin ?? 22.0,
		densityMultiplier: options.densityMultiplier ?? 1.0,
		targetTiers: options.targetTiers
	});

	// 2. Plan Piece Layout (Sides, Corners, Ramps, Tops)
	const layout = planPlateauLayout(footprint, seed);

	// 3. Assemble Plateau Mesh
	let plateauMesh: THREE.Mesh | null = null;
	let plateauTriangles = 0;

	if (kit && layout.pieces.length > 0) {
		const assembly: PlateauAssemblerResult = assemblePlateauMesh(layout, kit);
		plateauTriangles = assembly.stats.totalTriangles;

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

		plateauMesh = new THREE.Mesh(assembly.geometry, [rockMat, grassMat]);
		plateauMesh.castShadow = true;
		plateauMesh.receiveShadow = true;
	}

	// 4. Build Shoreline Beach Skirt
	const skirtResult: PlateauSkirtResult = buildPlateauSkirtMesh(
		canonicalCoastline,
		descriptors.bounds,
		sdf,
		footprint,
		seed,
		{ coastalMargin: options.coastalMargin ?? 22.0 }
	);

	const skirtMat =
		options.skirtMaterial ??
		new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: 0.85,
			metalness: 0.05,
			flatShading: true,
			side: THREE.DoubleSide
		});

	const skirtMesh = new THREE.Mesh(skirtResult.geometry, skirtMat);
	skirtMesh.receiveShadow = true;

	// 5. Assemble Scene Group
	const group = new THREE.Group();
	group.add(skirtMesh);
	if (plateauMesh) {
		group.add(plateauMesh);
	}

	const endTime = performance.now();

	return {
		footprint,
		layout,
		plateauMesh,
		skirtMesh,
		group,
		stats: {
			tierCount: layout.stats.tierCount,
			totalCells: footprint.totalCells,
			totalPieces: layout.stats.totalPieces,
			sides: layout.stats.sides,
			cornersOuter: layout.stats.cornersOuter,
			cornersInner: layout.stats.cornersInner,
			ramps: layout.stats.ramps,
			tops: layout.stats.tops,
			plateauTriangles,
			skirtTriangles: skirtResult.stats.totalTriangles,
			totalTriangles: plateauTriangles + skirtResult.stats.totalTriangles,
			buildTimeMs: Math.round(endTime - startTime)
		}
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

	// 3. Build 2D Base Mesh
	const prng = new PRNG(deriveSeed(config.islandSeed, 'base_mesh'));
	const baseMesh2D = buildBaseTriangulatedMesh(
		baseField.coastline,
		baseField.descriptors.bounds,
		baseField.sdf,
		prng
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
					side: THREE.DoubleSide,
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
					side: THREE.DoubleSide,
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

/**
 * Builds an organic curve-aligned island using Geological Pack 02 modular assets,
 * adaptive contour curvature segmentation, lofted canonical profile bridges, and CDT plateau caps.
 */
/** Height of one Pack 02 cliff piece (toe to rim). */
const CURVE_ALIGNED_TIER_HEIGHT = 10.0;
/** Elevation of the grass crown above the tier base. */
const CURVE_ALIGNED_CROWN_HEIGHT = 10.05;

export function buildOrganicCurveAlignedIsland(
	baseField: TerrainField,
	kit: StrataKit | null,
	config: TerrainConfig,
	options: {
		coastalMargin?: number;
		rockMaterial?: THREE.Material;
		grassMaterial?: THREE.Material;
		skirtMaterial?: THREE.Material;
		scatterKit?: ScatterKit | null;
		scatterConfig?: ScatterConfig;
	} = {}
): CurveAlignedIslandResult {
	const startTime = performance.now();

	// 1. Build Terrace Profile & Terraced Field
	const profile = buildTerraceProfile(config, baseField, config.islandSeed);
	const terracedField = new TerracedTerrainField(baseField, profile);

	// 2. Extract Elevation Contours (128x128 grid)
	const grid = terracedField.evaluateGrid(128);
	const allContours: StrataContour[] = [];

	if (profile.risers.length > 0) {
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
				}
				tIdx++;
			}
		}
	}

	// 3. Plan Curve-Aligned Piece Layout along contours
	const plans: CurveAlignedTierPlan[] = [];
	let cIdx = 0;
	for (const riser of profile.risers) {
		for (const tier of riser.tiers) {
			const matchingContours = allContours.filter((c) => c.tierIndex === cIdx);
			// Kit pieces are a fixed ~10m tall, so tiers stack on a 10m pitch regardless of the
			// 2.5m terrace profile; each tier's cap sits flush with the crown of its pieces.
			const zBase = cIdx * CURVE_ALIGNED_TIER_HEIGHT;
			const zTop = zBase + CURVE_ALIGNED_CROWN_HEIGHT;
			for (const c of matchingContours) {
				const plan = planContourSplinePieces(c, zBase, zTop, config.islandSeed);
				plans.push(plan);
			}
			cIdx++;
		}
	}

	// 4. Assemble Curve-Aligned Plateau Mesh with Lofted Bridges & CDT Caps
	let totalPieces = 0;
	let totalBridges = 0;
	let plateauTris = 0;
	let totalVerts = 0;
	const mainGroup = new THREE.Group();

	if (kit && plans.length > 0) {
		const assembly = assembleCurveAlignedIsland(
			plans,
			kit,
			baseField.coastline,
			baseField.descriptors.bounds,
			baseField.sdf,
			options
		);
		mainGroup.add(assembly.group);
		totalPieces = assembly.stats.pieceCount;
		totalBridges = assembly.stats.bridgeCount;
		plateauTris = assembly.stats.plateauTriangles;
		totalVerts = assembly.stats.totalVertices;
	}

	// 5. Build Shoreline Beach Apron
	const dummyFootprint: PlateauFootprint = {
		tiers: [],
		totalCells: 0,
		bounds: { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0 }
	};
	const skirtResult = buildPlateauSkirtMesh(
		baseField.coastline,
		baseField.descriptors.bounds,
		baseField.sdf,
		dummyFootprint,
		config.islandSeed,
		{ coastalMargin: options.coastalMargin ?? 22.0 }
	);

	const skirtMat =
		options.skirtMaterial ??
		new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: 0.85,
			metalness: 0.05,
			flatShading: true,
			side: THREE.DoubleSide
		});

	const skirtMesh = new THREE.Mesh(skirtResult.geometry, skirtMat);
	skirtMesh.receiveShadow = true;
	mainGroup.add(skirtMesh);

	// 6. Plan and Render Island Scatter (Palms & Rocks)
	let scatterData: CurveAlignedIslandResult['scatter'] | undefined;
	if (options.scatterKit && plans.length > 0) {
		const coastalMargin = options.coastalMargin ?? 22.0;
		const scatterPlan = planIslandScatter(
			plans,
			baseField.coastline,
			baseField.sdf,
			options.scatterConfig
				? { coastalMargin, ...options.scatterConfig }
				: { seed: config.islandSeed, coastalMargin }
		);
		const scatterRender = renderIslandScatter(scatterPlan.instances, options.scatterKit);
		mainGroup.add(scatterRender.group);
		scatterData = {
			instances: scatterPlan.instances,
			stats: {
				...scatterPlan.stats,
				drawCalls: scatterRender.drawCalls
			},
			group: scatterRender.group
		};
	}

	const endTime = performance.now();

	return {
		plans,
		group: mainGroup,
		skirtMesh,
		contours: allContours,
		scatter: scatterData,
		stats: {
			tierCount: profile.totalTiers,
			pieceCount: totalPieces,
			bridgeCount: totalBridges,
			plateauTriangles: plateauTris,
			skirtTriangles: skirtResult.stats.totalTriangles,
			totalTriangles: plateauTris + skirtResult.stats.totalTriangles,
			totalVertices: totalVerts + skirtResult.geometry.attributes.position.count,
			buildTimeMs: Math.round(endTime - startTime)
		}
	};
}
