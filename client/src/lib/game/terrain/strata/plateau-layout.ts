import type { PlateauFootprint } from './plateau-grid';
import { fromCellKey, toCellKey, CELL_SIZE } from './plateau-grid';
import { PRNG, deriveSeed } from '../core/random';
import type { StrataPieceKind } from './strata-kit';

export interface PlacedPiece {
	assetName: string;
	kind: StrataPieceKind;
	tierIndex: number;
	x: number;
	y: number; // Base elevation for cliffs/ramps/corners; top rim elevation for tops
	z: number;
	yawDeg: number; // 0, 90, 180, 270
	gx: number;
	gz: number;
}

export interface PlateauLayout {
	pieces: PlacedPiece[];
	stats: {
		totalPieces: number;
		sides: number;
		cornersOuter: number;
		cornersInner: number;
		ramps: number;
		tops: number;
		tierCount: number;
	};
}

export interface PlateauLayoutOptions {
	sideVariants?: string[];
	outerCornerVariants?: string[];
}

const DEFAULT_SIDE_VARIANTS = [
	'Strata_Side_Grassy_01',
	'Strata_Side_Grassy_02',
	'Strata_Side_Rocky_01'
];

const DEFAULT_OUTER_CORNER_VARIANTS = [
	'Strata_Corner_Outer_Grassy_01',
	'Strata_Corner_Outer_Rocky_02'
];

// Offset from cell center to cliff module center (HALF_TILE + INNER_S = 8.0 + 3.4 = 11.4m)
const SEAM_OFFSET = 11.4;

/**
 * Plans the exact modular kitbash piece layout for a multi-tier plateau footprint.
 * Snaps every piece to canonical 4.0m grid alignment with exact 1:1 seam welding.
 */
