import type { Point2D, Polygon2D, CanonicalCoastline } from '../core/types';
import type { SignedDistanceField } from '../shape/signed-distance';
import type { CurveAlignedTierPlan } from '../strata/curve-aligned-planner';
import { sampleSkirtHeight } from '../strata/plateau-skirt';
import { PRNG, deriveSeed } from '../core/random';
import {
	PALM_ASSETS,
	ROCK_SMALL_ASSETS,
	ROCK_MED_ASSETS,
	ROCK_LARGE_ASSETS,
	GRASS_ASSETS,
	getBaseFootprintRadius
} from './scatter-assets';
import type {
	ScatterCategory,
	ScatterConfig,
	ScatterInstance,
	ScatterStats
} from './scatter-types';

/**
 * Standard ray-casting point-in-polygon test.
 */
export function isPointInPolygon(point: Point2D, polygon: Polygon2D): boolean {
	const [x, z] = point;
	let inside = false;
	const n = polygon.length;
	for (let i = 0, j = n - 1; i < n; j = i++) {
		const [xi, zi] = polygon[i];
		const [xj, zj] = polygon[j];
		const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
		if (intersect) inside = !inside;
	}
	return inside;
}

/**
 * Minimum distance from point to any segment of a polygon.
 */
export function distanceToPolygonPerimeter(point: Point2D, polygon: Polygon2D): number {
	const [px, pz] = point;
	let minDistSq = Infinity;
	const n = polygon.length;
	for (let i = 0; i < n; i++) {
		const [x1, z1] = polygon[i];
		const [x2, z2] = polygon[(i + 1) % n];
		const dx = x2 - x1;
		const dz = z2 - z1;
		const lenSq = dx * dx + dz * dz;
		let t = lenSq > 1e-8 ? ((px - x1) * dx + (pz - z1) * dz) / lenSq : 0;
		t = Math.max(0, Math.min(1, t));
		const qx = x1 + t * dx;
		const qz = z1 + t * dz;
		const dSq = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
		if (dSq < minDistSq) minDistSq = dSq;
	}
	return Math.sqrt(minDistSq);
}

/**
 * Extracts a simplified, closed polygon from a tier's rim samples.
 */
function extractCleanRimPolygon(plan: CurveAlignedTierPlan): Polygon2D {
	const rawPts: Point2D[] = [];
	for (const p of plan.pieces) {
		for (const pt of p.rimSamples) {
			rawPts.push(pt);
		}
	}
	if (rawPts.length < 3) return [];

	// Deduplicate adjacent points
	const clean: Polygon2D = [];
	for (let i = 0; i < rawPts.length; i++) {
		const curr = rawPts[i];
		const prev = clean[clean.length - 1];
		if (!prev || Math.hypot(curr[0] - prev[0], curr[1] - prev[1]) > 0.6) {
			clean.push(curr);
		}
	}
	return clean;
}

/**
 * Extracts a simplified toe baseline polygon from a tier's pieces.
 */
function extractToePolygon(plan: CurveAlignedTierPlan): Polygon2D {
	const rawPts: Point2D[] = [];
	for (const p of plan.pieces) {
		rawPts.push([p.inSocket.x, p.inSocket.z]);
		rawPts.push([p.outSocket.x, p.outSocket.z]);
	}
	if (rawPts.length < 3) return [];

	const clean: Polygon2D = [];
	for (let i = 0; i < rawPts.length; i++) {
		const curr = rawPts[i];
		const prev = clean[clean.length - 1];
		if (!prev || Math.hypot(curr[0] - prev[0], curr[1] - prev[1]) > 0.8) {
			clean.push(curr);
		}
	}
	return clean;
}

export interface ScatterPlannerResult {
	instances: ScatterInstance[];
	stats: ScatterStats;
}

/**
 * Deterministically plans vegetation (palms) and geological scatter (rocks)
 * across tier plateau caps, cliff-foot seam-breaker zones, and the waterline threat band.
 */
