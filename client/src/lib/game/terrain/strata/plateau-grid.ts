import type { SignedDistanceField } from '../shape/signed-distance';
import type { ShapeDescriptors } from '../core/types';
import { PRNG, deriveSeed } from '../core/random';

export const CELL_SIZE = 16.0; // Canonical 16.0m grid matching 10m height strata pieces
export const TIER_HEIGHT = 10.0; // Canonical 10.0m strata step (taller than palm trees)
export const BASE_SKIRT_HEIGHT = 2.5; // Shoreline beach apron elevation (Z=0.0m to Z=2.5m)

export type CellKey = string; // "${gx},${gz}"

export function toCellKey(gx: number, gz: number): CellKey {
	return `${gx},${gz}`;
}

export function fromCellKey(key: CellKey): [number, number] {
	const parts = key.split(',');
	return [parseInt(parts[0], 10), parseInt(parts[1], 10)];
}

export interface PlateauTier {
	tierIndex: number;
	zBase: number; // Bottom of cliff wall (toe)
	zTop: number; // Top flat plateau surface (rim)
	cells: Set<CellKey>;
}

export interface PlateauFootprint {
	tiers: PlateauTier[];
	totalCells: number;
	bounds: {
		minGx: number;
		maxGx: number;
		minGz: number;
		maxGz: number;
	};
}

export interface PlateauGridOptions {
	coastalMargin?: number; // Minimum distance from coastline for Tier 0 (default: 20.0m)
	targetTiers?: number; // Desired number of tiers (default: 2 to 3)
	densityMultiplier?: number; // 0.5 to 2.0 (default: 1.0)
}

/**
 * Generates an organic, stepped multi-tier plateau footprint on a canonical 4.0m grid.
 */