export function planPlateauLayout(
	footprint: PlateauFootprint,
	seed: number,
	options: PlateauLayoutOptions = {}
): PlateauLayout {
	const prng = new PRNG(deriveSeed(seed, 'plateau_layout_planner'));
	const sideVariants = options.sideVariants ?? DEFAULT_SIDE_VARIANTS;
	const outerCornerVariants = options.outerCornerVariants ?? DEFAULT_OUTER_CORNER_VARIANTS;

	const pieces: PlacedPiece[] = [];
	let sidesCount = 0;
	let cornersOuterCount = 0;
	let cornersInnerCount = 0;
	let rampsCount = 0;
	let topsCount = 0;

	const totalTiers = footprint.tiers.length;

	for (let t = 0; t < totalTiers; t++) {
		const tier = footprint.tiers[t];
		const tierCells = tier.cells;
		if (tierCells.size === 0) continue;

		const zBase = tier.zBase;
		const zTop = tier.zTop;

		// Rule: If totalTiers > 2, only the last tier can be rocky.
		// Every plateau before that MUST be grassy! (And if totalTiers <= 2, all tiers are grassy).
		const isLastTier = t === totalTiers - 1;
		const isRockyAllowed = totalTiers > 2 && isLastTier;

		const tierSideVariants = isRockyAllowed
			? sideVariants
			: ['Strata_Side_Grassy_01', 'Strata_Side_Grassy_02'];

		const tierOuterCornerVariants = isRockyAllowed
			? outerCornerVariants
			: ['Strata_Corner_Outer_Grassy_01'];

		// 1. Place Strata_Top_* for cells in this tier
		// Skip interior cells covered by upper tier above
		const nextTier = footprint.tiers[t + 1];

		for (const cellKey of tierCells) {
			if (nextTier && nextTier.cells.has(cellKey)) {
				continue;
			}

			const [gx, gz] = fromCellKey(cellKey);
			const cx = gx * CELL_SIZE;
			const cz = gz * CELL_SIZE;

			let topAsset: string;
			if (!isRockyAllowed) {
				topAsset = 'Strata_Top_Grassy_01';
			} else {
				topAsset = prng.next() < 0.65 ? 'Strata_Top_Rocky_01' : 'Strata_Top_Transition_01';
			}

			// Random 90-degree yaw rotation for top visual variation
			const topYaw = Math.floor(prng.next() * 4) * 90;

			pieces.push({
				assetName: topAsset,
				kind: 'top',
				tierIndex: t,
				x: cx,
				y: zTop,
				z: cz,
				yawDeg: topYaw,
				gx,
				gz
			});
			topsCount++;
		}

		// 2. Identify all boundary edges (where a cell in tier has an empty neighbor)
		// Cardinal directions:
		// S: [0, -1] -> facing -Z, yaw 0
		// E: [1, 0]  -> facing +X, yaw 90
		// N: [0, 1]  -> facing +Z, yaw 180
		// W: [-1, 0] -> facing -X, yaw 270
		interface CandidateEdge {
			gx: number;
			gz: number;
			dir: 'S' | 'E' | 'N' | 'W';
			yawDeg: number;
			x: number;
			z: number;
		}

		const candidateEdges: CandidateEdge[] = [];

		for (const cellKey of tierCells) {
			const [gx, gz] = fromCellKey(cellKey);
			const cx = gx * CELL_SIZE;
			const cz = gz * CELL_SIZE;

			// South (facing -Z)
			if (!tierCells.has(toCellKey(gx, gz - 1))) {
				candidateEdges.push({
					gx,
					gz,
					dir: 'S',
					yawDeg: 0,
					x: cx,
					z: cz - SEAM_OFFSET
				});
			}
			// East (facing +X)
			if (!tierCells.has(toCellKey(gx + 1, gz))) {
				candidateEdges.push({
					gx,
					gz,
					dir: 'E',
					yawDeg: 90,
					x: cx + SEAM_OFFSET,
					z: cz
				});
			}
			// North (facing +Z)
			if (!tierCells.has(toCellKey(gx, gz + 1))) {
				candidateEdges.push({
					gx,
					gz,
					dir: 'N',
					yawDeg: 180,
					x: cx,
					z: cz + SEAM_OFFSET
				});
			}
			// West (facing -X)
			if (!tierCells.has(toCellKey(gx - 1, gz))) {
				candidateEdges.push({
					gx,
					gz,
					dir: 'W',
					yawDeg: 270,
					x: cx - SEAM_OFFSET,
					z: cz
				});
			}
		}

		// 3. Select at least one straight edge for a walkable ascent ramp
		// Preferably on South or East edge
		let rampEdgeIndex = -1;
		if (candidateEdges.length > 0) {
			// Find edges facing South or West first
			const preferredIndices = candidateEdges
				.map((e, idx) => ({ e, idx }))
				.filter(({ e }) => e.dir === 'S' || e.dir === 'W')
				.map(({ idx }) => idx);

			if (preferredIndices.length > 0) {
				const pick = Math.floor(prng.next() * preferredIndices.length);
				rampEdgeIndex = preferredIndices[pick];
			} else {
				rampEdgeIndex = Math.floor(prng.next() * candidateEdges.length);
			}
		}

		// 4. Place Sides and Ramp
		let lastSideIdx = -1;
		for (let i = 0; i < candidateEdges.length; i++) {
			const edge = candidateEdges[i];

			if (i === rampEdgeIndex) {
				pieces.push({
					assetName: 'Strata_Side_Ramp_01',
					kind: 'ramp',
					tierIndex: t,
					x: edge.x,
					y: zBase,
					z: edge.z,
					yawDeg: edge.yawDeg,
					gx: edge.gx,
					gz: edge.gz
				});
				rampsCount++;
			} else {
				// Pick side variant avoiding consecutive repeat
				let pick = Math.floor(prng.next() * tierSideVariants.length);
				if (pick === lastSideIdx && tierSideVariants.length > 1) {
					pick = (pick + 1) % tierSideVariants.length;
				}
				lastSideIdx = pick;

				pieces.push({
					assetName: tierSideVariants[pick],
					kind: 'side',
					tierIndex: t,
					x: edge.x,
					y: zBase,
					z: edge.z,
					yawDeg: edge.yawDeg,
					gx: edge.gx,
					gz: edge.gz
				});
				sidesCount++;
			}
		}

		// 5. Place Corners
		// Check all 2x2 grid vertices that touch at least one tier cell
		// A grid vertex at (vx, vz) is surrounded by cells:
		// (vx-1, vz-1), (vx, vz-1), (vx-1, vz), (vx, vz)
		const vertexSet = new Set<string>();
		for (const cellKey of tierCells) {
			const [gx, gz] = fromCellKey(cellKey);
			// 4 corners of cell (gx, gz)
			vertexSet.add(`${gx},${gz}`); // SW corner of cell
			vertexSet.add(`${gx + 1},${gz}`); // SE corner
			vertexSet.add(`${gx + 1},${gz + 1}`); // NE corner
			vertexSet.add(`${gx},${gz + 1}`); // NW corner
		}

		for (const vKey of vertexSet) {
			const [vx, vz] = vKey.split(',').map((s) => parseInt(s, 10));

			// Quadrants around vertex (vx, vz):
			// Q_SW: (vx - 1, vz - 1)
			// Q_SE: (vx, vz - 1)
			// Q_NW: (vx - 1, vz)
			// Q_NE: (vx, vz)
			const sw = tierCells.has(toCellKey(vx - 1, vz - 1));
			const se = tierCells.has(toCellKey(vx, vz - 1));
			const nw = tierCells.has(toCellKey(vx - 1, vz));
			const ne = tierCells.has(toCellKey(vx, vz));

			const solidCount = (sw ? 1 : 0) + (se ? 1 : 0) + (nw ? 1 : 0) + (ne ? 1 : 0);

			if (solidCount === 1) {
				// Convex Outer Corner
				const cornerAsset =
					tierOuterCornerVariants[Math.floor(prng.next() * tierOuterCornerVariants.length)];

				if (sw) {
					// Cell (vx-1, vz-1) has its NE outer corner at (vx, vz)
					const cx = (vx - 1) * CELL_SIZE;
					const cz = (vz - 1) * CELL_SIZE;
					pieces.push({
						assetName: cornerAsset,
						kind: 'cornerOuter',
						tierIndex: t,
						x: cx + SEAM_OFFSET,
						y: zBase,
						z: cz + SEAM_OFFSET,
						yawDeg: 180,
						gx: vx - 1,
						gz: vz - 1
					});
					cornersOuterCount++;
				} else if (se) {
					// Cell (vx, vz-1) has its NW outer corner at (vx, vz)
					const cx = vx * CELL_SIZE;
					const cz = (vz - 1) * CELL_SIZE;
					pieces.push({
						assetName: cornerAsset,
						kind: 'cornerOuter',
						tierIndex: t,
						x: cx - SEAM_OFFSET,
						y: zBase,
						z: cz + SEAM_OFFSET,
						yawDeg: 270,
						gx: vx,
						gz: vz - 1
					});
					cornersOuterCount++;
				} else if (nw) {
					// Cell (vx-1, vz) has its SE outer corner at (vx, vz)
					const cx = (vx - 1) * CELL_SIZE;
					const cz = vz * CELL_SIZE;
					pieces.push({
						assetName: cornerAsset,
						kind: 'cornerOuter',
						tierIndex: t,
						x: cx + SEAM_OFFSET,
						y: zBase,
						z: cz - SEAM_OFFSET,
						yawDeg: 90,
						gx: vx - 1,
						gz: vz
					});
					cornersOuterCount++;
				} else if (ne) {
					// Cell (vx, vz) has its SW outer corner at (vx, vz)
					const cx = vx * CELL_SIZE;
					const cz = vz * CELL_SIZE;
					pieces.push({
						assetName: cornerAsset,
						kind: 'cornerOuter',
						tierIndex: t,
						x: cx - SEAM_OFFSET,
						y: zBase,
						z: cz - SEAM_OFFSET,
						yawDeg: 0,
						gx: vx,
						gz: vz
					});
					cornersOuterCount++;
				}
			} else if (solidCount === 3) {
				// Concave Inner Corner
				// An inner corner wraps an L-shaped high plateau around an empty quadrant
				const innerAsset = 'Strata_Corner_Inner_Grassy_01';

				if (!sw) {
					// Empty is SW: plateau is SE, NW, NE
					const cx = vx * CELL_SIZE;
					const cz = vz * CELL_SIZE;
					pieces.push({
						assetName: innerAsset,
						kind: 'cornerInner',
						tierIndex: t,
						x: cx,
						y: zBase,
						z: cz,
						yawDeg: 180,
						gx: vx,
						gz: vz
					});
					cornersInnerCount++;
				} else if (!se) {
					// Empty is SE: plateau is SW, NW, NE
					const cx = (vx - 1) * CELL_SIZE;
					const cz = vz * CELL_SIZE;
					pieces.push({
						assetName: innerAsset,
						kind: 'cornerInner',
						tierIndex: t,
						x: cx,
						y: zBase,
						z: cz,
						yawDeg: 270,
						gx: vx - 1,
						gz: vz
					});
					cornersInnerCount++;
				} else if (!nw) {
					// Empty is NW: plateau is SW, SE, NE
					const cx = vx * CELL_SIZE;
					const cz = (vz - 1) * CELL_SIZE;
					pieces.push({
						assetName: innerAsset,
						kind: 'cornerInner',
						tierIndex: t,
						x: cx,
						y: zBase,
						z: cz,
						yawDeg: 90,
						gx: vx,
						gz: vz - 1
					});
					cornersInnerCount++;
				} else if (!ne) {
					// Empty is NE: plateau is SW, SE, NW
					const cx = (vx - 1) * CELL_SIZE;
					const cz = (vz - 1) * CELL_SIZE;
					pieces.push({
						assetName: innerAsset,
						kind: 'cornerInner',
						tierIndex: t,
						x: cx,
						y: zBase,
						z: cz,
						yawDeg: 0,
						gx: vx - 1,
						gz: vz - 1
					});
					cornersInnerCount++;
				}
			}
		}
	}

	return {
		pieces,
		stats: {
			totalPieces: pieces.length,
			sides: sidesCount,
			cornersOuter: cornersOuterCount,
			cornersInner: cornersInnerCount,
			ramps: rampsCount,
			tops: topsCount,
			tierCount: footprint.tiers.length
		}
	};
}