export function planIslandScatter(
	plans: CurveAlignedTierPlan[],
	canonicalCoastline: CanonicalCoastline,
	sdf: SignedDistanceField,
	config: ScatterConfig
): ScatterPlannerResult {
	const t0 = performance.now();
	const prng = new PRNG(deriveSeed(config.seed, 'island_scatter_main'));

	const instances: ScatterInstance[] = [];
	const enablePalms = config.enablePalms ?? true;
	const enableRocks = config.enableRocks ?? true;
	const enableGrass = config.enableGrass ?? true;
	const prngDensities = new PRNG(deriveSeed(config.seed, 'scatter_densities_default'));
	const defaultPalmDensity = 0.5 + prngDensities.next() * (0.8 - 0.5);
	const defaultRockDensity = 0.2 + prngDensities.next() * (0.5 - 0.2);
	const defaultGrassDensity = 2.0 + prngDensities.next() * (4.0 - 2.0);

	const palmDensity = Math.max(0, config.palmDensity ?? defaultPalmDensity);
	const rockDensity = Math.max(0, config.rockDensity ?? defaultRockDensity);
	const grassDensity = Math.max(0, config.grassDensity ?? defaultGrassDensity);
	const basePalmScale = config.palmScale ?? 1.6;
	const minEdgeMargin = config.minEdgeMargin ?? 2.2;

	let idCounter = 1;

	// Pre-extract rim and toe polygons for all tiers
	const tierRims = plans.map((p) => extractCleanRimPolygon(p));
	const tierToes = plans.map((p) => extractToePolygon(p));

	const totalTiers = plans.reduce((max, p) => Math.max(max, p.tierIndex + 1), 0);

	// Spatial occupancy grid for fast 2D distance rejection
	const placedPositions: { x: number; z: number; radius: number }[] = [];
	function canPlaceAt(x: number, z: number, reqRadius: number): boolean {
		for (const p of placedPositions) {
			const dSq = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z);
			const minD = reqRadius + p.radius;
			if (dSq < minD * minD) return false;
		}
		return true;
	}

	function registerInstance(inst: ScatterInstance): void {
		instances.push(inst);
		placedPositions.push({ x: inst.x, z: inst.z, radius: inst.footprintRadius });
	}

	// =========================================================================
	// 1. TIER CAP SCATTER (Grassy Plateaus & Summit)
	// =========================================================================
	for (let t = 0; t < plans.length; t++) {
		const plan = plans[t];
		const rimPoly = tierRims[t];
		if (rimPoly.length < 3) continue;

		const isFirstTier = plan.tierIndex === 0;
		const isSummit = plan.tierIndex === totalTiers - 1;
		const isRockySummit = isSummit && totalTiers > 2;

		// Higher tier exclusion polygon (if an upper tier sits on this plateau)
		const nextTierPlan = plans.find((p) => p.tierIndex === plan.tierIndex + 1);
		const upperToePoly = nextTierPlan ? tierToes[plans.indexOf(nextTierPlan)] : null;

		// Calculate AABB of current cap
		let minX = Infinity,
			maxX = -Infinity,
			minZ = Infinity,
			maxZ = -Infinity;
		for (const [px, pz] of rimPoly) {
			if (px < minX) minX = px;
			if (px > maxX) maxX = px;
			if (pz < minZ) minZ = pz;
			if (pz > maxZ) maxZ = pz;
		}

		// Cap elevation
		const capY = plan.zTop + 0.05;

		// Jittered grid sampling across cap interior
		const gridStep = isRockySummit ? 6.5 : 8.0;
		const prngTier = new PRNG(deriveSeed(config.seed, `scatter_cap_tier_${plan.tierIndex}`));

		for (let gx = minX + minEdgeMargin; gx <= maxX - minEdgeMargin; gx += gridStep) {
			for (let gz = minZ + minEdgeMargin; gz <= maxZ - minEdgeMargin; gz += gridStep) {
				// Random jitter within cell
				const jx = gx + (prngTier.next() - 0.5) * (gridStep * 0.75);
				const jz = gz + (prngTier.next() - 0.5) * (gridStep * 0.75);

				// Must be strictly inside current tier's rim polygon
				if (!isPointInPolygon([jx, jz], rimPoly)) continue;

				// Must be at least minEdgeMargin away from cliff rim
				const distToEdge = distanceToPolygonPerimeter([jx, jz], rimPoly);
				if (distToEdge < minEdgeMargin) continue;

				// Must NOT be inside or near upper tier's toe
				if (upperToePoly && upperToePoly.length >= 3) {
					if (isPointInPolygon([jx, jz], upperToePoly)) continue;
					const distToUpperToe = distanceToPolygonPerimeter([jx, jz], upperToePoly);
					if (distToUpperToe < 2.5) continue;
				}

				// Decide item type based on tier character
				if (isRockySummit) {
					// Summit: rocky character, small & medium rock clusters, rare small palm
					const roll = prngTier.next();
					if (roll < 0.55 * rockDensity && enableRocks) {
						const isMed = prngTier.next() < 0.45;
						const pool = isMed ? ROCK_MED_ASSETS : ROCK_SMALL_ASSETS;
						const asset = pool[Math.floor(prngTier.next() * pool.length)];
						const cat: ScatterCategory = isMed ? 'rockMed' : 'rockSmall';
						const radius = getBaseFootprintRadius(cat);

						if (canPlaceAt(jx, jz, radius)) {
							const scale = isMed
								? 0.95 + prngTier.next() * 0.4
								: 0.9 + prngTier.next() * 0.35;
							registerInstance({
								id: `summit_rock_${idCounter++}`,
								assetName: asset,
								category: cat,
								surface: 'cap',
								tierIndex: plan.tierIndex,
								x: jx,
								y: capY,
								z: jz,
								yawRad: prngTier.next() * Math.PI * 2,
								pitchRad: (prngTier.next() - 0.5) * 0.12,
								rollRad: (prngTier.next() - 0.5) * 0.12,
								scale,
								footprintRadius: radius * scale
							});
						}
					} else if (roll < 0.75 * palmDensity && enablePalms) {
						// Rare weathered palm on rocky summit
						const pool = PALM_ASSETS;
						const asset = pool[Math.floor(prngTier.next() * pool.length)];
						const radius = getBaseFootprintRadius('palm');

						if (canPlaceAt(jx, jz, radius)) {
							const scale = basePalmScale * (0.85 + (prngTier.next() - 0.5) * 0.25);
							registerInstance({
								id: `summit_palm_${idCounter++}`,
								assetName: asset,
								category: 'palm',
								surface: 'cap',
								tierIndex: plan.tierIndex,
								x: jx,
								y: capY,
								z: jz,
								yawRad: prngTier.next() * Math.PI * 2,
								pitchRad: (prngTier.next() - 0.5) * 0.16,
								rollRad: (prngTier.next() - 0.5) * 0.16,
								scale,
								footprintRadius: radius * scale
							});
						}
					}
				} else {
					// Grassy lower tiers: Lush Caribbean groves & small stone accents
					const roll = prngTier.next();
					if (roll < 0.65 * palmDensity && enablePalms) {
						// Spawn palm grove (1 to 3 palms close together)
						const groveSize = prngTier.next() < 0.4 ? 2 : 1;
						for (let g = 0; g < groveSize; g++) {
							const ox = g === 0 ? 0 : (prngTier.next() - 0.5) * 3.5;
							const oz = g === 0 ? 0 : (prngTier.next() - 0.5) * 3.5;
							const px = jx + ox;
							const pz = jz + oz;

							if (!isPointInPolygon([px, pz], rimPoly)) continue;
							if (distanceToPolygonPerimeter([px, pz], rimPoly) < minEdgeMargin) continue;

							const asset = PALM_ASSETS[Math.floor(prngTier.next() * PALM_ASSETS.length)];
							const radius = getBaseFootprintRadius('palm');

							if (canPlaceAt(px, pz, radius)) {
								const scale = basePalmScale * (1.0 + (prngTier.next() - 0.5) * 0.3);
								registerInstance({
									id: `cap_palm_${idCounter++}`,
									assetName: asset,
									category: 'palm',
									surface: 'cap',
									tierIndex: plan.tierIndex,
									x: px,
									y: capY,
									z: pz,
									yawRad: prngTier.next() * Math.PI * 2,
									pitchRad: (prngTier.next() - 0.5) * 0.18,
									rollRad: (prngTier.next() - 0.5) * 0.18,
									scale,
									footprintRadius: radius * scale
								});

								// Root the palm naturally with grass tufts or agave around its base (first tier plateau only)
								if (enableGrass && isFirstTier && prngTier.next() < 0.75 * grassDensity) {
									const gx = px + (prngTier.next() - 0.5) * 2.2;
									const gz = pz + (prngTier.next() - 0.5) * 2.2;
									if (
										isPointInPolygon([gx, gz], rimPoly) &&
										distanceToPolygonPerimeter([gx, gz], rimPoly) >= 1.0 &&
										canPlaceAt(gx, gz, 0.4)
									) {
										const gAsset =
											GRASS_ASSETS[Math.floor(prngTier.next() * GRASS_ASSETS.length)];
										const gScale = 0.85 + prngTier.next() * 0.4;
										registerInstance({
											id: `palm_grass_${idCounter++}`,
											assetName: gAsset,
											category: 'grass',
											surface: 'cap',
											tierIndex: plan.tierIndex,
											x: gx,
											y: capY,
											z: gz,
											yawRad: prngTier.next() * Math.PI * 2,
											pitchRad: 0,
											rollRad: 0,
											scale: gScale,
											footprintRadius: 0.4 * gScale
										});
									}
								}
							}
						}
					} else if (roll < 0.85 * rockDensity && enableRocks) {
						// Small/medium accent boulder on grassy cap
						const isMed = prngTier.next() < 0.25;
						const pool = isMed ? ROCK_MED_ASSETS : ROCK_SMALL_ASSETS;
						const asset = pool[Math.floor(prngTier.next() * pool.length)];
						const cat: ScatterCategory = isMed ? 'rockMed' : 'rockSmall';
						const radius = getBaseFootprintRadius(cat);

						if (canPlaceAt(jx, jz, radius)) {
							const scale = 0.9 + prngTier.next() * 0.3;
							registerInstance({
								id: `cap_rock_${idCounter++}`,
								assetName: asset,
								category: cat,
								surface: 'cap',
								tierIndex: plan.tierIndex,
								x: jx,
								y: capY,
								z: jz,
								yawRad: prngTier.next() * Math.PI * 2,
								pitchRad: (prngTier.next() - 0.5) * 0.1,
								rollRad: (prngTier.next() - 0.5) * 0.1,
								scale,
								footprintRadius: radius * scale
							});
						}
					}

					// Meadow grass patches & wild tall clumps across grassy plateau interior (first tier plateau only)
					if (enableGrass && isFirstTier && prngTier.next() < 0.7 * grassDensity) {
						const grassCount = prngTier.next() < 0.5 ? 2 : 1;
						for (let k = 0; k < grassCount; k++) {
							const gx = jx + (prngTier.next() - 0.5) * 4.5;
							const gz = jz + (prngTier.next() - 0.5) * 4.5;
							if (!isPointInPolygon([gx, gz], rimPoly)) continue;
							if (distanceToPolygonPerimeter([gx, gz], rimPoly) < 1.0) continue;
							if (upperToePoly && upperToePoly.length >= 3) {
								if (isPointInPolygon([gx, gz], upperToePoly)) continue;
							}
							if (canPlaceAt(gx, gz, 0.45)) {
								const gAsset =
									GRASS_ASSETS[Math.floor(prngTier.next() * GRASS_ASSETS.length)];
								const gScale = 0.9 + prngTier.next() * 0.45;
								registerInstance({
									id: `meadow_grass_${idCounter++}`,
									assetName: gAsset,
									category: 'grass',
									surface: 'cap',
									tierIndex: plan.tierIndex,
									x: gx,
									y: capY,
									z: gz,
									yawRad: prngTier.next() * Math.PI * 2,
									pitchRad: (prngTier.next() - 0.5) * 0.06,
									rollRad: (prngTier.next() - 0.5) * 0.06,
									scale: gScale,
									footprintRadius: 0.45 * gScale
								});
							}
						}
					}
				}
			}
		}
	}

	// =========================================================================
	// 2. CLIFF-FOOT SEAM-BREAKER ROCKS (Breaking Repeating Vertical Seams)
	// =========================================================================
	if (enableRocks) {
		const prngFoot = new PRNG(deriveSeed(config.seed, 'scatter_cliff_foot'));

		for (const plan of plans) {
			const zBase = plan.zBase;
			const pieces = plan.pieces;

			for (let i = 0; i < pieces.length; i++) {
				const p = pieces[i];
				// Bias towards joints: place rocks at piece transitions
				const isJoint = i % 2 === 0;
				if (!isJoint && prngFoot.next() > 0.45 * rockDensity) continue;

				// Position near socket: offset outward by downhill normal
				const normalX = p.nx;
				const normalZ = p.nz;

				// Distance out from cliff toe (1.8m to 3.8m)
				const outwardDist = 1.8 + prngFoot.next() * 2.0;
				const rx = p.px + normalX * outwardDist;
				const rz = p.pz + normalZ * outwardDist;

				// Must be inside island boundary
				const q = sdf.query(rx, rz);
				if (!q.isInside) continue;

				// Choose Medium or Large rock to break the seam visually
				const isLarge = prngFoot.next() < 0.45;
				const pool = isLarge ? ROCK_LARGE_ASSETS : ROCK_MED_ASSETS;
				const asset = pool[Math.floor(prngFoot.next() * pool.length)];
				const cat: ScatterCategory = isLarge ? 'rockLarge' : 'rockMed';
				const radius = getBaseFootprintRadius(cat);

				if (canPlaceAt(rx, rz, radius)) {
					const scale = (isLarge ? 1.05 : 0.95) + prngFoot.next() * 0.4;
					registerInstance({
						id: `foot_rock_${idCounter++}`,
						assetName: asset,
						category: cat,
						surface: 'cliffFoot',
						tierIndex: plan.tierIndex,
						x: rx,
						y: zBase + 0.05,
						z: rz,
						yawRad: prngFoot.next() * Math.PI * 2,
						pitchRad: (prngFoot.next() - 0.5) * 0.2,
						rollRad: (prngFoot.next() - 0.5) * 0.2,
						scale,
						footprintRadius: radius * scale
					});
				}
			}
		}
	}

	// =========================================================================
	// 3. WATERLINE THREAT BAND (Threatening Outcrops Never Touching Vessels)
	// =========================================================================
	if (enableRocks) {
		const prngWater = new PRNG(deriveSeed(config.seed, 'scatter_waterline_band'));
		const coastPts = canonicalCoastline.resampledBoundary;
		const totalCoastLen = coastPts.length;

		// Defined threat zone: 45% through 85% of coastline (opposite natural docking bay)
		const startIdx = Math.floor(totalCoastLen * 0.42);
		const endIdx = Math.floor(totalCoastLen * 0.88);

		for (let i = startIdx; i < endIdx; i += 2) {
			if (prngWater.next() > 0.65 * rockDensity) continue;

			const pt = coastPts[i % totalCoastLen];
			const nextPt = coastPts[(i + 1) % totalCoastLen];

			// Tangent along coast
			const cdx = nextPt[0] - pt[0];
			const cdz = nextPt[1] - pt[1];
			const clen = Math.hypot(cdx, cdz) || 1.0;
			// Inward normal (facing land interior)
			const inNx = -cdz / clen;
			const inNz = cdx / clen;

			// Offset inward by 2.0m to 6.0m from coastline so rocks sit in beach/surf
			const inwardOffset = 2.0 + prngWater.next() * 4.0;
			const wx = pt[0] + inNx * inwardOffset;
			const wz = pt[1] + inNz * inwardOffset;

			// Hard collision safety check: rock MUST be strictly inside collision polygon
			// with margin >= footprint radius + 1.0m to guarantee vessels never touch it!
			const query = sdf.query(wx, wz);
			if (!query.isInside) continue;

			const isLarge = prngWater.next() < 0.6;
			const pool = isLarge ? ROCK_LARGE_ASSETS : ROCK_MED_ASSETS;
			const asset = pool[Math.floor(prngWater.next() * pool.length)];
			const cat: ScatterCategory = isLarge ? 'rockLarge' : 'rockMed';
			const radius = getBaseFootprintRadius(cat);

			// Safety margin: must be at least radius + 1.2m away from the collision boundary
			if (query.distance < radius + 1.2) continue;

			if (canPlaceAt(wx, wz, radius)) {
				const scale = (isLarge ? 1.2 : 1.0) + prngWater.next() * 0.5;
				// Partially submerged in surf/tide (Y around sea level 0.2m to 0.8m)
				const wy = 0.2 + prngWater.next() * 0.6;

				// Leaning dramatically outward toward the water
				registerInstance({
					id: `water_rock_${idCounter++}`,
					assetName: asset,
					category: cat,
					surface: 'waterline',
					tierIndex: 0,
					x: wx,
					y: wy,
					z: wz,
					yawRad: prngWater.next() * Math.PI * 2,
					pitchRad: (prngWater.next() - 0.5) * 0.35,
					rollRad: (prngWater.next() - 0.5) * 0.35,
					scale,
					footprintRadius: radius * scale
				});
			}
		}
	}

	// =========================================================================
	// 4. ISLAND BASE GRASS PATCHES (Shoreline Beach Apron & Base of Island)
	// =========================================================================
	if (enableGrass && grassDensity > 0) {
		const prngBase = new PRNG(deriveSeed(config.seed, 'scatter_island_base_grass'));
		const coastalMargin = config.coastalMargin ?? 22.0;

		// Extract toe polygons of all tier 0 plans
		const tier0Plans = plans.filter((p) => p.tierIndex === 0);
		const tier0Toes = tier0Plans.map((p) => extractToePolygon(p));

		// Bounding box of the island coastline
		const boundary = canonicalCoastline.resampledBoundary;
		let minX = Infinity,
			maxX = -Infinity,
			minZ = Infinity,
			maxZ = -Infinity;
		for (const [bx, bz] of boundary) {
			if (bx < minX) minX = bx;
			if (bx > maxX) maxX = bx;
			if (bz < minZ) minZ = bz;
			if (bz > maxZ) maxZ = bz;
		}

		// Jittered grid sampling on the island base apron
		const baseGridStep = 4.0;
		for (let gx = minX; gx <= maxX; gx += baseGridStep) {
			for (let gz = minZ; gz <= maxZ; gz += baseGridStep) {
				if (prngBase.next() > 0.65 * grassDensity) continue;

				// Jitter position within grid cell
				const bx = gx + (prngBase.next() - 0.5) * (baseGridStep * 0.8);
				const bz = gz + (prngBase.next() - 0.5) * (baseGridStep * 0.8);

				// Must be strictly inside island polygon and beyond the wet sand/surf edge
				const q = sdf.query(bx, bz);
				if (!q.isInside || q.distance < 5.0) continue;

				// Must be outside all Tier 0 cliff toe polygons with safety margin
				let insideCliffToe = false;
				for (const toePoly of tier0Toes) {
					if (toePoly.length < 3) continue;
					if (isPointInPolygon([bx, bz], toePoly)) {
						insideCliffToe = true;
						break;
					}
					if (distanceToPolygonPerimeter([bx, bz], toePoly) < 1.4) {
						insideCliffToe = true;
						break;
					}
				}
				if (insideCliffToe) continue;

				const gRadius = getBaseFootprintRadius('grass');
				if (!canPlaceAt(bx, bz, gRadius)) continue;

				// Spawn 1 or 2 grass tufts/clumps in a natural micro-cluster
				const clusterCount = prngBase.next() < 0.35 ? 2 : 1;
				for (let c = 0; c < clusterCount; c++) {
					const px = c === 0 ? bx : bx + (prngBase.next() - 0.5) * 1.6;
					const pz = c === 0 ? bz : bz + (prngBase.next() - 0.5) * 1.6;

					const subQ = sdf.query(px, pz);
					if (!subQ.isInside || subQ.distance < 4.5) continue;

					if (canPlaceAt(px, pz, 0.4)) {
						const gAsset = GRASS_ASSETS[Math.floor(prngBase.next() * GRASS_ASSETS.length)];
						const gScale = 0.85 + prngBase.next() * 0.45;
						const gy = sampleSkirtHeight(px, pz, sdf, coastalMargin) + 0.04;

						registerInstance({
							id: `base_grass_${idCounter++}`,
							assetName: gAsset,
							category: 'grass',
							surface: 'base',
							tierIndex: 0,
							x: px,
							y: gy,
							z: pz,
							yawRad: prngBase.next() * Math.PI * 2,
							pitchRad: (prngBase.next() - 0.5) * 0.08,
							rollRad: (prngBase.next() - 0.5) * 0.08,
							scale: gScale,
							footprintRadius: 0.4 * gScale
						});
					}
				}
			}
		}
	}

	const t1 = performance.now();
	const palms = instances.filter((i) => i.category === 'palm').length;
	const rSmall = instances.filter((i) => i.category === 'rockSmall').length;
	const rMed = instances.filter((i) => i.category === 'rockMed').length;
	const rLarge = instances.filter((i) => i.category === 'rockLarge').length;
	const grass = instances.filter((i) => i.category === 'grass').length;

	return {
		instances,
		stats: {
			totalInstances: instances.length,
			palmsCount: palms,
			rocksSmallCount: rSmall,
			rocksMedCount: rMed,
			rocksLargeCount: rLarge,
			grassCount: grass,
			bySurface: {
				cap: instances.filter((i) => i.surface === 'cap').length,
				cliffFoot: instances.filter((i) => i.surface === 'cliffFoot').length,
				waterline: instances.filter((i) => i.surface === 'waterline').length,
				base: instances.filter((i) => i.surface === 'base').length
			},
			drawCalls: 0, // Calculated by renderer
			generationTimeMs: Math.round((t1 - t0) * 100) / 100
		}
	};
}