export function generatePlateauFootprint(
	sdf: SignedDistanceField,
	descriptors: ShapeDescriptors,
	seed: number,
	options: PlateauGridOptions = {}
): PlateauFootprint {
	const prng = new PRNG(deriveSeed(seed, 'plateau_grid_footprint'));
	const density = options.densityMultiplier ?? 1.0;
	let margin = options.coastalMargin ?? 22.0;

	// 1. Determine candidate 4m grid cells inside the island with sufficient coastal margin
	const bounds = descriptors.bounds;
	const minGx = Math.floor(bounds.minX / CELL_SIZE);
	const maxGx = Math.ceil(bounds.maxX / CELL_SIZE);
	const minGz = Math.floor(bounds.minZ / CELL_SIZE);
	const maxGz = Math.ceil(bounds.maxZ / CELL_SIZE);

	let candidateCells = new Set<CellKey>();
	for (let gz = minGz; gz <= maxGz; gz++) {
		for (let gx = minGx; gx <= maxGx; gx++) {
			const wx = gx * CELL_SIZE;
			const wz = gz * CELL_SIZE;
			if (sdf.getSignedDistance(wx, wz) >= margin) {
				candidateCells.add(toCellKey(gx, gz));
			}
		}
	}

	// Fallback to smaller margin if candidate pool is too small
	if (candidateCells.size < 16) {
		margin = 12.0;
		candidateCells.clear();
		for (let gz = minGz; gz <= maxGz; gz++) {
			for (let gx = minGx; gx <= maxGx; gx++) {
				const wx = gx * CELL_SIZE;
				const wz = gz * CELL_SIZE;
				if (sdf.getSignedDistance(wx, wz) >= margin) {
					candidateCells.add(toCellKey(gx, gz));
				}
			}
		}
	}

	if (candidateCells.size === 0) {
		return {
			tiers: [],
			totalCells: 0,
			bounds: { minGx: 0, maxGx: 0, minGz: 0, maxGz: 0 }
		};
	}

	// 2. Choose seed center cell (closest candidate to island centroid)
	const [cx, cz] = descriptors.centroid;
	let startGx = Math.round(cx / CELL_SIZE);
	let startGz = Math.round(cz / CELL_SIZE);
	let startKey = toCellKey(startGx, startGz);

	if (!candidateCells.has(startKey)) {
		// Find closest candidate to centroid
		let bestDist = Infinity;
		for (const key of candidateCells) {
			const [gx, gz] = fromCellKey(key);
			const dist = Math.hypot(gx * CELL_SIZE - cx, gz * CELL_SIZE - cz);
			if (dist < bestDist) {
				bestDist = dist;
				startKey = key;
				startGx = gx;
				startGz = gz;
			}
		}
	}

	// 3. Grow Tier 0 Cluster via seeded weighted expansion
	const maxTier0Cells = Math.min(candidateCells.size, Math.round(36 * density));
	const tier0Cells = new Set<CellKey>([startKey]);
	const frontier = [startKey];

	const neighbors = [
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1]
	];

	while (frontier.length > 0 && tier0Cells.size < maxTier0Cells) {
		// Random pick from frontier biased towards earlier additions
		const idx = Math.floor(prng.next() * Math.min(frontier.length, 5));
		const currentKey = frontier.splice(idx, 1)[0];
		const [cgx, cgz] = fromCellKey(currentKey);

		// Shuffle neighbors
		const shuffled = [...neighbors].sort(() => prng.next() - 0.5);
		for (const [dx, dz] of shuffled) {
			const ngx = cgx + dx;
			const ngz = cgz + dz;
			const nKey = toCellKey(ngx, ngz);

			if (candidateCells.has(nKey) && !tier0Cells.has(nKey)) {
				tier0Cells.add(nKey);
				frontier.push(nKey);
				if (tier0Cells.size >= maxTier0Cells) break;
			}
		}
	}

	// 4. Fill 1-cell pinholes in Tier 0
	const tier0Keys = Array.from(tier0Cells);
	for (const key of tier0Keys) {
		const [cgx, cgz] = fromCellKey(key);
		for (const [dx, dz] of neighbors) {
			const ngx = cgx + dx;
			const ngz = cgz + dz;
			const nKey = toCellKey(ngx, ngz);
			if (!tier0Cells.has(nKey)) {
				// Count neighbors of nKey in tier0
				let count = 0;
				for (const [ndx, ndz] of neighbors) {
					if (tier0Cells.has(toCellKey(ngx + ndx, ngz + ndz))) count++;
				}
				if (count >= 3 && sdf.getSignedDistance(ngx * CELL_SIZE, ngz * CELL_SIZE) >= margin * 0.7) {
					tier0Cells.add(nKey);
				}
			}
		}
	}

	// 5. Generate Multi-Tier Stepped Stacks
	// Tier 1 is eroded inward from Tier 0 to leave a >= 4m flat walkable ledge
	const tiers: PlateauTier[] = [];
	const maxTiers = options.targetTiers ?? (density > 1.2 ? 3 : 2);

	let currentBase = BASE_SKIRT_HEIGHT;
	let prevTierCells = tier0Cells;

	for (let t = 0; t < maxTiers; t++) {
		if (prevTierCells.size < 4) break;

		if (t === 0) {
			tiers.push({
				tierIndex: 0,
				zBase: currentBase,
				zTop: currentBase + TIER_HEIGHT,
				cells: new Set(prevTierCells)
			});
			currentBase += TIER_HEIGHT;
		} else {
			// Erode previous tier: only keep cells whose 4 cardinal neighbors were all in prevTierCells
			const nextTierCells = new Set<CellKey>();
			for (const key of prevTierCells) {
				const [cgx, cgz] = fromCellKey(key);
				let allNeighborsInPrev = true;
				for (const [dx, dz] of neighbors) {
					if (!prevTierCells.has(toCellKey(cgx + dx, cgz + dz))) {
						allNeighborsInPrev = false;
						break;
					}
				}
				if (allNeighborsInPrev) {
					nextTierCells.add(key);
				}
			}

			// Require at least 2 cells for a valid upper terrace tier
			if (nextTierCells.size >= 2) {
				tiers.push({
					tierIndex: t,
					zBase: currentBase,
					zTop: currentBase + TIER_HEIGHT,
					cells: nextTierCells
				});
				currentBase += TIER_HEIGHT;
				prevTierCells = nextTierCells;
			} else {
				break;
			}
		}
	}

	// 6. Compute footprint bounding box
	let fMinGx = Infinity,
		fMaxGx = -Infinity,
		fMinGz = Infinity,
		fMaxGz = -Infinity;
	for (const key of tier0Cells) {
		const [gx, gz] = fromCellKey(key);
		if (gx < fMinGx) fMinGx = gx;
		if (gx > fMaxGx) fMaxGx = gx;
		if (gz < fMinGz) fMinGz = gz;
		if (gz > fMaxGz) fMaxGz = gz;
	}

	return {
		tiers,
		totalCells: tier0Cells.size,
		bounds: {
			minGx: fMinGx,
			maxGx: fMaxGx,
			minGz: fMinGz,
			maxGz: fMaxGz
		}
	};
}
